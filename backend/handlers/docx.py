"""DOCX handler module implementing OOXML inspection and Safe Copy sanitization."""

from __future__ import annotations

import io
import posixpath
import re
import threading
import zipfile
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Optional
from xml.etree import ElementTree as ET
from xml.sax.saxutils import quoteattr

from PIL import Image

from backend.config import (
    MAX_DOCX_ENTRIES,
    MAX_DOCX_UNZIPPED_BYTES,
    MAX_IMAGE_DIMENSION,
    MAX_IMAGE_PIXELS,
    MIN_CONTRAST_RATIO,
    TINY_FONT_PT,
    UPLOAD_CHUNK_SIZE_BYTES,
)
from backend.errors import InvalidFileError
from backend.handlers.base import BaseFileHandler
from backend.handlers.image_common import (
    JPEG_SIGNATURE,
    PNG_SIGNATURE,
    extract_exif_findings,
    extract_xmp_software_values,
    is_software_field_name,
    match_editor_name,
    open_and_validate_image,
    prepare_clean_pixels,
)
from backend.handlers.pdf import (
    _ALL_INVISIBLE_CHARS,
    _BIDI_CODEPOINTS,
    _HIJACK_PATTERNS,
    _TAG_CODEPOINTS,
    _ZERO_WIDTH_CODEPOINTS,
    _contrast_ratio,
    _strip_invisible_with_map,
)
from backend.models import CleanResult, Finding, ScanResponse

DOCX_SCAN_DISCLAIMER = (
    "These findings report observable structural clues only and do not prove whether a document "
    "is authentic or deceptive. Not checked in DOCX files: text or AI commands visible inside "
    "embedded image pixels (no OCR), vector/metafile graphics (EMF, WMF, SVG), chart data and "
    "SmartArt internals, visual page layout or overlapping shapes (no page preview), and "
    "password-protected files. Light text on unclear backgrounds is reported as 'Needs review' "
    "and kept in the Safe Copy."
)

_OLE2_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"

# Standard OOXML namespaces
_NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
_NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
_NS_WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
_NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
_NS_PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture"
_NS_V = "urn:schemas-microsoft-com:vml"
_NS_O = "urn:schemas-microsoft-com:office:office"
_NS_REL = "http://schemas.openxmlformats.org/package/2006/relationships"
_NS_CT = "http://schemas.openxmlformats.org/package/2006/content-types"
_NS_DC = "http://purl.org/dc/elements/1.1/"
_NS_CP = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
_NS_DCTERMS = "http://purl.org/dc/terms/"
_NS_EP = "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"
_NS_CUST = "http://schemas.openxmlformats.org/officeDocument/2006/custom-properties"
_NS_VT = "http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"

# Register stable prefixes for clean serialized OOXML.
_NAMESPACE_PREFIXES: tuple[tuple[str, str], ...] = (
    ("w", _NS_W),
    ("r", _NS_R),
    ("wp", _NS_WP),
    ("a", _NS_A),
    ("pic", _NS_PIC),
    ("v", _NS_V),
    ("o", _NS_O),
    ("dc", _NS_DC),
    ("cp", _NS_CP),
    ("dcterms", _NS_DCTERMS),
    ("ep", _NS_EP),
    ("vt", _NS_VT),
)
for _prefix, _uri in _NAMESPACE_PREFIXES:
    ET.register_namespace(_prefix, _uri)


def _w(local: str) -> str:
    return f"{{{_NS_W}}}{local}"


def _r(local: str) -> str:
    return f"{{{_NS_R}}}{local}"


def _a(local: str) -> str:
    return f"{{{_NS_A}}}{local}"


def _wp(local: str) -> str:
    return f"{{{_NS_WP}}}{local}"


def _pic(local: str) -> str:
    return f"{{{_NS_PIC}}}{local}"


def _v(local: str) -> str:
    return f"{{{_NS_V}}}{local}"


def _o(local: str) -> str:
    return f"{{{_NS_O}}}{local}"


def _local(tag: str) -> str:
    if "}" in tag:
        return tag.split("}", 1)[1]
    return tag


def _snippet(text: str, limit: int = 160) -> str:
    cleaned = " ".join(str(text).split())
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[: limit - 3] + "..."


_HEX6_RE = re.compile(r"^[0-9a-fA-F]{6}$")
_HEX2_RE = re.compile(r"^[0-9a-fA-F]{2}$")
_DOCTYPE_OR_ENTITY_RE = re.compile(rb"<!\s*(?:DOCTYPE|ENTITY)\b", re.IGNORECASE)

_DEFAULT_THEME_COLORS: dict[str, tuple[float, float, float]] = {
    "dk1": (0.0, 0.0, 0.0),
    "tx1": (0.0, 0.0, 0.0),
    "lt1": (1.0, 1.0, 1.0),
    "bg1": (1.0, 1.0, 1.0),
    "dk2": (31 / 255, 73 / 255, 125 / 255),
    "tx2": (31 / 255, 73 / 255, 125 / 255),
    "lt2": (238 / 255, 236 / 255, 225 / 255),
    "bg2": (238 / 255, 236 / 255, 225 / 255),
    "accent1": (79 / 255, 129 / 255, 189 / 255),
    "accent2": (192 / 255, 80 / 255, 77 / 255),
    "accent3": (155 / 255, 187 / 255, 89 / 255),
    "accent4": (128 / 255, 100 / 255, 162 / 255),
    "accent5": (75 / 255, 172 / 255, 198 / 255),
    "accent6": (247 / 255, 150 / 255, 70 / 255),
    "hlink": (0.0, 0.0, 1.0),
    "folHlink": (128 / 255, 0.0, 128 / 255),
}

_THEME_ALIAS_MAP: dict[str, str] = {
    "dark1": "dk1",
    "dk1": "dk1",
    "text1": "tx1",
    "tx1": "tx1",
    "light1": "lt1",
    "lt1": "lt1",
    "background1": "bg1",
    "bg1": "bg1",
    "dark2": "dk2",
    "dk2": "dk2",
    "text2": "tx2",
    "tx2": "tx2",
    "light2": "lt2",
    "lt2": "lt2",
    "background2": "bg2",
    "bg2": "bg2",
    "accent1": "accent1",
    "accent2": "accent2",
    "accent3": "accent3",
    "accent4": "accent4",
    "accent5": "accent5",
    "accent6": "accent6",
    "hyperlink": "hlink",
    "hlink": "hlink",
    "followedhyperlink": "folHlink",
    "folhlink": "folHlink",
}

_HIGHLIGHT_RGB: dict[str, tuple[float, float, float]] = {
    "black": (0.0, 0.0, 0.0),
    "blue": (0.0, 0.0, 1.0),
    "cyan": (0.0, 1.0, 1.0),
    "darkblue": (0.0, 0.0, 139 / 255),
    "darkcyan": (0.0, 139 / 255, 139 / 255),
    "darkgray": (169 / 255, 169 / 255, 169 / 255),
    "darkgreen": (0.0, 100 / 255, 0.0),
    "darkmagenta": (139 / 255, 0.0, 139 / 255),
    "darkred": (139 / 255, 0.0, 0.0),
    "darkyellow": (128 / 255, 128 / 255, 0.0),
    "green": (0.0, 1.0, 0.0),
    "lightgray": (211 / 255, 211 / 255, 211 / 255),
    "magenta": (1.0, 0.0, 1.0),
    "red": (1.0, 0.0, 0.0),
    "white": (1.0, 1.0, 1.0),
    "yellow": (1.0, 1.0, 0.0),
}

_RISKY_FIELD_KEYWORDS: frozenset[str] = frozenset(
    {
        "DDE",
        "DDEAUTO",
        "INCLUDEPICTURE",
        "INCLUDETEXT",
        "IMPORT",
        "LINK",
        "DATA",
        "RD",
        "DATABASE",
        "GLOSSARY",
    }
)

_HIGH_RISK_EXTERNAL_REL_TYPES: frozenset[str] = frozenset(
    {
        "attachedtemplate",
        "image",
        "frame",
        "oleobject",
        "subdocument",
        "externallink",
        "package",
    }
)

_PROPERTY_CHANGE_TAGS: frozenset[str] = frozenset(
    {
        "rPrChange",
        "pPrChange",
        "sectPrChange",
        "tblPrChange",
        "trPrChange",
        "tcPrChange",
        "tblGridChange",
        "tblPrExChange",
        "numberingChange",
    }
)

_EXTERNAL_SCHEMES_RE = re.compile(r"^(?:https?|ftp|file|mailto):|^\\\\", re.IGNORECASE)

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

_DROPPED_EXACT_PARTS: frozenset[str] = frozenset(
    {
        "word/comments.xml",
        "word/commentsextended.xml",
        "word/commentsids.xml",
        "word/commentsextensible.xml",
        "word/people.xml",
        "word/vbaproject.bin",
        "word/vbadata.xml",
        "docprops/custom.xml",
    }
)

_DROPPED_PREFIXES: tuple[str, ...] = (
    "word/embeddings/",
    "customxml/",
    "docprops/thumbnail.",
)


@dataclass
class _ShadingInfo:
    fill_rgb: Optional[tuple[float, float, float]] = None
    is_unclear: bool = False
    unclear_reason: Optional[str] = None
    has_definition: bool = False


@dataclass
class _StyleProps:
    based_on: Optional[str] = None
    style_type: str = "paragraph"
    vanish: Optional[bool] = None
    web_hidden: Optional[bool] = None
    size_pt: Optional[float] = None
    color_rgb: Optional[tuple[float, float, float]] = None
    color_is_auto: bool = False
    highlight_rgb: Optional[tuple[float, float, float]] = None
    shading: Optional[_ShadingInfo] = None


@dataclass
class _DocxThemeAndStyles:
    theme_colors: dict[str, tuple[float, float, float]]
    doc_default_props: _StyleProps
    styles: dict[str, _StyleProps]
    doc_bg_rgb: Optional[tuple[float, float, float]] = None
    doc_bg_unclear: Optional[str] = None

    def resolve_style_chain(self, style_id: Optional[str]) -> _StyleProps:
        merged = _StyleProps(
            vanish=self.doc_default_props.vanish,
            web_hidden=self.doc_default_props.web_hidden,
            size_pt=self.doc_default_props.size_pt,
            color_rgb=self.doc_default_props.color_rgb,
            color_is_auto=self.doc_default_props.color_is_auto,
            highlight_rgb=self.doc_default_props.highlight_rgb,
            shading=self.doc_default_props.shading,
        )
        if not style_id or style_id not in self.styles:
            return merged

        chain: list[_StyleProps] = []
        seen: set[str] = set()
        curr: Optional[str] = style_id
        while curr and curr in self.styles and curr not in seen:
            seen.add(curr)
            st = self.styles[curr]
            chain.append(st)
            curr = st.based_on
        # Apply base-most style first so derived styles override it.
        for st in reversed(chain):
            if st.vanish is not None:
                merged.vanish = st.vanish
            if st.web_hidden is not None:
                merged.web_hidden = st.web_hidden
            if st.size_pt is not None:
                merged.size_pt = st.size_pt
            if st.color_is_auto:
                merged.color_rgb = None
                merged.color_is_auto = True
            elif st.color_rgb is not None:
                merged.color_rgb = st.color_rgb
                merged.color_is_auto = False
            if st.highlight_rgb is not None:
                merged.highlight_rgb = st.highlight_rgb
            if st.shading is not None and st.shading.has_definition:
                merged.shading = st.shading
        return merged


