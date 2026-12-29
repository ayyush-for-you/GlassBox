"""Internal shared helpers for PNG and JPEG handlers (not a registered handler)."""

from __future__ import annotations

import io
import re
from typing import Optional

import numpy as np
from PIL import ExifTags, Image, ImageCms, ImageOps

from backend.config import MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS
from backend.errors import InvalidFileError
from backend.models import Finding, RenderResult

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SIGNATURE = b"\xff\xd8\xff"

IMAGE_SCAN_DISCLAIMER = (
    "This image scan checks file metadata (EXIF, GPS, software tags, and PNG text chunks) only. "
    "Hidden text or AI commands visible inside image pixels are not checked yet (no OCR). "
    "Missing metadata is never evidence that an image is unedited, because screenshots and "
    "messaging apps routinely strip metadata."
)

VISUAL_AID_NOTE = (
    "Visual aid only. Highlights contrast or compression differences to help inspect possible "
    "pasted patches; not proof of editing."
)

_EXIF_GPS_IFD_TAG = 0x8825
_EXIF_OFFSET_IFD_TAG = 0x8769
_EXIF_ORIENTATION_TAG = 0x0112

_ORIENTATION_DEGREES: dict[int, int] = {
    1: 0,
    3: 180,
    6: 90,
    8: 270,
}

# Only check specific software/creator-tool fields using whole-name patterns.
# Never match bare "Preview" or scan ordinary prose fields like Comment/Description.
_SOFTWARE_FIELD_KEYS: frozenset[str] = frozenset(
    {
        "software",
        "processingsoftware",
        "creatortool",
        "softwareagent",
    }
)

_EDITOR_NAME_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Adobe Photoshop", re.compile(r"\bAdobe\s+Photoshop\b|\bPhotoshop\b", re.IGNORECASE)),
    ("Adobe Lightroom", re.compile(r"\bAdobe\s+Lightroom\b|\bLightroom\b", re.IGNORECASE)),
    ("Adobe Illustrator", re.compile(r"\bAdobe\s+Illustrator\b", re.IGNORECASE)),
    ("GIMP", re.compile(r"\bGIMP\b", re.IGNORECASE)),
    ("Canva", re.compile(r"\bCanva\b", re.IGNORECASE)),
    ("Photopea", re.compile(r"\bPhotopea\b", re.IGNORECASE)),
    ("Affinity", re.compile(r"\bAffinity\s+(?:Photo|Designer)\b", re.IGNORECASE)),
    ("Pixelmator", re.compile(r"\bPixelmator(?:\s+Pro)?\b", re.IGNORECASE)),
    ("Snapseed", re.compile(r"\bSnapseed\b", re.IGNORECASE)),
    ("Paint.NET", re.compile(r"\bPaint\.NET\b", re.IGNORECASE)),
    ("Figma", re.compile(r"\bFigma\b", re.IGNORECASE)),
    ("ImageMagick", re.compile(r"\bImageMagick\b", re.IGNORECASE)),
    ("Corel PHOTO-PAINT", re.compile(r"\bCorel\s*PHOTO-?PAINT\b", re.IGNORECASE)),
    ("CorelDRAW", re.compile(r"\bCorelDRAW\b", re.IGNORECASE)),
    ("Apple Preview", re.compile(r"\b(?:Apple|macOS)\s+Preview\b", re.IGNORECASE)),
)

_XMP_SOFTWARE_TAG_RE = re.compile(
    r"<(?:xmp:CreatorTool|stEvt:softwareAgent|tiff:Software)\b[^>]*>([^<]+)</(?:xmp:CreatorTool|stEvt:softwareAgent|tiff:Software)>",
    re.IGNORECASE,
)
_XMP_SOFTWARE_ATTR_RE = re.compile(
    r'\b(?:xmp:CreatorTool|stEvt:softwareAgent|tiff:Software)\s*=\s*"([^"]+)"',
    re.IGNORECASE,
)


def _snippet(value: str, limit: int = 180) -> str:
    cleaned = " ".join(str(value).split())
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[: limit - 3] + "..."


