"""PNG image handler module for Check & Clean."""

from __future__ import annotations

import io
from pathlib import Path

from backend.handlers.base import BaseFileHandler
from backend.handlers.image_common import (
    IMAGE_SCAN_DISCLAIMER,
    build_image_summary,
    build_png_contrast_view,
    extract_exif_findings,
    extract_xmp_software_values,
    get_exif_rotation_degrees,
    is_software_field_name,
    match_editor_name,
    open_and_validate_image,
    prepare_clean_pixels,
    render_upright_png,
)
from backend.models import CleanResult, Finding, PageInfo, RenderResult, ScanResponse

_IGNORED_PNG_INFO_KEYS: frozenset[str] = frozenset(
    {
        "exif",
        "icc_profile",
        "dpi",
        "gamma",
        "srgb",
        "chromaticity",
        "transparency",
        "background",
        "interlace",
        "aspect",
    }
)


def _snippet(value: str, limit: int = 180) -> str:
    cleaned = " ".join(str(value).split())
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[: limit - 3] + "..."


class PngHandler(BaseFileHandler):
    """Handler for scanning and cleaning PNG images."""

    file_type = "png"
    extensions = (".png",)
    media_types = ("image/png",)

    def scan(self, data: bytes, filename: str) -> ScanResponse:
        img = open_and_validate_image(data, expected_format="PNG")
        try:
            width, height = img.size
            rotation = get_exif_rotation_degrees(img)
            findings: list[Finding] = []

            # 1. Embedded EXIF / GPS / Software inside PNG eXIf chunk
            findings.extend(extract_exif_findings(img))

            # 2. PNG text chunks (tEXt / zTXt / iTXt) and XMP XML
            for key, raw_value in (img.info or {}).items():
                key_str = str(key)
                if key_str.lower() in _IGNORED_PNG_INFO_KEYS:
                    continue
                if raw_value is None:
                    continue
                value_str = (
                    raw_value.decode("utf-8", errors="ignore")
                    if isinstance(raw_value, bytes)
                    else str(raw_value)
                ).strip()
                if not value_str:
                    continue

                # XMP XML chunk: inspect CreatorTool / softwareAgent tags only
                if "xmp" in key_str.lower() or "xml:com.adobe.xmp" in key_str.lower():
                    seen_editors: set[str] = set()
                    for sw_val in extract_xmp_software_values(value_str):
                        editor = match_editor_name(sw_val)
                        if editor and editor not in seen_editors:
                            seen_editors.add(editor)
                            findings.append(
                                Finding(
                                    category="editor_metadata",
                                    severity="medium",
                                    page=1,
                                    bbox=None,
                                    text=f"XMP software: {_snippet(sw_val)}",
                                    reason=(
                                        f"The XMP software metadata field names {editor}. "
                                        "This indicates the file passed through editing or export software, "
                                        "not necessarily that the image content was altered."
                                    ),
                                )
                            )
                    findings.append(
                        Finding(
                            category="metadata",
                            severity="low",
                            page=1,
                            bbox=None,
                            text=f"XMP metadata ({len(value_str)} bytes)",
                            reason=(
                                "The PNG contains embedded XMP XML metadata, which can include "
                                "editing history or tool tags and is removed in the Safe Copy."
                            ),
                        )
                    )
                    continue

                # Specific software/creator-tool PNG text keys only
                if is_software_field_name(key_str):
                    editor = match_editor_name(value_str)
                    if editor:
                        findings.append(
                            Finding(
                                category="editor_metadata",
                                severity="medium",
                                page=1,
                                bbox=None,
                                text=f"{key_str}: {_snippet(value_str)}",
                                reason=(
                                    f"The '{key_str}' metadata field names {editor}. "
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
                        text=f"{key_str}: {_snippet(value_str)}",
                        reason=(
                            f"PNG text chunk '{key_str}' is stored in the file header. "
                            "Text chunks are removed in the Safe Copy."
                        ),
                    )
                )
        finally:
            img.close()

        return ScanResponse(
            filename=filename,
            file_type=self.file_type,
            size_bytes=len(data),
            page_count=1,
            pages=[
                PageInfo(
                    page=1,
                    width=float(width),
                    height=float(height),
                    rotation=rotation,
                )
            ],
            finding_count=len(findings),
            summary=build_image_summary(findings),
            disclaimer=IMAGE_SCAN_DISCLAIMER,
            findings=findings,
        )

    def clean(self, data: bytes, filename: str) -> CleanResult:
        img = open_and_validate_image(data, expected_format="PNG")
        try:
            clean_img = prepare_clean_pixels(img, keep_alpha=True)
            buf = io.BytesIO()
            clean_img.save(buf, format="PNG", optimize=True)
            cleaned_bytes = buf.getvalue()
        finally:
            img.close()

        stem = Path(filename or "image.png").stem or "image"
        return CleanResult(
            content=cleaned_bytes,
            media_type="image/png",
            cleaned_filename=f"cleaned_{stem}.png",
            page_count=1,
            removed_spans=0,
            warnings=[],
            note=(
                "Applied rotation, converted colour profile to sRGB, cleared RGB values under "
                "fully transparent pixels, and saved only pixels with no metadata."
            ),
        )

    def render_page(self, data: bytes, page_number: int, dpi: int = 130) -> RenderResult:
        del dpi
        img = open_and_validate_image(data, expected_format="PNG")
        try:
            if page_number != 1:
                from backend.errors import InvalidFileError

                raise InvalidFileError(f"Page {page_number} is out of range for a PNG image.")
            return render_upright_png(img)
        finally:
            img.close()

    def render_contrast_view(self, data: bytes) -> RenderResult:
        img = open_and_validate_image(data, expected_format="PNG")
        try:
            return build_png_contrast_view(img)
        finally:
            img.close()