@dataclass
class _FieldFrame:
    instr_parts: list[str] = field(default_factory=list)
    in_result: bool = False
    runs: list[ET.Element] = field(default_factory=list)
    result_runs: list[ET.Element] = field(default_factory=list)


@dataclass
class _DocxAnalysis:
    entries: dict[str, bytes]
    entry_order: list[str]
    findings: list[Finding]
    visible_hijacks: list[str]
    external_rels_by_part: dict[str, set[str]]
    dropped_parts: set[str]


def _hex_to_rgb(val: Optional[str]) -> Optional[tuple[float, float, float]]:
    if not val:
        return None
    cleaned = val.strip().lstrip("#")
    if not _HEX6_RE.match(cleaned):
        return None
    r = int(cleaned[0:2], 16) / 255.0
    g = int(cleaned[2:4], 16) / 255.0
    b = int(cleaned[4:6], 16) / 255.0
    return (r, g, b)


def _apply_tint_shade(
    rgb: tuple[float, float, float],
    tint_hex: Optional[str],
    shade_hex: Optional[str],
) -> tuple[float, float, float]:
    r, g, b = rgb
    if tint_hex and _HEX2_RE.match(tint_hex.strip()):
        t = int(tint_hex.strip(), 16) / 255.0
        r = r * t + (1.0 - t)
        g = g * t + (1.0 - t)
        b = b * t + (1.0 - t)
    if shade_hex and _HEX2_RE.match(shade_hex.strip()):
        s = int(shade_hex.strip(), 16) / 255.0
        r *= s
        g *= s
        b *= s
    return (max(0.0, min(1.0, r)), max(0.0, min(1.0, g)), max(0.0, min(1.0, b)))


def _resolve_color_value(
    val: Optional[str],
    theme_color: Optional[str],
    theme_tint: Optional[str],
    theme_shade: Optional[str],
    theme_colors: dict[str, tuple[float, float, float]],
) -> tuple[Optional[tuple[float, float, float]], bool]:
    """Return (rgb, is_auto)."""
    if val and val.strip().lower() == "auto":
        return (None, True)
    if val:
        rgb = _hex_to_rgb(val)
        if rgb is not None:
            return (rgb, False)
    if theme_color:
        mapped = _THEME_ALIAS_MAP.get(theme_color.strip().lower())
        if mapped and mapped in theme_colors:
            base = theme_colors[mapped]
            return (_apply_tint_shade(base, theme_tint, theme_shade), False)
    return (None, False)


def _parse_bool_toggle(el: ET.Element) -> bool:
    val = el.get(_w("val"))
    if val is None:
        return True
    return val.strip().lower() not in ("0", "false", "off", "none")


def _parse_shading(
    shd_el: Optional[ET.Element],
    theme_colors: dict[str, tuple[float, float, float]],
) -> Optional[_ShadingInfo]:
    if shd_el is None:
        return None
    pattern = (shd_el.get(_w("val")) or "").strip().lower()
    if pattern not in ("", "clear", "nil", "solid"):
        return _ShadingInfo(
            fill_rgb=None,
            is_unclear=True,
            unclear_reason=f"patterned shading ({pattern})",
            has_definition=True,
        )
    fill_val = shd_el.get(_w("fill"))
    theme_fill = shd_el.get(_w("themeFill"))
    theme_tint = shd_el.get(_w("themeFillTint"))
    theme_shade = shd_el.get(_w("themeFillShade"))

    if pattern == "solid":
        # In Word OOXML, val="solid" uses w:color as the fill color when fill is auto/missing.
        color_rgb, _ = _resolve_color_value(
            shd_el.get(_w("color")),
            shd_el.get(_w("themeColor")),
            shd_el.get(_w("themeTint")),
            shd_el.get(_w("themeShade")),
            theme_colors,
        )
        if color_rgb is not None:
            return _ShadingInfo(fill_rgb=color_rgb, has_definition=True)

    if fill_val and fill_val.strip().lower() == "auto" and not theme_fill:
        return _ShadingInfo(fill_rgb=None, has_definition=False)

    rgb, _ = _resolve_color_value(
        fill_val, theme_fill, theme_tint, theme_shade, theme_colors
    )
    if rgb is not None:
        return _ShadingInfo(fill_rgb=rgb, has_definition=True)
    return None


def _parse_rpr(
    rpr: Optional[ET.Element],
    theme_colors: dict[str, tuple[float, float, float]],
) -> _StyleProps:
    props = _StyleProps()
    if rpr is None:
        return props

    vanish_el = rpr.find(_w("vanish"))
    if vanish_el is not None:
        props.vanish = _parse_bool_toggle(vanish_el)

    web_hidden_el = rpr.find(_w("webHidden"))
    if web_hidden_el is not None:
        props.web_hidden = _parse_bool_toggle(web_hidden_el)

    sizes: list[float] = []
    for tag in ("sz", "szCs"):
        sz_el = rpr.find(_w(tag))
        if sz_el is not None:
            raw_sz = sz_el.get(_w("val"))
            if raw_sz:
                try:
                    sizes.append(float(raw_sz) / 2.0)
                except ValueError:
                    pass
    if sizes:
        props.size_pt = min(sizes)

    color_el = rpr.find(_w("color"))
    if color_el is not None:
        rgb, is_auto = _resolve_color_value(
            color_el.get(_w("val")),
            color_el.get(_w("themeColor")),
            color_el.get(_w("themeTint")),
            color_el.get(_w("themeShade")),
            theme_colors,
        )
        props.color_rgb = rgb
        props.color_is_auto = is_auto

    hl_el = rpr.find(_w("highlight"))
    if hl_el is not None:
        hl_val = (hl_el.get(_w("val")) or "").strip().lower()
        if hl_val and hl_val != "none":
            if hl_val in _HIGHLIGHT_RGB:
                props.highlight_rgb = _HIGHLIGHT_RGB[hl_val]

    shd_el = rpr.find(_w("shd"))
    if shd_el is not None:
        props.shading = _parse_shading(shd_el, theme_colors)

    return props


def _safe_parse_xml(raw: bytes, part_name: str) -> ET.Element:
    if _DOCTYPE_OR_ENTITY_RE.search(raw):
        raise InvalidFileError(
            f"DOCX XML in '{part_name}' contains disallowed DOCTYPE or ENTITY declarations."
        )
    try:
        return ET.fromstring(raw)
    except ET.ParseError as exc:
        raise InvalidFileError(
            f"Could not read DOCX: malformed XML in '{part_name}'."
        ) from exc


def _validate_zip_path(name: str) -> str:
    if "\x00" in name:
        raise InvalidFileError("Could not read DOCX: archive contains an invalid entry name.")
    normalized = name.replace("\\", "/")
    if normalized.startswith("/") or (len(normalized) >= 2 and normalized[1] == ":"):
        raise InvalidFileError(
            f"Could not read DOCX: archive entry '{name}' uses a disallowed absolute path."
        )
    parts = PurePosixPath(normalized).parts
    if ".." in parts:
        raise InvalidFileError(
            f"Could not read DOCX: archive entry '{name}' uses disallowed path traversal."
        )
    return normalized


def _read_docx_archive(data: bytes) -> tuple[dict[str, bytes], list[str]]:
    """Safely validate and decompress DOCX entries enforcing entry and 30 MB unzipped limits."""
    if data.startswith(_OLE2_SIGNATURE):
        raise InvalidFileError(
            "This DOCX appears to be password-protected or an older binary .doc file. "
            "Please unlock or convert it to an unencrypted .docx before scanning."
        )

    try:
        zf = zipfile.ZipFile(io.BytesIO(data), "r")
    except (zipfile.BadZipFile, zipfile.LargeZipFile, RuntimeError, ValueError) as exc:
        raise InvalidFileError(
            "Could not read DOCX: the file appears to be corrupted or is not a valid DOCX archive."
        ) from exc

    entries: dict[str, bytes] = {}
    entry_order: list[str] = []
    total_unzipped = 0

    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_DOCX_ENTRIES:
            raise InvalidFileError(
                f"DOCX archive contains {len(infos)} entries, exceeding the {MAX_DOCX_ENTRIES} entry limit."
            )

        for info in infos:
            safe_name = _validate_zip_path(info.filename)
            if info.is_dir():
                continue
            if info.flag_bits & 0x1:
                raise InvalidFileError(
                    "This DOCX contains encrypted archive entries. Please unlock it first."
                )
            buf = bytearray()
            try:
                with zf.open(info, "r") as stream:
                    while True:
                        chunk = stream.read(UPLOAD_CHUNK_SIZE_BYTES)
                        if not chunk:
                            break
                        total_unzipped += len(chunk)
                        if total_unzipped > MAX_DOCX_UNZIPPED_BYTES:
                            limit_mb = MAX_DOCX_UNZIPPED_BYTES // (1024 * 1024)
                            raise InvalidFileError(
                                f"DOCX unzipped content exceeds the {limit_mb} MB safety limit."
                            )
                        buf.extend(chunk)
            except InvalidFileError:
                raise
            except (zipfile.BadZipFile, RuntimeError, OSError, EOFError, ValueError) as exc:
                raise InvalidFileError(
                    f"Could not read DOCX: entry '{safe_name}' is corrupted or unreadable."
                ) from exc

            entries[safe_name] = bytes(buf)
            entry_order.append(safe_name)

    if "[Content_Types].xml" not in entries or "word/document.xml" not in entries:
        raise InvalidFileError(
            "Could not read DOCX: missing required Word document parts ([Content_Types].xml or word/document.xml)."
        )

    return entries, entry_order


def _parse_theme_colors(entries: dict[str, bytes]) -> dict[str, tuple[float, float, float]]:
    colors = dict(_DEFAULT_THEME_COLORS)
    theme_raw = entries.get("word/theme/theme1.xml")
    if not theme_raw:
        return colors
    root = _safe_parse_xml(theme_raw, "word/theme/theme1.xml")
    clr_scheme = root.find(f".//{_a('clrScheme')}")
    if clr_scheme is None:
        return colors

    for child in clr_scheme:
        slot = _local(child.tag)
        srgb = child.find(_a("srgbClr"))
        sys_clr = child.find(_a("sysClr"))
        rgb: Optional[tuple[float, float, float]] = None
        if srgb is not None:
            rgb = _hex_to_rgb(srgb.get("val"))
        elif sys_clr is not None:
            rgb = _hex_to_rgb(sys_clr.get("lastClr")) or _hex_to_rgb(sys_clr.get("val"))
        if rgb is not None:
            colors[slot] = rgb

    # Synchronize semantic aliases when base slots are present.
    if "dk1" in colors and "tx1" not in colors:
        colors["tx1"] = colors["dk1"]
    if "lt1" in colors and "bg1" not in colors:
        colors["bg1"] = colors["lt1"]
    if "dk2" in colors and "tx2" not in colors:
        colors["tx2"] = colors["dk2"]
    if "lt2" in colors and "bg2" not in colors:
        colors["bg2"] = colors["lt2"]
    return colors