def _decode_exif_str(value: object) -> str:
    if isinstance(value, bytes):
        if value.startswith(b"ASCII\x00\x00\x00"):
            value = value[8:]
        elif value.startswith(b"UNICODE\x00"):
            return value[8:].decode("utf-16", errors="ignore").strip("\x00 ")
        return value.decode("utf-8", errors="ignore").strip("\x00 ")
    return str(value).strip("\x00 ")


def match_editor_name(software_value: str) -> Optional[str]:
    """Match a whole known editor name inside a dedicated software metadata field."""
    cleaned = _decode_exif_str(software_value)
    if not cleaned:
        return None
    for editor_label, pattern in _EDITOR_NAME_PATTERNS:
        if pattern.search(cleaned):
            return editor_label
    return None


def is_software_field_name(key: str) -> bool:
    normalized = re.sub(r"[^a-z]+", "", (key or "").lower())
    return normalized in _SOFTWARE_FIELD_KEYS


def extract_xmp_software_values(xml_text: str) -> list[str]:
    """Extract only CreatorTool / softwareAgent / Software tags from XMP XML."""
    values: list[str] = []
    for match in _XMP_SOFTWARE_TAG_RE.finditer(xml_text):
        v = match.group(1).strip()
        if v:
            values.append(v)
    for match in _XMP_SOFTWARE_ATTR_RE.finditer(xml_text):
        v = match.group(1).strip()
        if v:
            values.append(v)
    return values


def _rational_to_float(value: object) -> float:
    if isinstance(value, (int, float)):
        return float(value)
    if hasattr(value, "numerator") and hasattr(value, "denominator"):
        denom = float(value.denominator)
        return float(value.numerator) / denom if denom else 0.0
    if isinstance(value, tuple) and len(value) == 2:
        denom = float(value[1])
        return float(value[0]) / denom if denom else 0.0
    return 0.0


def _dms_to_decimal(dms: object, ref: object) -> Optional[float]:
    if not isinstance(dms, (tuple, list)) or len(dms) != 3:
        return None
    deg = _rational_to_float(dms[0])
    minutes = _rational_to_float(dms[1])
    seconds = _rational_to_float(dms[2])
    decimal = deg + (minutes / 60.0) + (seconds / 3600.0)
    ref_str = _decode_exif_str(ref).upper() if ref is not None else ""
    if ref_str in ("S", "W"):
        decimal = -decimal
    return decimal


def get_exif_rotation_degrees(img: Image.Image) -> int:
    try:
        exif = img.getexif()
        orientation = int(exif.get(_EXIF_ORIENTATION_TAG, 1) or 1)
        return _ORIENTATION_DEGREES.get(orientation, 0)
    except Exception:
        return 0


def open_and_validate_image(data: bytes, expected_format: str) -> Image.Image:
    """Validate signature, header dimensions, decompression bombs, and decode pixels."""
    if expected_format == "PNG":
        if not data.startswith(PNG_SIGNATURE):
            raise InvalidFileError(
                "Could not read PNG: the file appears to be corrupted or is not a valid PNG."
            )
    elif expected_format == "JPEG":
        if not data.startswith(JPEG_SIGNATURE):
            raise InvalidFileError(
                "Could not read JPEG: the file appears to be corrupted or is not a valid JPEG."
            )

    prev_max = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    try:
        img = Image.open(io.BytesIO(data))
        if img.format != expected_format:
            img.close()
            raise InvalidFileError(
                f"Could not read {expected_format}: the file appears to be corrupted or mismatched."
            )

        width, height = img.size
        if width <= 0 or height <= 0:
            img.close()
            raise InvalidFileError("This image has invalid dimensions.")
        if width > MAX_IMAGE_DIMENSION or height > MAX_IMAGE_DIMENSION:
            img.close()
            raise InvalidFileError(
                f"Image dimensions ({width} x {height} px) exceed the {MAX_IMAGE_DIMENSION} px per-side limit."
            )
        if (width * height) > MAX_IMAGE_PIXELS:
            mp = (width * height) / 1_000_000.0
            max_mp = MAX_IMAGE_PIXELS // 1_000_000
            img.close()
            raise InvalidFileError(
                f"Image size ({mp:.1f} MP) exceeds the {max_mp} MP limit."
            )

        img.load()
        return img
    except InvalidFileError:
        raise
    except Image.DecompressionBombError as exc:
        max_mp = MAX_IMAGE_PIXELS // 1_000_000
        raise InvalidFileError(
            f"Image exceeds the {max_mp} MP safety limit and cannot be processed."
        ) from exc
    except Exception as exc:
        raise InvalidFileError(
            f"Could not read {expected_format}: the file appears to be corrupted or unreadable."
        ) from exc
    finally:
        Image.MAX_IMAGE_PIXELS = prev_max