def _parse_styles(
    entries: dict[str, bytes],
    theme_colors: dict[str, tuple[float, float, float]],
) -> tuple[_StyleProps, dict[str, _StyleProps]]:
    doc_default = _StyleProps()
    styles: dict[str, _StyleProps] = {}
    styles_raw = entries.get("word/styles.xml")
    if not styles_raw:
        return doc_default, styles

    root = _safe_parse_xml(styles_raw, "word/styles.xml")
    defaults_rpr = root.find(f".//{_w('docDefaults')}/{_w('rPrDefault')}/{_w('rPr')}")
    if defaults_rpr is not None:
        doc_default = _parse_rpr(defaults_rpr, theme_colors)

    for st_el in root.findall(_w("style")):
        style_id = st_el.get(_w("styleId"))
        if not style_id:
            continue
        style_type = (st_el.get(_w("type")) or "paragraph").lower()
        rpr = st_el.find(_w("rPr"))
        props = _parse_rpr(rpr, theme_colors)
        props.style_type = style_type

        based_on_el = st_el.find(_w("basedOn"))
        if based_on_el is not None:
            props.based_on = based_on_el.get(_w("val"))

        # Paragraph shading defined inside the style.
        ppr_shd = st_el.find(f"{_w('pPr')}/{_w('shd')}")
        if ppr_shd is not None and props.shading is None:
            props.shading = _parse_shading(ppr_shd, theme_colors)

        # Table styles may define conditional formatting / banded cell shading.
        if style_type == "table":
            tc_shd = st_el.find(f".//{_w('tcPr')}/{_w('shd')}")
            tbl_style_pr = st_el.find(_w("tblStylePr"))
            if tc_shd is not None or tbl_style_pr is not None:
                props.shading = _ShadingInfo(
                    fill_rgb=None,
                    is_unclear=True,
                    unclear_reason="table style shading",
                    has_definition=True,
                )

        styles[style_id] = props

    return doc_default, styles


def _parse_document_background(
    doc_root: ET.Element,
    theme_colors: dict[str, tuple[float, float, float]],
) -> tuple[Optional[tuple[float, float, float]], Optional[str]]:
    bg_el = doc_root.find(_w("background"))
    if bg_el is None:
        return (None, None)
    # Any VML background child (image/gradient/pattern) makes background visually unclear.
    if bg_el.find(f".//{_v('background')}") is not None or list(bg_el):
        return (None, "document background graphic or fill")
    rgb, _ = _resolve_color_value(
        bg_el.get(_w("color")),
        bg_el.get(_w("themeColor")),
        bg_el.get(_w("themeTint")),
        bg_el.get(_w("themeShade")),
        theme_colors,
    )
    if rgb is not None:
        return (rgb, None)
    return (None, None)


_ET_NS_LOCK = threading.Lock()
_XMLNS_DECL_RE = re.compile(r'\b(xmlns(?::[A-Za-z_][\w.-]*)?)\s*=')


def _extract_xml_namespaces(
    raw: bytes,
    part_name: str,
) -> tuple[list[tuple[str, str]], dict[str, str]]:
    """Return (root_ns_declarations, uri_to_prefix_map) from raw OOXML bytes."""
    if _DOCTYPE_OR_ENTITY_RE.search(raw):
        raise InvalidFileError(
            f"DOCX XML in '{part_name}' contains disallowed DOCTYPE or ENTITY declarations."
        )

    root_ns: list[tuple[str, str]] = []
    seen_root_attrs: set[str] = set()
    uri_to_prefix: dict[str, str] = {}
    root_started = False

    try:
        for event, elem in ET.iterparse(io.BytesIO(raw), events=("start-ns", "start")):
            if event == "start-ns":
                prefix, uri = elem  # type: ignore[misc]
                if not root_started:
                    attr_name = "xmlns" if not prefix else f"xmlns:{prefix}"
                    if attr_name not in seen_root_attrs:
                        seen_root_attrs.add(attr_name)
                        root_ns.append((prefix, uri))
                    # Root declarations win when a URI appears multiple times.
                    uri_to_prefix.setdefault(uri, prefix)
                else:
                    uri_to_prefix.setdefault(uri, prefix)
            elif event == "start":
                root_started = True
    except ET.ParseError as exc:
        raise InvalidFileError(
            f"Could not read DOCX: malformed XML in '{part_name}'."
        ) from exc

    return root_ns, uri_to_prefix


def _find_root_open_tag_span(xml_text: str) -> Optional[tuple[int, int, bool]]:
    """Locate (start, end_exclusive, is_self_closing) of the root element opening tag."""
    n = len(xml_text)
    i = 0
    while i < n:
        lt = xml_text.find("<", i)
        if lt == -1:
            return None
        if xml_text.startswith("<?", lt):
            end_pi = xml_text.find("?>", lt + 2)
            if end_pi == -1:
                return None
            i = end_pi + 2
            continue
        if xml_text.startswith("<!--", lt):
            end_c = xml_text.find("-->", lt + 4)
            if end_c == -1:
                return None
            i = end_c + 3
            continue
        # Found root element opening tag; scan to matching '>' respecting quotes.
        quote: Optional[str] = None
        j = lt + 1
        while j < n:
            ch = xml_text[j]
            if quote is not None:
                if ch == quote:
                    quote = None
            elif ch in ('"', "'"):
                quote = ch
            elif ch == ">":
                is_self_closing = j > lt + 1 and xml_text[j - 1] == "/"
                return (lt, j + 1, is_self_closing)
            j += 1
        return None
    return None


def _serialize_xml_preserving_namespaces(
    root: ET.Element,
    original_raw: bytes,
    part_name: str,
) -> bytes:
    """Serialize an ElementTree preserving every original namespace prefix and root xmlns declaration."""
    root_ns, uri_to_prefix = _extract_xml_namespaces(original_raw, part_name)

    with _ET_NS_LOCK:
        saved_map = dict(ET._namespace_map)
        try:
            for uri, prefix in uri_to_prefix.items():
                ET._namespace_map[uri] = prefix
            serialized_bytes = ET.tostring(
                root,
                encoding="utf-8",
                xml_declaration=True,
            )
        finally:
            ET._namespace_map.clear()
            ET._namespace_map.update(saved_map)

    if not root_ns:
        return serialized_bytes

    xml_text = serialized_bytes.decode("utf-8")
    span = _find_root_open_tag_span(xml_text)
    if span is None:
        return serialized_bytes

    tag_start, tag_end, is_self_closing = span
    open_tag = xml_text[tag_start:tag_end]
    existing_decls = set(_XMLNS_DECL_RE.findall(open_tag))

    extra_decls: list[str] = []
    for prefix, uri in root_ns:
        attr_name = "xmlns" if not prefix else f"xmlns:{prefix}"
        if attr_name not in existing_decls:
            existing_decls.add(attr_name)
            extra_decls.append(f" {attr_name}={quoteattr(uri)}")

    if not extra_decls:
        return serialized_bytes

    insert_at = tag_end - 2 if is_self_closing else tag_end - 1
    patched = xml_text[:insert_at] + "".join(extra_decls) + xml_text[insert_at:]
    return patched.encode("utf-8")


def _rels_path_for_part(part_name: str) -> str:
    if part_name == "":
        return "_rels/.rels"
    parent, fname = posixpath.split(part_name)
    if parent:
        return f"{parent}/_rels/{fname}.rels"
    return f"_rels/{fname}.rels"


def _rels_owner_part(rels_path: str) -> str:
    """Map a .rels archive path back to its owning part path (or '' for package root _rels/.rels)."""
    if rels_path == "_rels/.rels":
        return ""
    rels_dir = posixpath.dirname(rels_path)
    owner_dir = posixpath.dirname(rels_dir)
    owner_file = posixpath.basename(rels_path)[: -len(".rels")]
    return posixpath.join(owner_dir, owner_file) if owner_dir else owner_file


def _resolve_rel_target(rels_path: str, target: str) -> str:
    # _rels/.rels -> package root
    if rels_path == "_rels/.rels":
        base_dir = ""
    else:
        rels_dir = posixpath.dirname(rels_path)
        base_dir = posixpath.dirname(rels_dir)
    if target.startswith("/"):
        return posixpath.normpath(target.lstrip("/"))
    return posixpath.normpath(posixpath.join(base_dir, target))


def _is_dropped_part(part_name: str) -> bool:
    low = part_name.lower()
    if low in _DROPPED_EXACT_PARTS:
        return True
    return any(low.startswith(prefix) for prefix in _DROPPED_PREFIXES)


def _load_external_rels(entries: dict[str, bytes]) -> tuple[dict[str, set[str]], list[Finding], bool]:
    """Scan every .rels file for external links, macros, and remote templates."""
    external_by_part: dict[str, set[str]] = {}
    findings: list[Finding] = []
    macro_found_in_rels = False

    for name, raw in entries.items():
        if not name.lower().endswith(".rels"):
            continue
        root = _safe_parse_xml(raw, name)
        # Map rels file back to its owning part.
        if name == "_rels/.rels":
            owner_part = ""
        else:
            rels_dir = posixpath.dirname(name)
            owner_dir = posixpath.dirname(rels_dir)
            owner_file = posixpath.basename(name)[: -len(".rels")]
            owner_part = posixpath.join(owner_dir, owner_file) if owner_dir else owner_file

        ext_ids = external_by_part.setdefault(owner_part, set())
        for rel_el in root:
            if _local(rel_el.tag) != "Relationship":
                continue
            rel_id = rel_el.get("Id") or ""
            rel_type = rel_el.get("Type") or ""
            rel_type_short = rel_type.rsplit("/", 1)[-1].lower()
            target = rel_el.get("Target") or ""
            target_mode = (rel_el.get("TargetMode") or "").strip().lower()

            if "vbaproject" in rel_type_short or "vbadata" in rel_type_short or target.lower().endswith("vbaproject.bin"):
                macro_found_in_rels = True

            if target_mode == "external":
                if rel_id:
                    ext_ids.add(rel_id)
                is_high = rel_type_short in _HIGH_RISK_EXTERNAL_REL_TYPES
                findings.append(
                    Finding(
                        category="external_link",
                        severity="high" if is_high else "medium",
                        page=None,
                        bbox=None,
                        text=f"{rel_type_short or 'external'}: {_snippet(target, 140)}",
                        reason=(
                            f"Relationship in '{name}' points to an external target ({rel_type_short or 'link'}). "
                            + (
                                "Remote templates, images, or OLE objects can trigger outbound requests when opened."
                                if is_high
                                else "External hyperlinks are unwrapped in the Safe Copy while keeping visible text."
                            )
                        ),
                    )
                )

    return external_by_part, findings, macro_found_in_rels


def _find_hijack_labels(text: str) -> list[str]:
    stripped, _ = _strip_invisible_with_map(text)
    if not stripped.strip():
        return []
    labels: list[str] = []
    seen: set[str] = set()
    for label, pattern in _HIJACK_PATTERNS:
        if pattern.search(stripped) and label not in seen:
            seen.add(label)
            labels.append(label)
    return labels


def _find_invisible_chars_summary(text: str) -> Optional[str]:
    zw = sum(1 for ch in text if ord(ch) in _ZERO_WIDTH_CODEPOINTS)
    bidi = sum(1 for ch in text if ord(ch) in _BIDI_CODEPOINTS)
    tags = sum(1 for ch in text if ord(ch) in _TAG_CODEPOINTS)
    total = zw + bidi + tags
    if total == 0:
        return None
    parts: list[str] = []
    if zw:
        parts.append(f"{zw} zero-width")
    if bidi:
        parts.append(f"{bidi} bidi control")
    if tags:
        parts.append(f"{tags} Unicode tag")
    return ", ".join(parts)


def _extract_field_keyword(instr: str) -> str:
    cleaned = instr.strip().lstrip("{").strip()
    if not cleaned:
        return ""
    return cleaned.split(None, 1)[0].upper()


def _is_external_hyperlink_instr(instr: str) -> bool:
    kw = _extract_field_keyword(instr)
    if kw != "HYPERLINK":
        return False
    rest = instr.strip()[len("HYPERLINK"):].strip()
    # Skip switches like \l "bookmark"
    if rest.startswith("\\l ") or rest.startswith("\\L "):
        return False
    match = re.search(r'"([^"]+)"', rest)
    target = match.group(1) if match else rest.split(None, 1)[0] if rest else ""
    return bool(_EXTERNAL_SCHEMES_RE.match(target.strip()))


def _collect_run_text(run_el: ET.Element, include_del_text: bool = True) -> str:
    parts: list[str] = []
    for child in run_el:
        local = _local(child.tag)
        if local == "t" and child.text:
            parts.append(child.text)
        elif include_del_text and local == "delText" and child.text:
            parts.append(child.text)
        elif local == "tab":
            parts.append("\t")
        elif local in ("br", "cr"):
            parts.append(" ")
    return "".join(parts)


def _collect_element_text(el: ET.Element, include_del_text: bool = True) -> str:
    parts: list[str] = []
    for node in el.iter():
        local = _local(node.tag)
        if local == "t" and node.text:
            parts.append(node.text)
        elif include_del_text and local == "delText" and node.text:
            parts.append(node.text)
        elif local == "tab":
            parts.append("\t")
        elif local in ("br", "cr"):
            parts.append(" ")
    return "".join(parts)


def _evaluate_run_visibility(
    run_el: ET.Element,
    p_style: _StyleProps,
    cell_shading: Optional[_ShadingInfo],
    row_or_table_shading: Optional[_ShadingInfo],
    table_style_props: Optional[_StyleProps],
    in_textbox: bool,
    ts: _DocxThemeAndStyles,
) -> tuple[bool, bool, bool, Optional[str], Optional[str]]:
    """Evaluate a run's hidden/tiny/white/needs-review state.

    Returns:
      (is_vanished, is_tiny, is_confirmed_low_contrast, needs_review_reason, detail_reason)
    """
    rpr = run_el.find(_w("rPr"))
    run_props = _parse_rpr(rpr, ts.theme_colors)
    r_style_id = None
    if rpr is not None:
        r_style_el = rpr.find(_w("rStyle"))
        if r_style_el is not None:
            r_style_id = r_style_el.get(_w("val"))
    r_style = ts.resolve_style_chain(r_style_id) if r_style_id else _StyleProps()

    def pick(attr: str):
        val = getattr(run_props, attr)
        if val is not None:
            return val
        val = getattr(r_style, attr)
        if val is not None:
            return val
        return getattr(p_style, attr)

    vanished = bool(pick("vanish")) or bool(pick("web_hidden"))
    if vanished:
        detail = "Run has Word hidden text formatting (<w:vanish/> or <w:webHidden/>)."
    else:
        detail = None

    size_pt = pick("size_pt")
    is_tiny = size_pt is not None and size_pt < TINY_FONT_PT

    # Resolve text color (explicit auto overrides inherited color).
    if run_props.color_is_auto:
        text_rgb = None
    elif run_props.color_rgb is not None:
        text_rgb = run_props.color_rgb
    elif r_style.color_is_auto:
        text_rgb = None
    elif r_style.color_rgb is not None:
        text_rgb = r_style.color_rgb
    elif p_style.color_is_auto:
        text_rgb = None
    else:
        text_rgb = p_style.color_rgb

    if text_rgb is None:
        return (vanished, is_tiny, False, None, detail)

    # Resolve background RGB strictly from innermost to outermost.
    bg_rgb: Optional[tuple[float, float, float]] = None
    unclear_reason: Optional[str] = None

    if run_props.highlight_rgb is not None:
        bg_rgb = run_props.highlight_rgb
    elif r_style.highlight_rgb is not None:
        bg_rgb = r_style.highlight_rgb
    elif p_style.highlight_rgb is not None:
        bg_rgb = p_style.highlight_rgb
    else:
        for candidate in (
            run_props.shading,
            r_style.shading,
            p_style.shading,
            cell_shading,
            row_or_table_shading,
        ):
            if candidate is None or not candidate.has_definition:
                continue
            if candidate.is_unclear:
                unclear_reason = candidate.unclear_reason or "patterned shading"
                break
            if candidate.fill_rgb is not None:
                bg_rgb = candidate.fill_rgb
                break

    if bg_rgb is None and unclear_reason is None:
        if in_textbox:
            unclear_reason = "text box or shape background"
        elif table_style_props is not None and table_style_props.shading and table_style_props.shading.is_unclear:
            unclear_reason = table_style_props.shading.unclear_reason or "table style background"
        elif ts.doc_bg_unclear:
            unclear_reason = ts.doc_bg_unclear
        elif ts.doc_bg_rgb is not None:
            bg_rgb = ts.doc_bg_rgb
        else:
            bg_rgb = (1.0, 1.0, 1.0)

    if bg_rgb is not None:
        ratio = _contrast_ratio(text_rgb, bg_rgb)
        if ratio < MIN_CONTRAST_RATIO:
            return (
                vanished,
                is_tiny,
                True,
                None,
                f"Low-contrast / white text (contrast ratio {ratio:.2f}:1 against background).",
            )
        return (vanished, is_tiny, False, None, detail)

    # Background is unclear: if text is light/white relative to white paper, flag Needs review
    # and NEVER delete it in Safe Copy.
    ratio_vs_white = _contrast_ratio(text_rgb, (1.0, 1.0, 1.0))
    if ratio_vs_white < MIN_CONTRAST_RATIO:
        return (vanished, is_tiny, False, unclear_reason or "unclear background", detail)
    return (vanished, is_tiny, False, None, detail)


def _story_parts(entry_order: list[str]) -> list[str]:
    parts: list[str] = []
    for name in entry_order:
        low = name.lower()
        if low == "word/document.xml":
            parts.append(name)
        elif re.match(r"^word/(?:header|footer)\d*\.xml$", low):
            parts.append(name)
        elif low in ("word/footnotes.xml", "word/endnotes.xml"):
            parts.append(name)
    return parts