def extract_exif_findings(img: Image.Image) -> list[Finding]:
    """Decode EXIF, GPS IFD, and software fields into structured findings."""
    findings: list[Finding] = []
    try:
        exif = img.getexif()
    except Exception:
        return findings

    if not exif:
        return findings

    # 1. GPS IFD (high severity)
    try:
        gps_ifd = exif.get_ifd(_EXIF_GPS_IFD_TAG)
    except Exception:
        gps_ifd = {}

    if gps_ifd:
        gps_named = {ExifTags.GPSTAGS.get(k, str(k)): v for k, v in gps_ifd.items()}
        lat = _dms_to_decimal(gps_named.get("GPSLatitude"), gps_named.get("GPSLatitudeRef"))
        lon = _dms_to_decimal(gps_named.get("GPSLongitude"), gps_named.get("GPSLongitudeRef"))
        if lat is not None and lon is not None:
            coord_text = f"GPS: {lat:.6f}, {lon:.6f}"
            alt_raw = gps_named.get("GPSAltitude")
            if alt_raw is not None:
                coord_text += f" (alt {_rational_to_float(alt_raw):.1f} m)"
            findings.append(
                Finding(
                    category="gps_location",
                    severity="high",
                    page=1,
                    bbox=None,
                    text=coord_text,
                    reason=(
                        "Embedded EXIF GPS coordinates can reveal where this photo was taken. "
                        "Downloading the Safe Copy strips all GPS location data."
                    ),
                )
            )
        else:
            findings.append(
                Finding(
                    category="gps_location",
                    severity="high",
                    page=1,
                    bbox=None,
                    text=f"GPS IFD present ({len(gps_ifd)} tag(s))",
                    reason=(
                        "The image contains a GPS metadata section. Downloading the Safe Copy "
                        "strips all GPS location metadata."
                    ),
                )
            )

    # 2. Top-level EXIF tags
    for tag_id, raw_value in exif.items():
        if tag_id in (_EXIF_GPS_IFD_TAG, _EXIF_OFFSET_IFD_TAG):
            continue
        tag_name = ExifTags.TAGS.get(tag_id, f"Tag {tag_id}")
        value_str = _decode_exif_str(raw_value)
        if not value_str:
            continue

        if tag_id == _EXIF_ORIENTATION_TAG:
            try:
                orient_int = int(raw_value)
            except Exception:
                orient_int = 1
            if orient_int == 1:
                continue
            deg = _ORIENTATION_DEGREES.get(orient_int, 0)
            desc = f"Orientation: {orient_int}" + (f" ({deg} deg rotation)" if deg else "")
            findings.append(
                Finding(
                    category="metadata",
                    severity="low",
                    page=1,
                    bbox=None,
                    text=desc,
                    reason=(
                        "The image relies on an EXIF orientation tag for display rotation. "
                        "The Safe Copy applies this rotation directly to the pixels and removes the tag."
                    ),
                )
            )
            continue

        if is_software_field_name(tag_name):
            editor = match_editor_name(value_str)
            if editor:
                findings.append(
                    Finding(
                        category="editor_metadata",
                        severity="medium",
                        page=1,
                        bbox=None,
                        text=f"{tag_name}: {_snippet(value_str)}",
                        reason=(
                            f"The software metadata field names {editor}. "
                            "This indicates the file passed through editing or export software, "
                            "not necessarily that the image content was altered."
                        ),
                    )
                )
                continue

        findings.append(
            Finding(
                category="metadata",
                severity="low",
                page=1,
                bbox=None,
                text=f"{tag_name}: {_snippet(value_str)}",
                reason=(
                    f"EXIF field '{tag_name}' is stored in the image header. "
                    "Metadata can reveal camera details, software, or timestamps and is removed in the Safe Copy."
                ),
            )
        )

    # 3. Selected ExifOffset sub-IFD tags (timestamps, user comment, etc.)
    try:
        sub_ifd = exif.get_ifd(_EXIF_OFFSET_IFD_TAG)
    except Exception:
        sub_ifd = {}

    interesting_sub_tags = {
        "DateTimeOriginal",
        "DateTimeDigitized",
        "UserComment",
        "OffsetTimeOriginal",
        "LensMake",
        "LensModel",
        "BodySerialNumber",
    }
    for tag_id, raw_value in sub_ifd.items():
        tag_name = ExifTags.TAGS.get(tag_id, "")
        if tag_name not in interesting_sub_tags:
            continue
        value_str = _decode_exif_str(raw_value)
        if not value_str:
            continue
        findings.append(
            Finding(
                category="metadata",
                severity="low",
                page=1,
                bbox=None,
                text=f"{tag_name}: {_snippet(value_str)}",
                reason=(
                    f"EXIF sub-field '{tag_name}' is stored in the image header and is removed "
                    "in the Safe Copy."
                ),
            )
        )

    return findings