def _scan_story_xml(
    part_name: str,
    root: ET.Element,
    ts: _DocxThemeAndStyles,
    findings: list[Finding],
    visible_hijacks: list[str],
    check_only_visible_hijacks: bool = False,
) -> None:
    """Walk a Word XML story part keeping ancestor shading/textbox/table-style context."""
    field_stack: list[_FieldFrame] = []

    def emit(finding: Finding) -> None:
        if not check_only_visible_hijacks:
            findings.append(finding)

    def walk(
        el: ET.Element,
        p_style: _StyleProps,
        cell_shading: Optional[_ShadingInfo],
        table_shading: Optional[_ShadingInfo],
        table_style_props: Optional[_StyleProps],
        in_textbox: bool,
        in_deletion: bool,
        in_insertion: bool,
        para_visible_chunks: Optional[list[str]],
        para_hidden_chunks: Optional[list[str]],
    ) -> None:
        local = _local(el.tag)

        # Tracked deletions / moveFrom
        if local in ("del", "moveFrom"):
            del_text = _collect_element_text(el, include_del_text=True).strip()
            author = el.get(_w("author")) or "unknown author"
            date = el.get(_w("date")) or ""
            meta_str = f" by {author}" + (f" on {date}" if date else "")
            if del_text:
                emit(
                    Finding(
                        category="tracked_change",
                        severity="high",
                        page=None,
                        bbox=None,
                        text=_snippet(del_text),
                        reason=(
                            f"Tracked deletion{meta_str} in '{part_name}'. Deleted text stays inside "
                            "the file even when hidden in No Markup view; dropped in the Safe Copy."
                        ),
                    )
                )
                for label in _find_hijack_labels(del_text):
                    emit(
                        Finding(
                            category="hijack_phrase",
                            severity="high",
                            page=None,
                            bbox=None,
                            text=_snippet(del_text),
                            reason=(
                                f"Tracked deletion contains a known AI hijack pattern ({label}). "
                                "Removed in the Safe Copy."
                            ),
                        )
                    )
            return

        # Tracked insertions / moveTo
        if local in ("ins", "moveTo"):
            ins_text = _collect_element_text(el, include_del_text=False).strip()
            author = el.get(_w("author")) or "unknown author"
            date = el.get(_w("date")) or ""
            meta_str = f" by {author}" + (f" on {date}" if date else "")
            if ins_text:
                emit(
                    Finding(
                        category="tracked_change",
                        severity="medium",
                        page=None,
                        bbox=None,
                        text=_snippet(ins_text),
                        reason=(
                            f"Tracked insertion{meta_str} in '{part_name}'. "
                            "Accepted into plain text (author metadata removed) in the Safe Copy."
                        ),
                    )
                )
            for child in el:
                walk(
                    child,
                    p_style,
                    cell_shading,
                    table_shading,
                    table_style_props,
                    in_textbox,
                    in_deletion,
                    True,
                    para_visible_chunks,
                    para_hidden_chunks,
                )
            return

        # Table context
        if local == "tbl":
            tbl_pr = el.find(_w("tblPr"))
            new_tbl_shading = table_shading
            new_tbl_style = table_style_props
            if tbl_pr is not None:
                shd_el = tbl_pr.find(_w("shd"))
                parsed_shd = _parse_shading(shd_el, ts.theme_colors)
                if parsed_shd is not None and parsed_shd.has_definition:
                    new_tbl_shading = parsed_shd
                ts_el = tbl_pr.find(_w("tblStyle"))
                if ts_el is not None:
                    ts_id = ts_el.get(_w("val"))
                    new_tbl_style = ts.resolve_style_chain(ts_id) if ts_id else None
            for child in el:
                walk(
                    child,
                    p_style,
                    None,
                    new_tbl_shading,
                    new_tbl_style,
                    in_textbox,
                    in_deletion,
                    in_insertion,
                    para_visible_chunks,
                    para_hidden_chunks,
                )
            return

        # Table cell context
        if local == "tc":
            tc_pr = el.find(_w("tcPr"))
            new_cell_shading = cell_shading
            if tc_pr is not None:
                shd_el = tc_pr.find(_w("shd"))
                parsed_shd = _parse_shading(shd_el, ts.theme_colors)
                if parsed_shd is not None and parsed_shd.has_definition:
                    new_cell_shading = parsed_shd
            for child in el:
                walk(
                    child,
                    p_style,
                    new_cell_shading,
                    table_shading,
                    table_style_props,
                    in_textbox,
                    in_deletion,
                    in_insertion,
                    para_visible_chunks,
                    para_hidden_chunks,
                )
            return

        # Text box / VML shape context (background may be drawn on enclosing shape)
        if local in ("txbxContent", "textbox"):
            for child in el:
                walk(
                    child,
                    p_style,
                    cell_shading,
                    table_shading,
                    table_style_props,
                    True,
                    in_deletion,
                    in_insertion,
                    para_visible_chunks,
                    para_hidden_chunks,
                )
            return

        # Simple field (<w:fldSimple w:instr="...">)
        if local == "fldSimple":
            instr = (el.get(_w("instr")) or "").strip()
            kw = _extract_field_keyword(instr)
            if kw in _RISKY_FIELD_KEYWORDS:
                emit(
                    Finding(
                        category="field_code",
                        severity="high",
                        page=None,
                        bbox=None,
                        text=_snippet(instr),
                        reason=(
                            f"Risky Word field code '{kw}' in '{part_name}'. "
                            "Fields like DDE or INCLUDEPICTURE can execute external commands or fetch remote content; removed in the Safe Copy."
                        ),
                    )
                )
                return
            if _is_external_hyperlink_instr(instr):
                emit(
                    Finding(
                        category="external_link",
                        severity="medium",
                        page=None,
                        bbox=None,
                        text=_snippet(instr),
                        reason=(
                            f"External HYPERLINK field in '{part_name}'. "
                            "Removed in the Safe Copy while keeping visible display text."
                        ),
                    )
                )
            for child in el:
                walk(
                    child,
                    p_style,
                    cell_shading,
                    table_shading,
                    table_style_props,
                    in_textbox,
                    in_deletion,
                    in_insertion,
                    para_visible_chunks,
                    para_hidden_chunks,
                )
            return

        # Image alt text (DrawingML & VML)
        if local in ("docPr", "cNvPr"):
            for attr_name in ("descr", "title"):
                val = (el.get(attr_name) or "").strip()
                if not val:
                    continue
                inv = _find_invisible_chars_summary(val)
                if inv:
                    emit(
                        Finding(
                            category="zero_width_or_bidi",
                            severity="high",
                            page=None,
                            bbox=None,
                            text=_snippet(val),
                            reason=f"Image alt text ({attr_name}) contains invisible characters ({inv}).",
                        )
                    )
                labels = _find_hijack_labels(val)
                if labels:
                    emit(
                        Finding(
                            category="hijack_phrase",
                            severity="high",
                            page=None,
                            bbox=None,
                            text=f"Alt text ({attr_name}): {_snippet(val)}",
                            reason=(
                                f"Image alt text matches a known AI hijack pattern ({', '.join(labels)}). "
                                "Scrubbed in the Safe Copy."
                            ),
                        )
                    )
            return

        if local == "shape":
            alt_val = (el.get("alt") or "").strip()
            if alt_val:
                labels = _find_hijack_labels(alt_val)
                if labels:
                    emit(
                        Finding(
                            category="hijack_phrase",
                            severity="high",
                            page=None,
                            bbox=None,
                            text=f"Shape alt text: {_snippet(alt_val)}",
                            reason=(
                                f"VML shape alt text matches a known AI hijack pattern ({', '.join(labels)}). "
                                "Scrubbed in the Safe Copy."
                            ),
                        )
                    )
        if local == "imagedata":
            title_val = (el.get(_o("title")) or "").strip()
            if title_val:
                labels = _find_hijack_labels(title_val)
                if labels:
                    emit(
                        Finding(
                            category="hijack_phrase",
                            severity="high",
                            page=None,
                            bbox=None,
                            text=f"Image title: {_snippet(title_val)}",
                            reason=(
                                f"Embedded VML image title matches a known AI hijack pattern ({', '.join(labels)}). "
                                "Scrubbed in the Safe Copy."
                            ),
                        )
                    )

        # Paragraph boundary
        if local == "p":
            new_p_style = _StyleProps()
            ppr = el.find(_w("pPr"))
            if ppr is not None:
                ps_el = ppr.find(_w("pStyle"))
                if ps_el is not None:
                    new_p_style = ts.resolve_style_chain(ps_el.get(_w("val")))
                p_shd = _parse_shading(ppr.find(_w("shd")), ts.theme_colors)
                if p_shd is not None and p_shd.has_definition:
                    new_p_style.shading = p_shd
            vis_chunks: list[str] = []
            hid_chunks: list[str] = []
            for child in el:
                walk(
                    child,
                    new_p_style,
                    cell_shading,
                    table_shading,
                    table_style_props,
                    in_textbox,
                    in_deletion,
                    in_insertion,
                    vis_chunks,
                    hid_chunks,
                )
            vis_joined = "".join(vis_chunks).strip()
            hid_joined = "".join(hid_chunks).strip()
            if vis_joined:
                vis_labels = _find_hijack_labels(vis_joined)
                if vis_labels:
                    if check_only_visible_hijacks:
                        visible_hijacks.append(_snippet(vis_joined))
                    else:
                        emit(
                            Finding(
                                category="hijack_phrase",
                                severity="high",
                                page=None,
                                bbox=None,
                                text=_snippet(vis_joined),
                                reason=(
                                    f"Visible text matches a known AI hijack pattern ({', '.join(vis_labels)}). "
                                    "Because this text is visible, it remains in the Safe Copy."
                                ),
                            )
                        )
                        visible_hijacks.append(_snippet(vis_joined))
            if hid_joined:
                hid_labels = _find_hijack_labels(hid_joined)
                if hid_labels:
                    emit(
                        Finding(
                            category="hijack_phrase",
                            severity="high",
                            page=None,
                            bbox=None,
                            text=_snippet(hid_joined),
                            reason=(
                                f"Hidden or tiny text matches a known AI hijack pattern ({', '.join(hid_labels)}). "
                                "Removed in the Safe Copy."
                            ),
                        )
                    )
            return

        # Run element: inspect complex field markers, drawings/alt text, visibility, tiny size, invisible chars.
        if local == "r":
            for child in el:
                c_local = _local(child.tag)
                if c_local == "fldChar":
                    ftype = (child.get(_w("fldCharType")) or "").strip().lower()
                    if ftype == "begin":
                        field_stack.append(_FieldFrame())
                    elif ftype == "separate" and field_stack:
                        field_stack[-1].in_result = True
                    elif ftype == "end" and field_stack:
                        frame = field_stack.pop()
                        instr = "".join(frame.instr_parts).strip()
                        kw = _extract_field_keyword(instr)
                        if kw in _RISKY_FIELD_KEYWORDS:
                            emit(
                                Finding(
                                    category="field_code",
                                    severity="high",
                                    page=None,
                                    bbox=None,
                                    text=_snippet(instr),
                                    reason=(
                                        f"Risky Word field code '{kw}' in '{part_name}'. "
                                        "Fields like DDE or INCLUDEPICTURE can execute external commands or fetch remote content; removed in the Safe Copy."
                                    ),
                                )
                            )
                        elif _is_external_hyperlink_instr(instr):
                            emit(
                                Finding(
                                    category="external_link",
                                    severity="medium",
                                    page=None,
                                    bbox=None,
                                    text=_snippet(instr),
                                    reason=(
                                        f"External HYPERLINK field in '{part_name}'. "
                                        "Removed in the Safe Copy while keeping visible display text."
                                    ),
                                )
                            )
                elif c_local == "instrText" and child.text and field_stack:
                    field_stack[-1].instr_parts.append(child.text)
                elif c_local in ("drawing", "pict", "object", "txbxContent", "textbox"):
                    walk(
                        child,
                        p_style,
                        cell_shading,
                        table_shading,
                        table_style_props,
                        in_textbox,
                        in_deletion,
                        in_insertion,
                        para_visible_chunks,
                        para_hidden_chunks,
                    )

            run_text = _collect_run_text(el, include_del_text=False)
            if not run_text.strip():
                return

            # Skip field instruction text from regular paragraph visible text checks.
            if field_stack and not field_stack[-1].in_result:
                return

            vanished, is_tiny, is_low_contrast, needs_review_reason, detail = (
                _evaluate_run_visibility(
                    el,
                    p_style,
                    cell_shading,
                    table_shading,
                    table_style_props,
                    in_textbox,
                    ts,
                )
            )

            inv_summary = _find_invisible_chars_summary(run_text)
            if inv_summary:
                emit(
                    Finding(
                        category="zero_width_or_bidi",
                        severity="high",
                        page=None,
                        bbox=None,
                        text=_snippet(run_text),
                        reason=(
                            f"Contains {inv_summary} characters in '{part_name}'. "
                            "Invisible characters are stripped in the Safe Copy."
                        ),
                    )
                )

            if vanished or is_low_contrast:
                emit(
                    Finding(
                        category="hidden_text",
                        severity="high",
                        page=None,
                        bbox=None,
                        text=_snippet(run_text),
                        reason=(
                            f"{detail or 'Hidden text detected'} (in '{part_name}'). "
                            "Removed in the Safe Copy."
                        ),
                    )
                )
                if para_hidden_chunks is not None:
                    para_hidden_chunks.append(run_text)
                return

            if is_tiny:
                rpr = el.find(_w("rPr"))
                rp = _parse_rpr(rpr, ts.theme_colors)
                sz = rp.size_pt if rp.size_pt is not None else p_style.size_pt
                sz_label = f"{sz:.1f} pt" if sz is not None else f"< {TINY_FONT_PT:.0f} pt"
                emit(
                    Finding(
                        category="tiny_text",
                        severity="high",
                        page=None,
                        bbox=None,
                        text=_snippet(run_text),
                        reason=(
                            f"Tiny font size ({sz_label}) in '{part_name}'. "
                            "Text smaller than 5 pt is nearly unreadable and is removed in the Safe Copy."
                        ),
                    )
                )
                if para_hidden_chunks is not None:
                    para_hidden_chunks.append(run_text)
                return

            if needs_review_reason:
                emit(
                    Finding(
                        category="needs_review",
                        severity="medium",
                        page=None,
                        bbox=None,
                        text=_snippet(run_text),
                        reason=(
                            f"Light text appears over an unclear background ({needs_review_reason}) "
                            f"in '{part_name}'. Needs manual review; kept in the Safe Copy so visible text is not removed."
                        ),
                    )
                )

            if para_visible_chunks is not None:
                para_visible_chunks.append(run_text)
            return

        # Default recurse
        for child in el:
            walk(
                child,
                p_style,
                cell_shading,
                table_shading,
                table_style_props,
                in_textbox,
                in_deletion,
                in_insertion,
                para_visible_chunks,
                para_hidden_chunks,
            )

    walk(root, _StyleProps(), None, None, None, False, False, False, None, None)


def _scan_comments(entries: dict[str, bytes], findings: list[Finding]) -> None:
    raw = entries.get("word/comments.xml")
    if not raw:
        return
    root = _safe_parse_xml(raw, "word/comments.xml")
    for c_el in root.findall(_w("comment")):
        author = c_el.get(_w("author")) or "unknown author"
        date = c_el.get(_w("date")) or ""
        text = _collect_element_text(c_el, include_del_text=True).strip()
        if not text:
            continue
        meta = f" by {author}" + (f" on {date}" if date else "")
        findings.append(
            Finding(
                category="comment",
                severity="medium",
                page=None,
                bbox=None,
                text=_snippet(text),
                reason=(
                    f"Reviewer comment{meta}. Comments can contain hidden instructions or internal notes; "
                    "removed in the Safe Copy."
                ),
            )
        )
        labels = _find_hijack_labels(text)
        if labels:
            findings.append(
                Finding(
                    category="hijack_phrase",
                    severity="high",
                    page=None,
                    bbox=None,
                    text=_snippet(text),
                    reason=(
                        f"Comment text matches a known AI hijack pattern ({', '.join(labels)}). "
                        "Removed in the Safe Copy."
                    ),
                )
            )


def _scan_macros(entries: dict[str, bytes], macro_in_rels: bool, findings: list[Finding]) -> None:
    macro_parts = [
        name
        for name in entries
        if name.lower() in ("word/vbaproject.bin", "word/vbadata.xml")
    ]
    ct_raw = entries.get("[Content_Types].xml")
    macro_in_ct = bool(
        ct_raw and (b"macroenabled" in ct_raw.lower() or b"vbaproject" in ct_raw.lower())
    )
    if macro_parts or macro_in_rels or macro_in_ct:
        detail = ", ".join(macro_parts) if macro_parts else "macro-enabled content type/relationship"
        findings.append(
            Finding(
                category="macro",
                severity="high",
                page=None,
                bbox=None,
                text=f"VBA macro detected ({detail})",
                reason=(
                    "The document contains or declares Word VBA macros, which can execute code. "
                    "Macros are stripped in the Safe Copy."
                ),
            )
        )


def _scan_embeddings(entries: dict[str, bytes], entry_order: list[str], findings: list[Finding]) -> None:
    for name in entry_order:
        if name.lower().startswith("word/embeddings/"):
            size = len(entries[name])
            findings.append(
                Finding(
                    category="embedded_file",
                    severity="high",
                    page=None,
                    bbox=None,
                    text=f"{name} ({size} bytes)",
                    reason=(
                        "Embedded file or OLE object inside the DOCX package. "
                        "Embedded files are removed in the Safe Copy."
                    ),
                )
            )


def _scan_media_images(entries: dict[str, bytes], entry_order: list[str], findings: list[Finding]) -> None:
    for name in entry_order:
        low = name.lower()
        if not low.startswith("word/media/"):
            continue
        raw = entries[name]
        if raw.startswith(PNG_SIGNATURE):
            try:
                img = open_and_validate_image(raw, expected_format="PNG")
            except InvalidFileError:
                continue
            try:
                for f in extract_exif_findings(img):
                    findings.append(
                        f.model_copy(
                            update={"page": None, "bbox": None, "text": f"[{name}] {f.text}"}
                        )
                    )
                for key, raw_val in (img.info or {}).items():
                    key_str = str(key)
                    if key_str.lower() in _IGNORED_PNG_INFO_KEYS or raw_val is None:
                        continue
                    val_str = (
                        raw_val.decode("utf-8", errors="ignore")
                        if isinstance(raw_val, bytes)
                        else str(raw_val)
                    ).strip()
                    if not val_str:
                        continue
                    if "xmp" in key_str.lower():
                        for sw_val in extract_xmp_software_values(val_str):
                            editor = match_editor_name(sw_val)
                            if editor:
                                findings.append(
                                    Finding(
                                        category="editor_metadata",
                                        severity="medium",
                                        page=None,
                                        bbox=None,
                                        text=f"[{name}] XMP software: {_snippet(sw_val)}",
                                        reason=(
                                            f"Embedded image metadata names {editor}. "
                                            "Removed in the Safe Copy."
                                        ),
                                    )
                                )
                        findings.append(
                            Finding(
                                category="metadata",
                                severity="low",
                                page=None,
                                bbox=None,
                                text=f"[{name}] XMP metadata ({len(val_str)} bytes)",
                                reason="Embedded image XMP metadata is removed in the Safe Copy.",
                            )
                        )
                    elif is_software_field_name(key_str) and match_editor_name(val_str):
                        editor = match_editor_name(val_str)
                        findings.append(
                            Finding(
                                category="editor_metadata",
                                severity="medium",
                                page=None,
                                bbox=None,
                                text=f"[{name}] {key_str}: {_snippet(val_str)}",
                                reason=(
                                    f"Embedded image software field names {editor}. "
                                    "Removed in the Safe Copy."
                                ),
                            )
                        )
                    else:
                        findings.append(
                            Finding(
                                category="metadata",
                                severity="low",
                                page=None,
                                bbox=None,
                                text=f"[{name}] {key_str}: {_snippet(val_str)}",
                                reason="Embedded PNG text chunk is removed in the Safe Copy.",
                            )
                        )
            finally:
                img.close()
        elif raw.startswith(JPEG_SIGNATURE):
            try:
                img = open_and_validate_image(raw, expected_format="JPEG")
            except InvalidFileError:
                continue
            try:
                for f in extract_exif_findings(img):
                    findings.append(
                        f.model_copy(
                            update={"page": None, "bbox": None, "text": f"[{name}] {f.text}"}
                        )
                    )
            finally:
                img.close()
        elif low.endswith((".webp", ".tif", ".tiff")):
            prev_max = Image.MAX_IMAGE_PIXELS
            Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
            try:
                with Image.open(io.BytesIO(raw)) as img:
                    if img.size[0] <= MAX_IMAGE_DIMENSION and img.size[1] <= MAX_IMAGE_DIMENSION:
                        img.load()
                        for f in extract_exif_findings(img):
                            findings.append(
                                f.model_copy(
                                    update={"page": None, "bbox": None, "text": f"[{name}] {f.text}"}
                                )
                            )
            except Exception:
                continue
            finally:
                Image.MAX_IMAGE_PIXELS = prev_max


def _scan_metadata(entries: dict[str, bytes], findings: list[Finding]) -> None:
    core_raw = entries.get("docProps/core.xml")
    if core_raw:
        root = _safe_parse_xml(core_raw, "docProps/core.xml")
        core_fields = (
            (f"{{{_NS_DC}}}creator", "Author"),
            (f"{{{_NS_CP}}}lastModifiedBy", "Last modified by"),
            (f"{{{_NS_DC}}}title", "Title"),
            (f"{{{_NS_DC}}}subject", "Subject"),
            (f"{{{_NS_DC}}}description", "Description"),
            (f"{{{_NS_CP}}}keywords", "Keywords"),
            (f"{{{_NS_DCTERMS}}}created", "Created"),
            (f"{{{_NS_DCTERMS}}}modified", "Modified"),
            (f"{{{_NS_CP}}}revision", "Revision"),
        )
        for tag, label in core_fields:
            el = root.find(tag)
            if el is not None and el.text and el.text.strip():
                findings.append(
                    Finding(
                        category="metadata",
                        severity="low",
                        page=None,
                        bbox=None,
                        text=f"{label}: {_snippet(el.text.strip())}",
                        reason=f"Core document property '{label}' is stored inside docProps/core.xml and is cleared in the Safe Copy.",
                    )
                )

    app_raw = entries.get("docProps/app.xml")
    if app_raw:
        root = _safe_parse_xml(app_raw, "docProps/app.xml")
        for tag_local, label in (
            ("Application", "Application"),
            ("Company", "Company"),
            ("Manager", "Manager"),
            ("Template", "Template"),
        ):
            el = root.find(f"{{{_NS_EP}}}{tag_local}")
            if el is None:
                el = root.find(tag_local)
            if el is not None and el.text and el.text.strip():
                findings.append(
                    Finding(
                        category="metadata",
                        severity="low",
                        page=None,
                        bbox=None,
                        text=f"{label}: {_snippet(el.text.strip())}",
                        reason=f"Extended document property '{label}' is stored inside docProps/app.xml and is cleared in the Safe Copy.",
                    )
                )

    custom_raw = entries.get("docProps/custom.xml")
    if custom_raw:
        root = _safe_parse_xml(custom_raw, "docProps/custom.xml")
        for prop in root:
            if _local(prop.tag) != "property":
                continue
            pname = prop.get("name") or "custom"
            pval = "".join(t for t in prop.itertext()).strip()
            findings.append(
                Finding(
                    category="metadata",
                    severity="low",
                    page=None,
                    bbox=None,
                    text=f"Custom property '{pname}'" + (f": {_snippet(pval)}" if pval else ""),
                    reason="Custom document property in docProps/custom.xml is removed in the Safe Copy.",
                )
            )


def _analyze_docx(data: bytes) -> _DocxAnalysis:
    entries, entry_order = _read_docx_archive(data)
    theme_colors = _parse_theme_colors(entries)
    doc_default, styles = _parse_styles(entries, theme_colors)
    doc_root = _safe_parse_xml(entries["word/document.xml"], "word/document.xml")
    doc_bg_rgb, doc_bg_unclear = _parse_document_background(doc_root, theme_colors)

    ts = _DocxThemeAndStyles(
        theme_colors=theme_colors,
        doc_default_props=doc_default,
        styles=styles,
        doc_bg_rgb=doc_bg_rgb,
        doc_bg_unclear=doc_bg_unclear,
    )

    findings: list[Finding] = []
    visible_hijacks: list[str] = []

    external_rels_by_part, rel_findings, macro_in_rels = _load_external_rels(entries)
    findings.extend(rel_findings)

    _scan_macros(entries, macro_in_rels, findings)
    _scan_embeddings(entries, entry_order, findings)

    for part_name in _story_parts(entry_order):
        part_root = doc_root if part_name == "word/document.xml" else _safe_parse_xml(entries[part_name], part_name)
        _scan_story_xml(part_name, part_root, ts, findings, visible_hijacks)

    _scan_comments(entries, findings)
    _scan_media_images(entries, entry_order, findings)
    _scan_metadata(entries, findings)

    dropped_parts = {name for name in entry_order if _is_dropped_part(name)}
    return _DocxAnalysis(
        entries=entries,
        entry_order=entry_order,
        findings=findings,
        visible_hijacks=visible_hijacks,
        external_rels_by_part=external_rels_by_part,
        dropped_parts=dropped_parts,
    )