def convert_to_srgb(img: Image.Image) -> Image.Image:
    """Convert an image with an embedded ICC colour profile to sRGB before stripping metadata."""
    icc_bytes = img.info.get("icc_profile")
    if not icc_bytes:
        return img

    has_alpha = img.mode in ("RGBA", "LA", "PA") or (
        img.mode == "P" and "transparency" in img.info
    )

    try:
        src_profile = ImageCms.ImageCmsProfile(io.BytesIO(icc_bytes))
        srgb_profile = ImageCms.createProfile("sRGB")

        if has_alpha:
            rgba = img.convert("RGBA")
            alpha_channel = rgba.getchannel("A")
            rgb = rgba.convert("RGB")
            converted_rgb = ImageCms.profileToProfile(
                rgb, src_profile, srgb_profile, outputMode="RGB"
            )
            converted_rgb.putalpha(alpha_channel)
            return converted_rgb

        rgb = img.convert("RGB")
        return ImageCms.profileToProfile(
            rgb, src_profile, srgb_profile, outputMode="RGB"
        )
    except Exception:
        # Gracefully fall back without crashing if the ICC profile is malformed.
        return img.convert("RGBA" if has_alpha else "RGB")


def prepare_clean_pixels(img: Image.Image, keep_alpha: bool) -> Image.Image:
    """Apply EXIF rotation, convert colour profile to sRGB, zero hidden transparent RGB, return pixel-only copy."""
    transposed = ImageOps.exif_transpose(img)
    srgb = convert_to_srgb(transposed)

    has_alpha = srgb.mode in ("RGBA", "LA", "PA") or (
        srgb.mode == "P" and "transparency" in srgb.info
    )

    if keep_alpha and has_alpha:
        rgba = srgb.convert("RGBA")
        arr = np.array(rgba, copy=True)
        # Clear colour values of fully transparent pixels so nothing stays hidden under alpha=0.
        arr[arr[:, :, 3] == 0, :3] = 0
        return Image.fromarray(arr, mode="RGBA")

    if has_alpha:
        rgba = srgb.convert("RGBA")
        white_bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        rgb = Image.alpha_composite(white_bg, rgba).convert("RGB")
    else:
        rgb = srgb.convert("RGB")

    arr = np.array(rgb, copy=True)
    return Image.fromarray(arr, mode="RGB")