def _strip_invisible_from_text_nodes(el: ET.Element) -> None:
    for node in el.iter():
        if _local(node.tag) == "t" and node.text:
            cleaned, _ = _strip_invisible_with_map(node.text)
            node.text = cleaned


def _clean_story_xml(
    original_raw: bytes,
    root: ET.Element,
    part_name: str,
    ts: _DocxThemeAndStyles,
    ext_rel_ids: set[str],
    dropped_embed_rel_ids: set[str],
) -> tuple[bytes, int]:
    """Rewrite a story XML part removing flagged content while keeping visible text intact."""
    removed_count = 0

    # 1. Strip risky complex fields and external HYPERLINK field instructions across all paragraphs.
    def strip_complex_fields(container: ET.Element) -> int:
        removed = 0
        for p_el in container.iter(_w("p")):
            # Gather direct runs (including inside w:ins/w:moveTo/w:hyperlink) in document order.
            # Track frames keyed by index so nested fields are handled accurately.
            children = list(p_el)
            # First flatten w:ins / w:moveTo so field tracking matches accepted output.
            i = 0
            while i < len(children):
                ch = children[i]
                if _local(ch.tag) in ("ins", "moveTo"):
                    pos = list(p_el).index(ch)
                    sub = list(ch)
                    p_el.remove(ch)
                    for offset, s in enumerate(sub):
                        p_el.insert(pos + offset, s)
                    children = list(p_el)
                    continue
                i += 1

            # Walk runs inside paragraph, removing runs belonging to risky fields.
            run_owners: list[tuple[ET.Element, ET.Element]] = []
            for ch in list(p_el):
                loc = _local(ch.tag)
                if loc == "r":
                    run_owners.append((p_el, ch))
                elif loc == "hyperlink":
                    for sub in list(ch):
                        if _local(sub.tag) == "r":
                            run_owners.append((ch, sub))

            stack: list[_FieldFrame] = []
            to_delete: list[tuple[ET.Element, ET.Element]] = []
            for owner, r_el in run_owners:
                fld_chars = r_el.findall(_w("fldChar"))
                has_instr = r_el.find(_w("instrText")) is not None

                if fld_chars:
                    for fc in fld_chars:
                        ft = (fc.get(_w("fldCharType")) or "").strip().lower()
                        if ft == "begin":
                            frame = _FieldFrame(runs=[r_el])
                            stack.append(frame)
                        elif ft == "separate" and stack:
                            if r_el not in stack[-1].runs:
                                stack[-1].runs.append(r_el)
                            stack[-1].in_result = True
                        elif ft == "end" and stack:
                            if r_el not in stack[-1].runs:
                                stack[-1].runs.append(r_el)
                            frame = stack.pop()
                            instr = "".join(frame.instr_parts).strip()
                            kw = _extract_field_keyword(instr)
                            if kw in _RISKY_FIELD_KEYWORDS:
                                removed += 1
                                for fr in frame.runs:
                                    for o_el, cand in run_owners:
                                        if cand is fr:
                                            to_delete.append((o_el, cand))
                                            break
                            elif _is_external_hyperlink_instr(instr):
                                removed += 1
                                # Keep result runs (except the trailing end marker run).
                                result_set = set(frame.result_runs[:-1]) if frame.result_runs else set()
                                for fr in frame.runs:
                                    if fr in result_set:
                                        continue
                                    for o_el, cand in run_owners:
                                        if cand is fr:
                                            to_delete.append((o_el, cand))
                                            break
                else:
                    if stack:
                        stack[-1].runs.append(r_el)
                        if stack[-1].in_result:
                            stack[-1].result_runs.append(r_el)
                    if has_instr and stack:
                        for it in r_el.findall(_w("instrText")):
                            if it.text:
                                stack[-1].instr_parts.append(it.text)

            seen_del: set[int] = set()
            for owner, r_el in to_delete:
                if id(r_el) in seen_del:
                    continue
                seen_del.add(id(r_el))
                try:
                    owner.remove(r_el)
                except ValueError:
                    pass
        return removed

    removed_count += strip_complex_fields(root)

    # 2. Recursive structural & run cleaning
    def clean_children(
        parent: ET.Element,
        p_style: _StyleProps,
        cell_shading: Optional[_ShadingInfo],
        table_shading: Optional[_ShadingInfo],
        table_style_props: Optional[_StyleProps],
        in_textbox: bool,
    ) -> None:
        nonlocal removed_count
        idx = 0
        while idx < len(parent):
            child = parent[idx]
            local = _local(child.tag)

            # Drop tracked deletions & property changes completely.
            if local in ("del", "moveFrom") or local in _PROPERTY_CHANGE_TAGS:
                parent.remove(child)
                removed_count += 1
                continue

            # Accept insertions / moveTo (unwrap children into parent).
            if local in ("ins", "moveTo"):
                sub = list(child)
                parent.remove(child)
                for offset, s in enumerate(sub):
                    parent.insert(idx + offset, s)
                removed_count += 1
                continue

            # Remove comment markers.
            if local in ("commentRangeStart", "commentRangeEnd", "commentReference"):
                parent.remove(child)
                removed_count += 1
                continue

            # Remove risky fldSimple; unwrap external HYPERLINK fldSimple keeping text.
            if local == "fldSimple":
                instr = (child.get(_w("instr")) or "").strip()
                kw = _extract_field_keyword(instr)
                if kw in _RISKY_FIELD_KEYWORDS:
                    parent.remove(child)
                    removed_count += 1
                    continue
                if _is_external_hyperlink_instr(instr):
                    sub = list(child)
                    parent.remove(child)
                    for offset, s in enumerate(sub):
                        parent.insert(idx + offset, s)
                    removed_count += 1
                    continue

            # Unwrap external hyperlinks while preserving visible text inside.
            if local == "hyperlink":
                rel_id = child.get(_r("id")) or ""
                if rel_id and rel_id in ext_rel_ids:
                    sub = list(child)
                    parent.remove(child)
                    for offset, s in enumerate(sub):
                        parent.insert(idx + offset, s)
                    removed_count += 1
                    continue

            # Remove embedded OLE objects pointing to dropped word/embeddings/* parts.
            if local == "object":
                refs_dropped = any(
                    node.get(_r("id")) in dropped_embed_rel_ids
                    for node in child.iter()
                    if node.get(_r("id"))
                )
                has_ole = any(_local(node.tag) == "OLEObject" for node in child.iter())
                if refs_dropped or (has_ole and dropped_embed_rel_ids):
                    parent.remove(child)
                    removed_count += 1
                    continue

            # Scrub hijacked alt text & invisible chars on image/shape nodes.
            if local in ("docPr", "cNvPr"):
                for attr_name in ("descr", "title"):
                    val = child.get(attr_name)
                    if not val:
                        continue
                    cleaned_val, _ = _strip_invisible_with_map(val)
                    if _find_hijack_labels(cleaned_val):
                        child.set(attr_name, "")
                        removed_count += 1
                    elif cleaned_val != val:
                        child.set(attr_name, cleaned_val)
                        removed_count += 1
            elif local == "shape":
                val = child.get("alt")
                if val:
                    cleaned_val, _ = _strip_invisible_with_map(val)
                    if _find_hijack_labels(cleaned_val):
                        del child.attrib["alt"]
                        removed_count += 1
                    elif cleaned_val != val:
                        child.set("alt", cleaned_val)
            elif local == "imagedata":
                val = child.get(_o("title"))
                if val:
                    cleaned_val, _ = _strip_invisible_with_map(val)
                    if _find_hijack_labels(cleaned_val):
                        del child.attrib[_o("title")]
                        removed_count += 1

            if local == "tbl":
                tbl_pr = child.find(_w("tblPr"))
                new_tbl_shading = table_shading
                new_tbl_style = table_style_props
                if tbl_pr is not None:
                    parsed = _parse_shading(tbl_pr.find(_w("shd")), ts.theme_colors)
                    if parsed is not None and parsed.has_definition:
                        new_tbl_shading = parsed
                    ts_el = tbl_pr.find(_w("tblStyle"))
                    if ts_el is not None:
                        ts_id = ts_el.get(_w("val"))
                        new_tbl_style = ts.resolve_style_chain(ts_id) if ts_id else None
                clean_children(child, p_style, None, new_tbl_shading, new_tbl_style, in_textbox)
                idx += 1
                continue

            if local == "tc":
                tc_pr = child.find(_w("tcPr"))
                new_cell_shading = cell_shading
                if tc_pr is not None:
                    parsed = _parse_shading(tc_pr.find(_w("shd")), ts.theme_colors)
                    if parsed is not None and parsed.has_definition:
                        new_cell_shading = parsed
                clean_children(child, p_style, new_cell_shading, table_shading, table_style_props, in_textbox)
                idx += 1
                continue

            if local in ("txbxContent", "textbox"):
                clean_children(child, p_style, cell_shading, table_shading, table_style_props, True)
                idx += 1
                continue

            if local == "p":
                new_p_style = _StyleProps()
                ppr = child.find(_w("pPr"))
                if ppr is not None:
                    ps_el = ppr.find(_w("pStyle"))
                    if ps_el is not None:
                        new_p_style = ts.resolve_style_chain(ps_el.get(_w("val")))
                    p_shd = _parse_shading(ppr.find(_w("shd")), ts.theme_colors)
                    if p_shd is not None and p_shd.has_definition:
                        new_p_style.shading = p_shd
                    # Clean revision markers inside pPr (e.g., pPr/rPr/del, pPrChange).
                    clean_children(ppr, new_p_style, cell_shading, table_shading, table_style_props, in_textbox)
                clean_children(child, new_p_style, cell_shading, table_shading, table_style_props, in_textbox)
                idx += 1
                continue

            if local == "r":
                # Strip any commentReference inside the run first.
                for cr in list(child.findall(_w("commentReference"))):
                    child.remove(cr)
                    removed_count += 1

                run_text = _collect_run_text(child, include_del_text=False)
                has_media_or_field = any(
                    _local(sub.tag)
                    in ("drawing", "pict", "object", "fldChar", "instrText", "tab", "br", "cr", "txbxContent", "textbox")
                    for sub in child
                )

                if run_text.strip():
                    vanished, is_tiny, is_low_contrast, _needs_review, _detail = (
                        _evaluate_run_visibility(
                            child,
                            p_style,
                            cell_shading,
                            table_shading,
                            table_style_props,
                            in_textbox,
                            ts,
                        )
                    )
                    # NEVER delete needs_review runs (unclear background).
                    if vanished or is_tiny or is_low_contrast:
                        parent.remove(child)
                        removed_count += 1
                        continue
                    _strip_invisible_from_text_nodes(child)
                elif not has_media_or_field and not child.findall(_w("t")):
                    # Empty run left after commentReference/del removal.
                    parent.remove(child)
                    continue

                clean_children(child, p_style, cell_shading, table_shading, table_style_props, in_textbox)
                idx += 1
                continue

            clean_children(child, p_style, cell_shading, table_shading, table_style_props, in_textbox)
            idx += 1

    clean_children(root, _StyleProps(), None, None, None, False)
    return _serialize_xml_preserving_namespaces(root, original_raw, part_name), removed_count


def _clean_settings_xml(raw: bytes) -> bytes:
    root = _safe_parse_xml(raw, "word/settings.xml")
    for child in list(root):
        if _local(child.tag) in ("attachedTemplate", "trackRevisions"):
            root.remove(child)
    return _serialize_xml_preserving_namespaces(root, raw, "word/settings.xml")


def _clean_media_image(name: str, raw: bytes) -> bytes:
    """Strip EXIF, GPS, XMP, ICC (converted to sRGB), and text chunks from embedded raster images."""
    low = name.lower()
    if raw.startswith(PNG_SIGNATURE):
        try:
            img = open_and_validate_image(raw, expected_format="PNG")
        except InvalidFileError:
            return raw
        try:
            clean_img = prepare_clean_pixels(img, keep_alpha=True)
            buf = io.BytesIO()
            clean_img.save(buf, format="PNG", optimize=True)
            return buf.getvalue()
        finally:
            img.close()

    if raw.startswith(JPEG_SIGNATURE):
        try:
            img = open_and_validate_image(raw, expected_format="JPEG")
        except InvalidFileError:
            return raw
        try:
            clean_img = prepare_clean_pixels(img, keep_alpha=False)
            buf = io.BytesIO()
            clean_img.save(buf, format="JPEG", quality=92, optimize=True)
            return buf.getvalue()
        finally:
            img.close()

    if low.endswith((".webp", ".tif", ".tiff")):
        prev_max = Image.MAX_IMAGE_PIXELS
        Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
        try:
            with Image.open(io.BytesIO(raw)) as img:
                if img.size[0] <= MAX_IMAGE_DIMENSION and img.size[1] <= MAX_IMAGE_DIMENSION:
                    img.load()
                    fmt = "WEBP" if low.endswith(".webp") else "TIFF"
                    clean_img = prepare_clean_pixels(img, keep_alpha=(fmt == "WEBP"))
                    buf = io.BytesIO()
                    clean_img.save(buf, format=fmt)
                    return buf.getvalue()
        except Exception:
            return raw
        finally:
            Image.MAX_IMAGE_PIXELS = prev_max

    return raw


def _blank_core_xml() -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<cp:coreProperties xmlns:cp="{_NS_CP}" xmlns:dc="{_NS_DC}" xmlns:dcterms="{_NS_DCTERMS}"/>'
    ).encode("utf-8")


def _blank_app_xml() -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<Properties xmlns="{_NS_EP}"/>'
    ).encode("utf-8")


def _clean_rels_xml(name: str, raw: bytes, dropped_parts_lower: set[str]) -> tuple[bytes, set[str]]:
    root = _safe_parse_xml(raw, name)
    removed_embed_ids: set[str] = set()
    for rel_el in list(root):
        if _local(rel_el.tag) != "Relationship":
            continue
        rel_id = rel_el.get("Id") or ""
        target = rel_el.get("Target") or ""
        rel_type_short = (rel_el.get("Type") or "").rsplit("/", 1)[-1].lower()
        target_mode = (rel_el.get("TargetMode") or "").strip().lower()

        if target_mode == "external":
            root.remove(rel_el)
            continue

        resolved = _resolve_rel_target(name, target).lower()
        if (
            resolved in dropped_parts_lower
            or _is_dropped_part(resolved)
            or "vbaproject" in rel_type_short
            or "vbadata" in rel_type_short
            or "comments" in rel_type_short
        ):
            if resolved.startswith("word/embeddings/") and rel_id:
                removed_embed_ids.add(rel_id)
            root.remove(rel_el)

    return _serialize_xml_preserving_namespaces(root, raw, name), removed_embed_ids


def _clean_content_types_xml(raw: bytes, dropped_parts_lower: set[str]) -> bytes:
    root = _safe_parse_xml(raw, "[Content_Types].xml")
    for el in list(root):
        local = _local(el.tag)
        if local == "Override":
            part = (el.get("PartName") or "").lstrip("/").lower()
            ctype = (el.get("ContentType") or "").lower()
            if part in dropped_parts_lower or _is_dropped_part(part) or "vbaproject" in ctype or "vbadata" in ctype:
                root.remove(el)
                continue
            if "macroenabled" in ctype and part == "word/document.xml":
                el.set(
                    "ContentType",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
                )
        elif local == "Default":
            ext = (el.get("Extension") or "").lower()
            if ext == "bin" and any(p.startswith("word/embeddings/") or p.endswith("vbaproject.bin") for p in dropped_parts_lower):
                root.remove(el)
    return _serialize_xml_preserving_namespaces(root, raw, "[Content_Types].xml")


def _build_summary(findings: list[Finding]) -> str:
    if not findings:
        return "No known indicators found"
    counts = {"high": 0, "medium": 0, "low": 0}
    for f in findings:
        counts[f.severity] += 1
    parts: list[str] = []
    if counts["high"]:
        parts.append(f"{counts['high']} high")
    if counts["medium"]:
        parts.append(f"{counts['medium']} medium")
    if counts["low"]:
        parts.append(f"{counts['low']} low")
    total = len(findings)
    word = "finding" if total == 1 else "findings"
    return f"{total} {word}: {', '.join(parts)}"


class DocxHandler(BaseFileHandler):
    """Handler for scanning and cleaning OOXML Word documents (.docx)."""

    file_type = "docx"
    extensions = (".docx",)
    media_types = (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )

    def scan(self, data: bytes, filename: str) -> ScanResponse:
        analysis = _analyze_docx(data)
        return ScanResponse(
            filename=filename,
            file_type=self.file_type,
            size_bytes=len(data),
            page_count=0,
            pages=[],
            finding_count=len(analysis.findings),
            summary=_build_summary(analysis.findings),
            disclaimer=DOCX_SCAN_DISCLAIMER,
            findings=analysis.findings,
        )

    def clean(self, data: bytes, filename: str) -> CleanResult:
        analysis = _analyze_docx(data)
        entries = analysis.entries
        entry_order = analysis.entry_order
        dropped_lower = {p.lower() for p in analysis.dropped_parts}

        theme_colors = _parse_theme_colors(entries)
        doc_default, styles = _parse_styles(entries, theme_colors)
        doc_root = _safe_parse_xml(entries["word/document.xml"], "word/document.xml")
        doc_bg_rgb, doc_bg_unclear = _parse_document_background(doc_root, theme_colors)
        ts = _DocxThemeAndStyles(
            theme_colors=theme_colors,
            doc_default_props=doc_default,
            styles=styles,
            doc_bg_rgb=doc_bg_rgb,
            doc_bg_unclear=doc_bg_unclear,
        )

        # Identify and drop orphaned .rels files whose owning part is removed or missing.
        all_entries_lower = {p.lower() for p in entry_order}
        for name in entry_order:
            if not name.lower().endswith(".rels"):
                continue
            owner = _rels_owner_part(name)
            if owner != "":
                owner_low = owner.lower()
                if owner_low in dropped_lower or _is_dropped_part(owner_low) or owner_low not in all_entries_lower:
                    dropped_lower.add(name.lower())

        # Clean remaining .rels first so we know all dropped embedding relationship IDs per story part.
        cleaned_rels: dict[str, bytes] = {}
        embed_ids_by_part: dict[str, set[str]] = {}
        for name in entry_order:
            if not name.lower().endswith(".rels") or name.lower() in dropped_lower:
                continue
            cleaned_bytes, removed_embed_ids = _clean_rels_xml(name, entries[name], dropped_lower)
            cleaned_rels[name] = cleaned_bytes
            owner = _rels_owner_part(name)
            embed_ids_by_part[owner] = removed_embed_ids

        story_set = set(_story_parts(entry_order))
        removed_total = 0
        out_entries: dict[str, bytes] = {}
        remaining_visible_hijacks: list[str] = []

        for name in entry_order:
            low = name.lower()
            if low in dropped_lower or _is_dropped_part(low):
                continue

            if name in cleaned_rels:
                out_entries[name] = cleaned_rels[name]
                continue

            if name == "[Content_Types].xml":
                out_entries[name] = _clean_content_types_xml(entries[name], dropped_lower)
                continue

            if low == "docprops/core.xml":
                out_entries[name] = _blank_core_xml()
                continue

            if low == "docprops/app.xml":
                out_entries[name] = _blank_app_xml()
                continue

            if low == "word/settings.xml":
                out_entries[name] = _clean_settings_xml(entries[name])
                continue

            if low.startswith("word/media/"):
                out_entries[name] = _clean_media_image(name, entries[name])
                continue

            if name in story_set:
                part_root = doc_root if name == "word/document.xml" else _safe_parse_xml(entries[name], name)
                cleaned_xml, removed = _clean_story_xml(
                    entries[name],
                    part_root,
                    name,
                    ts,
                    analysis.external_rels_by_part.get(name, set()),
                    embed_ids_by_part.get(name, set()),
                )
                removed_total += removed
                out_entries[name] = cleaned_xml
                # Check surviving visible text for hijack phrases so we can warn honestly.
                recheck_root = _safe_parse_xml(cleaned_xml, name)
                _scan_story_xml(
                    name,
                    recheck_root,
                    ts,
                    [],
                    remaining_visible_hijacks,
                    check_only_visible_hijacks=True,
                )
                continue

            out_entries[name] = entries[name]

        # Build clean DOCX zip preserving standard ordering.
        out_buf = io.BytesIO()
        with zipfile.ZipFile(out_buf, "w", compression=zipfile.ZIP_DEFLATED) as out_zf:
            for name in entry_order:
                if name in out_entries:
                    out_zf.writestr(name, out_entries[name])

        warnings: list[str] = []
        seen_w: set[str] = set()
        for snippet in remaining_visible_hijacks:
            if snippet in seen_w:
                continue
            seen_w.add(snippet)
            warnings.append(
                f"Visible text matching an AI hijack pattern remains in the Safe Copy: \"{snippet}\""
            )

        stem = Path(filename or "document.docx").stem or "document"
        return CleanResult(
            content=out_buf.getvalue(),
            media_type=self.media_types[0],
            cleaned_filename=f"cleaned_{stem}.docx",
            page_count=0,
            removed_spans=removed_total,
            warnings=warnings,
            note=(
                "Removed flagged hidden/tiny text, accepted insertions, dropped deletions, "
                "stripped comments, macros, external links, embedded files, risky field codes, "
                "embedded image EXIF/GPS, and author metadata."
            ),
        )