def render_upright_png(img: Image.Image) -> RenderResult:
    """Render an image upright (EXIF-transposed, sRGB) as PNG for browser inspection."""
    rotation = get_exif_rotation_degrees(img)
    clean_preview = prepare_clean_pixels(img, keep_alpha=True)
    buf = io.BytesIO()
    clean_preview.save(buf, format="PNG")
    width, height = clean_preview.size
    return RenderResult(
        content=buf.getvalue(),
        media_type="image/png",
        page=1,
        width=float(width),
        height=float(height),
        rotation=rotation,
    )


def build_png_contrast_view(img: Image.Image) -> RenderResult:
    """PNG-only contrast stretch that amplifies subtle near-white differences (#FCFCFC on #FFFFFF)."""
    rotation = get_exif_rotation_degrees(img)
    rgb = prepare_clean_pixels(img, keep_alpha=False)
    arr = np.asarray(rgb, dtype=np.float32)

    # Near-white stretch: pure white (255) maps to 0 (dark), #FCFCFC (252) maps to 150 (bright).
    dist_white = 255.0 - arr
    near_white_mask = arr.min(axis=2, keepdims=True) >= 235.0
    near_white_out = np.clip(dist_white * 50.0, 0.0, 255.0)

    # Subtle context for darker text/lines via simple 3x3 local contrast + dimmed luminance.
    padded = np.pad(arr, ((1, 1), (1, 1), (0, 0)), mode="edge")
    local_mean = (
        padded[:-2, :-2]
        + padded[:-2, 1:-1]
        + padded[:-2, 2:]
        + padded[1:-1, :-2]
        + padded[1:-1, 1:-1]
        + padded[1:-1, 2:]
        + padded[2:, :-2]
        + padded[2:, 1:-1]
        + padded[2:, 2:]
    ) / 9.0
    local_diff = np.abs(arr - local_mean)
    context_out = np.clip(local_diff * 5.0 + arr * 0.16, 0.0, 85.0)

    out = np.where(near_white_mask, near_white_out, context_out).astype(np.uint8)
    out_img = Image.fromarray(out, mode="RGB")
    buf = io.BytesIO()
    out_img.save(buf, format="PNG")
    width, height = out_img.size
    return RenderResult(
        content=buf.getvalue(),
        media_type="image/png",
        page=1,
        width=float(width),
        height=float(height),
        rotation=rotation,
    )


def build_jpeg_contrast_view(img: Image.Image) -> RenderResult:
    """JPEG-only recompression difference visual aid (ELA-style at quality 90)."""
    rotation = get_exif_rotation_degrees(img)
    rgb = prepare_clean_pixels(img, keep_alpha=False)

    recomp_buf = io.BytesIO()
    rgb.save(recomp_buf, format="JPEG", quality=90)
    recomp_buf.seek(0)
    with Image.open(recomp_buf) as recomp_img:
        recomp_rgb = recomp_img.convert("RGB")
        orig_arr = np.asarray(rgb, dtype=np.float32)
        recomp_arr = np.asarray(recomp_rgb, dtype=np.float32)

    diff = np.abs(orig_arr - recomp_arr)
    p995 = float(np.percentile(diff, 99.5))
    scale = min(20.0, 255.0 / max(p995, 10.0))
    out = np.clip(diff * scale, 0.0, 255.0).astype(np.uint8)

    out_img = Image.fromarray(out, mode="RGB")
    buf = io.BytesIO()
    out_img.save(buf, format="PNG")
    width, height = out_img.size
    return RenderResult(
        content=buf.getvalue(),
        media_type="image/png",
        page=1,
        width=float(width),
        height=float(height),
        rotation=rotation,
    )


def build_image_summary(findings: list[Finding]) -> str:
    if not findings:
        return "No known indicators found."
    high = sum(1 for f in findings if f.severity == "high")
    medium = sum(1 for f in findings if f.severity == "medium")
    low = sum(1 for f in findings if f.severity == "low")
    parts: list[str] = []
    if high:
        parts.append(f"{high} high")
    if medium:
        parts.append(f"{medium} medium")
    if low:
        parts.append(f"{low} low")
    noun = "finding" if len(findings) == 1 else "findings"
    return f"{len(findings)} {noun}: {', '.join(parts)}"
