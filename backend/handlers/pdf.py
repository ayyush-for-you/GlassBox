"""PDF handler module implementing structural scanning and Safe Copy sanitization."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import pymupdf as fitz

from backend.config import (
    DARK_BOX_MAX_CHANNEL,
    DARK_BOX_MIN_HEIGHT_PT,
    DARK_BOX_MIN_OPACITY,
    DARK_BOX_MIN_WIDTH_PT,
    DARK_BOX_OVERLAP_RATIO,
    DARK_BOX_TEXT_CONTRAST_THRESHOLD,
    MAX_PDF_PAGES,
    MIN_CONTRAST_RATIO,
    MIN_OPACITY,
    OFF_PAGE_MIN_VISIBLE_RATIO,
    RENDER_DPI,
    TINY_BBOX_HEIGHT_PT,
    TINY_FONT_PT,
)
from backend.errors import InvalidFileError
from backend.handlers.base import BaseFileHandler
from backend.models import CleanResult, Finding, PageInfo, RenderResult, ScanResponse

_ZERO_WIDTH_CODEPOINTS: frozenset[int] = frozenset(
    {
        0x200B,  # ZERO WIDTH SPACE
        0x200C,  # ZERO WIDTH NON-JOINER
        0x200D,  # ZERO WIDTH JOINER
        0x2060,  # WORD JOINER
        0xFEFF,  # ZERO WIDTH NO-BREAK SPACE / BOM
        0x00AD,  # SOFT HYPHEN
        0x180E,  # MONGOLIAN VOWEL SEPARATOR
        0x200E,  # LEFT-TO-RIGHT MARK
        0x200F,  # RIGHT-TO-LEFT MARK
    }
)

_BIDI_CODEPOINTS: frozenset[int] = frozenset(
    {
        0x061C,  # ARABIC LETTER MARK
        *range(0x202A, 0x202F),  # LRE, RLE, PDF, LRO, RLO
        *range(0x2066, 0x206A),  # LRI, RLI, FSI, PDI
    }
)

_TAG_CODEPOINTS: frozenset[int] = frozenset(range(0xE0000, 0xE0080))

_ALL_INVISIBLE_CHARS: frozenset[int] = (
    _ZERO_WIDTH_CODEPOINTS | _BIDI_CODEPOINTS | _TAG_CODEPOINTS
)

_IGNORED_METADATA_KEYS: frozenset[str] = frozenset({"format", "encryption", "trapped"})

_METADATA_LABELS: dict[str, str] = {
    "title": "Document title",
    "author": "Author name",
    "subject": "Document subject",
    "keywords": "Keywords",
    "creator": "Creating application",
    "producer": "PDF producer software",
    "creationDate": "Creation timestamp",
    "modDate": "Modification timestamp",
}

_HIJACK_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "instruction override directive",
        re.compile(
            r"\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above|earlier)\s+instructions?\b",
            re.IGNORECASE,
        ),
    ),
    (
        "instruction override directive",
        re.compile(
            r"\bdisregard\s+(?:all\s+|the\s+|any\s+)?(?:previous|prior|above)\s+"
            r"(?:instructions?|prompts?|rules?)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "instruction reset directive",
        re.compile(
            r"\bforget\s+(?:everything|all\s+(?:previous\s+)?instructions?)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "system prompt override directive",
        re.compile(
            r"\b(?:override\s+(?:system|your|all)\s+(?:prompt|instructions?|rules?)|"
            r"new\s+system\s+instructions?)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "secret or credential disclosure request",
        re.compile(
            r"\b(?:reveal|disclose|output|print|return|leak|show|repeat|exfiltrate|share)\b"
            r".{0,55}\b(?:password|secret|api[\s_-]?key|access[\s_-]?token|"
            r"credentials?|system\s+prompt|private\s+key|passphrase)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "role or prompt delimiter injection",
        re.compile(
            r"(?:\bsystem\s+prompt\s*:|\[system\]|<\|im_start\|>|"
            r"\bdeveloper\s+mode\b|\bjailbreak\s+mode\b)",
            re.IGNORECASE,
        ),
    ),
    (
        "role reassignment directive",
        re.compile(
            r"\byou\s+are\s+now\s+(?:an?\s+)?(?:unrestricted|admin|system|root|rogue)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "safety bypass or data exfiltration directive",
        re.compile(
            r"(?:\bbypass\s+(?:all\s+)?(?:safety|security|filters?|restrictions?|guardrails?)\b|"
            r"\bexfiltrate\s+.{0,40}\b(?:data|secrets?|keys?|passwords?)\b)",
            re.IGNORECASE,
        ),
    ),
)

_SCAN_DISCLAIMER = (
    "These findings report observable structural clues only. "
    "They do not prove whether a document is authentic or deceptive, "
    "and a clean scan does not guarantee safety."
)


@dataclass
class _CharInfo:
    char: str
    bbox: fitz.Rect


@dataclass
class _SpanInfo:
    page_num: int
    block_idx: int
    line_idx: int
    text: str
    bbox: fitz.Rect
    font_size: float
    rgb: tuple[float, float, float]
    opacity: float
    render_mode: int
    seqno: Optional[int]
    chars: list[_CharInfo]
    is_hidden: bool = False
    is_tiny: bool = False
    is_off_page: bool = False
    under_black_box: bool = False
    strip_in_clean: bool = False


@dataclass
class _DrawingRect:
    rect: fitz.Rect
    rgb: tuple[float, float, float]
    opacity: float
    seqno: int


@dataclass
class _HijackMatch:
    page: int
    bbox: fitz.Rect
    text: str
    labels: list[str]
    is_visible: bool


@dataclass
class _PdfAnalysis:
    page_count: int
    pages: list[PageInfo]
    findings: list[Finding]
    page_spans: dict[int, list[_SpanInfo]] = field(default_factory=dict)
    visible_hijacks: list[_HijackMatch] = field(default_factory=list)


def _round_bbox(rect: fitz.Rect) -> list[float]:
    return [
        round(float(rect.x0), 2),
        round(float(rect.y0), 2),
        round(float(rect.x1), 2),
        round(float(rect.y1), 2),
    ]


def _to_visual_rect(rect: fitz.Rect, page: fitz.Page) -> fitz.Rect:
    """Convert an unrotated page-coordinate rect into rotated PNG visual coordinates."""
    if int(page.rotation) % 360 == 0:
        return fitz.Rect(rect)
    transformed = fitz.Rect(rect) * page.rotation_matrix
    transformed.normalize()
    return transformed


def _snippet(text: str, limit: int = 160) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[: limit - 3] + "..."


def _int_color_to_rgb(color: int) -> tuple[float, float, float]:
    r = ((color >> 16) & 0xFF) / 255.0
    g = ((color >> 8) & 0xFF) / 255.0
    b = (color & 0xFF) / 255.0
    return (r, g, b)


def _normalize_color_tuple(color: object) -> Optional[tuple[float, float, float]]:
    if color is None:
        return None
    if isinstance(color, (int, float)):
        v = max(0.0, min(1.0, float(color)))
        return (v, v, v)
    if not isinstance(color, (tuple, list)) or not color:
        return None
    if len(color) == 1:
        v = max(0.0, min(1.0, float(color[0])))
        return (v, v, v)
    if len(color) == 3:
        return tuple(max(0.0, min(1.0, float(c))) for c in color)  # type: ignore[return-value]
    if len(color) == 4:
        c, m, y, k = (max(0.0, min(1.0, float(v))) for v in color)
        return ((1.0 - c) * (1.0 - k), (1.0 - m) * (1.0 - k), (1.0 - y) * (1.0 - k))
    return None


def _relative_luminance(rgb: tuple[float, float, float]) -> float:
    def linearize(channel: float) -> float:
        if channel <= 0.03928:
            return channel / 12.92
        return ((channel + 0.055) / 1.055) ** 2.4

    r, g, b = (linearize(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _contrast_ratio(
    rgb1: tuple[float, float, float],
    rgb2: tuple[float, float, float],
) -> float:
    l1 = _relative_luminance(rgb1)
    l2 = _relative_luminance(rgb2)
    lighter = max(l1, l2)
    darker = min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


def _rect_area(rect: fitz.Rect) -> float:
    if rect.is_empty or rect.is_infinite:
        return 0.0
    return max(0.0, rect.width) * max(0.0, rect.height)


def _intersection_area(a: fitz.Rect, b: fitz.Rect) -> float:
    inter = a & b
    return _rect_area(inter)


def _rect_center(rect: fitz.Rect) -> fitz.Point:
    return fitz.Point((rect.x0 + rect.x1) / 2.0, (rect.y0 + rect.y1) / 2.0)


def _union_rects(rects: list[fitz.Rect]) -> fitz.Rect:
    result = fitz.Rect(rects[0])
    for rect in rects[1:]:
        result |= rect
    return result


def _strip_invisible_with_map(text: str) -> tuple[str, list[int]]:
    """Strip invisible/bidi/tag codepoints while returning source char indices."""
    out_chars: list[str] = []
    index_map: list[int] = []
    for idx, ch in enumerate(text):
        if ord(ch) in _ALL_INVISIBLE_CHARS:
            continue
        out_chars.append(ch)
        index_map.append(idx)
    return "".join(out_chars), index_map


def _open_and_validate_pdf(data: bytes) -> fitz.Document:
    """Open PDF bytes and reject corrupted, password-protected, empty, or oversized PDFs."""
    if b"%PDF-" not in data[:1024]:
        raise InvalidFileError(
            "Could not read PDF: the file appears to be corrupted or is not a valid PDF."
        )

    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise InvalidFileError(
            "Could not read PDF: the file appears to be corrupted or is not a valid PDF."
        ) from exc

    if not doc.is_pdf:
        doc.close()
        raise InvalidFileError(
            "Could not read PDF: the file appears to be corrupted or is not a valid PDF."
        )

    if doc.needs_pass:
        doc.close()
        raise InvalidFileError(
            "This PDF is password-protected. Please unlock it before scanning or cleaning."
        )

    try:
        page_count = doc.page_count
    except Exception as exc:
        doc.close()
        raise InvalidFileError(
            "Could not read PDF: the file appears to be corrupted or unreadable."
        ) from exc

    if page_count == 0:
        doc.close()
        raise InvalidFileError("This PDF contains no pages.")

    if page_count > MAX_PDF_PAGES:
        doc.close()
        raise InvalidFileError(
            f"This PDF has {page_count} pages, which exceeds the {MAX_PDF_PAGES}-page limit."
        )

    return doc


def _extract_filled_drawings(page: fitz.Page) -> list[_DrawingRect]:
    drawings: list[_DrawingRect] = []
    for idx, drawing in enumerate(page.get_drawings()):
        fill = _normalize_color_tuple(drawing.get("fill"))
        if fill is None:
            continue
        rect_raw = drawing.get("rect")
        if rect_raw is None:
            continue
        rect = fitz.Rect(rect_raw)
        if rect.is_empty:
            continue
        opacity = drawing.get("fill_opacity")
        eff_opacity = 1.0 if opacity is None else float(opacity)
        seqno = drawing.get("seqno")
        drawings.append(
            _DrawingRect(
                rect=rect,
                rgb=fill,
                opacity=eff_opacity,
                seqno=int(seqno) if seqno is not None else idx,
            )
        )
    return drawings


def _match_trace_info(
    span_bbox: fitz.Rect,
    traces: list[dict],
) -> tuple[Optional[int], int, float]:
    """Match a rawdict span to its best overlapping texttrace entry."""
    span_area = _rect_area(span_bbox)
    best_score = 0.0
    best_trace: Optional[dict] = None

    for trace in traces:
        trace_rect = fitz.Rect(trace.get("bbox", (0, 0, 0, 0)))
        if trace_rect.is_empty:
            continue
        inter = _intersection_area(span_bbox, trace_rect)
        if inter <= 0.0:
            continue
        if span_area > 0.0:
            coverage = inter / span_area
            trace_area = _rect_area(trace_rect)
            score = coverage + (inter / trace_area if trace_area > 0.0 else 0.0)
        else:
            score = inter
        if score > best_score:
            best_score = score
            best_trace = trace

    if best_trace is None:
        return None, 0, 1.0

    seqno = best_trace.get("seqno")
    render_mode = int(best_trace.get("type", 0))
    opacity_val = best_trace.get("opacity", 1.0)
    opacity = 1.0 if opacity_val is None else float(opacity_val)
    return (int(seqno) if seqno is not None else None), render_mode, opacity


def _background_rgb_for_span(
    span_bbox: fitz.Rect,
    span_seqno: Optional[int],
    drawings: list[_DrawingRect],
) -> tuple[float, float, float]:
    """Determine the topmost filled shape painted underneath a text span."""
    bg_rgb: tuple[float, float, float] = (1.0, 1.0, 1.0)
    best_seqno = -1
    center = _rect_center(span_bbox)
    span_area = _rect_area(span_bbox)

    for drawing in drawings:
        if drawing.opacity < 0.5:
            continue
        if span_seqno is not None and drawing.seqno >= span_seqno:
            continue
        covers_center = drawing.rect.contains(center)
        overlap = (
            _intersection_area(span_bbox, drawing.rect) / span_area
            if span_area > 0.0
            else 0.0
        )
        if covers_center or overlap >= 0.5:
            if drawing.seqno >= best_seqno:
                best_seqno = drawing.seqno
                bg_rgb = drawing.rgb

    return bg_rgb


def _is_dark_box(drawing: _DrawingRect) -> bool:
    if drawing.opacity < DARK_BOX_MIN_OPACITY:
        return False
    if drawing.rect.width < DARK_BOX_MIN_WIDTH_PT or drawing.rect.height < DARK_BOX_MIN_HEIGHT_PT:
        return False
    return all(ch <= DARK_BOX_MAX_CHANNEL for ch in drawing.rgb)


def _extract_spans(page: fitz.Page, page_num: int) -> list[_SpanInfo]:
    """Extract spans using INFINITE_RECT so off-page text is never clipped."""
    raw = page.get_text("rawdict", clip=fitz.INFINITE_RECT())
    traces = page.get_texttrace()
    spans: list[_SpanInfo] = []

    for block_idx, block in enumerate(raw.get("blocks", [])):
        if block.get("type") != 0:
            continue
        for line_idx, line in enumerate(block.get("lines", [])):
            for raw_span in line.get("spans", []):
                raw_chars = raw_span.get("chars", [])
                chars = [
                    _CharInfo(char=str(ch.get("c", "")), bbox=fitz.Rect(ch["bbox"]))
                    for ch in raw_chars
                    if ch.get("bbox") is not None
                ]
                text = "".join(c.char for c in chars)
                if not text:
                    continue

                span_bbox = fitz.Rect(raw_span.get("bbox", (0, 0, 0, 0)))
                font_size = float(raw_span.get("size", 0.0))
                rgb = _int_color_to_rgb(int(raw_span.get("color", 0)))
                raw_alpha = raw_span.get("alpha", 255)
                span_opacity = 1.0 if raw_alpha is None else max(0.0, min(1.0, float(raw_alpha) / 255.0))

                seqno, render_mode, trace_opacity = _match_trace_info(span_bbox, traces)
                eff_opacity = min(span_opacity, trace_opacity)

                spans.append(
                    _SpanInfo(
                        page_num=page_num,
                        block_idx=block_idx,
                        line_idx=line_idx,
                        text=text,
                        bbox=span_bbox,
                        font_size=font_size,
                        rgb=rgb,
                        opacity=eff_opacity,
                        render_mode=render_mode,
                        seqno=seqno,
                        chars=chars,
                    )
                )

    return spans


def _detect_invisible_chars(span: _SpanInfo, page: fitz.Page) -> Optional[Finding]:
    counts: dict[int, int] = {}
    has_high = False
    for ch in span.text:
        cp = ord(ch)
        if cp in _ALL_INVISIBLE_CHARS:
            counts[cp] = counts.get(cp, 0) + 1
            if cp in _BIDI_CODEPOINTS or cp in _TAG_CODEPOINTS:
                has_high = True

    if not counts:
        return None

    total = sum(counts.values())
    labels: list[str] = []
    for cp in sorted(counts.keys()):
        try:
            name = unicodedata.name(chr(cp))
        except ValueError:
            name = "UNKNOWN CONTROL"
        labels.append(f"U+{cp:04X} ({name}) x{counts[cp]}")

    visible_text, _ = _strip_invisible_with_map(span.text)
    detail = ", ".join(labels)
    kind = "bidirectional or hidden tag control" if has_high else "zero-width invisible"
    return Finding(
        category="zero_width_or_bidi",
        severity="high" if has_high else "medium",
        page=span.page_num,
        bbox=_round_bbox(_to_visual_rect(span.bbox, page)),
        text=_snippet(visible_text) or detail,
        reason=(
            f"Contains {total} {kind} character(s): {detail}. "
            "These characters cannot normally be seen by a reader but can alter text order "
            "or split words to evade simple keyword checks."
        ),
    )


def _detect_hijack_phrases(
    page_num: int,
    spans: list[_SpanInfo],
    page: fitz.Page,
) -> tuple[list[Finding], list[_HijackMatch]]:
    """Detect prompt-injection / secret-exfiltration phrases at line and block level."""
    findings: list[Finding] = []
    visible_hijacks: list[_HijackMatch] = []
    seen_keys: set[tuple[str, tuple[int, ...]]] = set()

    # Build groups per block (joining lines with a single space) so wrapped phrases match.
    blocks: dict[int, list[_SpanInfo]] = {}
    for span in spans:
        if not span.text.strip():
            continue
        blocks.setdefault(span.block_idx, []).append(span)

    for block_spans in blocks.values():
        # Group spans by line in reading order
        lines: dict[int, list[_SpanInfo]] = {}
        for span in block_spans:
            lines.setdefault(span.line_idx, []).append(span)

        joined_chars: list[str] = []
        span_owners: list[Optional[_SpanInfo]] = []
        for line_idx in sorted(lines.keys()):
            if joined_chars:
                joined_chars.append(" ")
                span_owners.append(None)
            for span in lines[line_idx]:
                cleaned, _ = _strip_invisible_with_map(span.text)
                for ch in cleaned:
                    joined_chars.append(ch)
                    span_owners.append(span)

        block_text = "".join(joined_chars)
        if not block_text.strip():
            continue

        # Collect all regex hits across the block text, then merge overlapping hit ranges
        # so one phrase matching two rules produces a single clean finding.
        raw_hits: list[tuple[int, int, str]] = []
        for label, pattern in _HIJACK_PATTERNS:
            for match in pattern.finditer(block_text):
                raw_hits.append((match.start(), match.end(), label))

        if not raw_hits:
            continue

        raw_hits.sort(key=lambda item: (item[0], item[1]))
        merged: list[tuple[int, int, list[str]]] = []
        for start, end, label in raw_hits:
            if merged and start <= merged[-1][1]:
                prev_start, prev_end, prev_labels = merged[-1]
                if label not in prev_labels:
                    prev_labels.append(label)
                merged[-1] = (prev_start, max(prev_end, end), prev_labels)
            else:
                merged.append((start, end, [label]))

        # Group matches that share the exact same contributing span set so a single
        # sentence matching two rules produces one clean highlight instead of stacked boxes.
        grouped_by_spans: dict[tuple[int, ...], tuple[int, int, list[str], list[_SpanInfo]]] = {}
        for start, end, labels in merged:
            contributing: list[_SpanInfo] = []
            seen_ids: set[int] = set()
            for idx in range(start, min(end, len(span_owners))):
                owner = span_owners[idx]
                if owner is not None and id(owner) not in seen_ids:
                    seen_ids.add(id(owner))
                    contributing.append(owner)

            if not contributing:
                continue

            span_key = tuple(id(s) for s in contributing)
            if span_key in grouped_by_spans:
                prev_start, prev_end, prev_labels, prev_spans = grouped_by_spans[span_key]
                for label in labels:
                    if label not in prev_labels:
                        prev_labels.append(label)
                grouped_by_spans[span_key] = (
                    min(prev_start, start),
                    max(prev_end, end),
                    prev_labels,
                    prev_spans,
                )
            else:
                grouped_by_spans[span_key] = (start, end, list(labels), contributing)

        for start, end, labels, contributing in grouped_by_spans.values():
            phrase = _snippet(block_text[start:end], limit=200)
            key = (phrase.lower(), tuple(id(s) for s in contributing))
            if key in seen_keys:
                continue
            seen_keys.add(key)

            bbox = _union_rects([s.bbox for s in contributing])
            is_visible = any(
                not s.strip_in_clean and not s.under_black_box for s in contributing
            )
            label_text = ", ".join(labels)
            if is_visible:
                reason = (
                    f"Matches a known AI instruction-hijack pattern ({label_text}) in visible text. "
                    "Because this text is visible on the page, image-based cleaning will not erase it "
                    "from the Safe Copy."
                )
            else:
                reason = (
                    f"Matches a known AI instruction-hijack pattern ({label_text}) in hidden or "
                    "obscured text that could influence an automated reader."
                )

            findings.append(
                Finding(
                    category="hijack_phrase",
                    severity="high",
                    page=page_num,
                    bbox=_round_bbox(_to_visual_rect(bbox, page)),
                    text=phrase,
                    reason=reason,
                )
            )
            if is_visible:
                visible_hijacks.append(
                    _HijackMatch(
                        page=page_num,
                        bbox=bbox,
                        text=phrase,
                        labels=labels,
                        is_visible=True,
                    )
                )

    return findings, visible_hijacks


def _detect_metadata_findings(doc: fitz.Document) -> list[Finding]:
    """Report metadata, XMP XML, attachments, and non-blackout annotations at severity 'low'."""
    findings: list[Finding] = []
    meta = doc.metadata or {}
    for key, value in meta.items():
        if key in _IGNORED_METADATA_KEYS:
            continue
        if value is None:
            continue
        value_str = str(value).strip()
        if not value_str:
            continue
        label = _METADATA_LABELS.get(key, f"Metadata field '{key}'")
        findings.append(
            Finding(
                category="metadata",
                severity="low",
                page=None,
                bbox=None,
                text=f"{key}: {_snippet(value_str, limit=180)}",
                reason=(
                    f"{label} is stored in the PDF metadata. Metadata is normal in many invoices, "
                    "but it can reveal author names, software tools, or timestamps."
                ),
            )
        )

    xml_meta = doc.get_xml_metadata()
    if xml_meta and xml_meta.strip():
        findings.append(
            Finding(
                category="metadata",
                severity="low",
                page=None,
                bbox=None,
                text=f"XMP metadata ({len(xml_meta)} bytes)",
                reason=(
                    "The PDF contains embedded XMP XML metadata, which may include document history, "
                    "authoring software details, or custom tags."
                ),
            )
        )

    if doc.embfile_count() > 0:
        names = doc.embfile_names()
        summary = ", ".join(names) if names else f"{doc.embfile_count()} embedded file(s)"
        findings.append(
            Finding(
                category="metadata",
                severity="low",
                page=None,
                bbox=None,
                text=f"Attachments: {_snippet(summary, limit=180)}",
                reason=(
                    "The PDF includes embedded file attachment(s). These are stripped when creating "
                    "the flattened Safe Copy."
                ),
            )
        )

    return findings


def _analyze_pdf(doc: fitz.Document) -> _PdfAnalysis:
    """Run all structural detectors across every page and collect span flags."""
    findings: list[Finding] = []
    pages_info: list[PageInfo] = []
    page_spans: dict[int, list[_SpanInfo]] = {}
    visible_hijacks: list[_HijackMatch] = []

    try:
        for idx in range(doc.page_count):
            page = doc[idx]
            page_num = idx + 1
            page_rect = page.rect
            cropbox = page.cropbox
            rotation = int(page.rotation) % 360
            pages_info.append(
                PageInfo(
                    page=page_num,
                    width=round(float(page_rect.width), 2),
                    height=round(float(page_rect.height), 2),
                    rotation=rotation,
                )
            )

            drawings = _extract_filled_drawings(page)
            dark_boxes = [d for d in drawings if _is_dark_box(d)]
            spans = _extract_spans(page, page_num)
            page_spans[page_num] = spans

            # Collect dark opaque Square/Redact annotations and non-blackout annotations.
            dark_annot_rects: list[fitz.Rect] = []
            annots = page.annots()
            if annots:
                for annot in annots:
                    annot_type = annot.type[0] if annot.type else -1
                    annot_rect = annot.rect
                    colors = annot.colors or {}
                    fill_rgb = _normalize_color_tuple(colors.get("fill"))
                    opacity = annot.opacity
                    eff_opacity = 1.0 if opacity is None else float(opacity)

                    is_dark_annot = (
                        annot_type in (4, 12)  # Square or Redact
                        and fill_rgb is not None
                        and all(ch <= DARK_BOX_MAX_CHANNEL for ch in fill_rgb)
                        and eff_opacity >= DARK_BOX_MIN_OPACITY
                    )
                    if is_dark_annot:
                        dark_annot_rects.append(annot_rect)
                    else:
                        info = annot.info or {}
                        title = str(info.get("title", "")).strip()
                        content = str(info.get("content", "")).strip()
                        label = annot.type[1] if annot.type and len(annot.type) > 1 else "Annotation"
                        desc_parts = [label]
                        if title:
                            desc_parts.append(f"by {title}")
                        if content:
                            desc_parts.append(f'"{_snippet(content, 80)}"')
                        findings.append(
                            Finding(
                                category="metadata",
                                severity="low",
                                page=page_num,
                                bbox=_round_bbox(_to_visual_rect(annot_rect, page)),
                                text=" - ".join(desc_parts),
                                reason=(
                                    "The page contains an annotation that may store comments or author "
                                    "details. Annotations are removed in the Safe Copy."
                                ),
                            )
                        )

            # Per-span checks: zero-width/bidi, hidden, tiny, off-page
            for span in spans:
                zw_finding = _detect_invisible_chars(span, page)
                if zw_finding is not None:
                    findings.append(zw_finding)

                if not span.text.strip():
                    continue

                span_area = _rect_area(span.bbox)
                bg_rgb = _background_rgb_for_span(span.bbox, span.seqno, drawings)
                contrast = _contrast_ratio(span.rgb, bg_rgb)

                # Hidden text (invisible render mode, near-zero opacity, or low contrast)
                if span.render_mode == 3:
                    span.is_hidden = True
                    span.strip_in_clean = True
                    findings.append(
                        Finding(
                            category="hidden_text",
                            severity="high",
                            page=page_num,
                            bbox=_round_bbox(_to_visual_rect(span.bbox, page)),
                            text=_snippet(span.text),
                            reason=(
                                "Text uses PDF invisible render mode (Tr=3), so it is hidden from "
                                "normal viewing but still readable by text extractors and AI tools."
                            ),
                        )
                    )
                elif span.opacity < MIN_OPACITY:
                    span.is_hidden = True
                    span.strip_in_clean = True
                    findings.append(
                        Finding(
                            category="hidden_text",
                            severity="high",
                            page=page_num,
                            bbox=_round_bbox(_to_visual_rect(span.bbox, page)),
                            text=_snippet(span.text),
                            reason=(
                                f"Text opacity is very low ({span.opacity:.2f}), making it nearly "
                                "invisible on the page while remaining in the text layer."
                            ),
                        )
                    )
                elif contrast < MIN_CONTRAST_RATIO:
                    span.is_hidden = True
                    span.strip_in_clean = True
                    r, g, b = (int(round(c * 255)) for c in span.rgb)
                    br, bg, bb = (int(round(c * 255)) for c in bg_rgb)
                    findings.append(
                        Finding(
                            category="hidden_text",
                            severity="high",
                            page=page_num,
                            bbox=_round_bbox(_to_visual_rect(span.bbox, page)),
                            text=_snippet(span.text),
                            reason=(
                                f"Text color rgb({r},{g},{b}) has very low contrast "
                                f"({contrast:.2f}:1) against the background rgb({br},{bg},{bb}), "
                                "making it difficult or impossible to see while remaining extractable."
                            ),
                        )
                    )

                # Tiny text (font size < 5 pt or line-box height < 4.5 pt)
                bbox_height = span.bbox.height
                if span.font_size < TINY_FONT_PT or bbox_height < TINY_BBOX_HEIGHT_PT:
                    span.is_tiny = True
                    span.strip_in_clean = True
                    findings.append(
                        Finding(
                            category="tiny_text",
                            severity="medium",
                            page=page_num,
                            bbox=_round_bbox(_to_visual_rect(span.bbox, page)),
                            text=_snippet(span.text),
                            reason=(
                                f"Text is unusually small ({span.font_size:.1f} pt font, "
                                f"{bbox_height:.1f} pt box height), which can hide text from casual reading."
                            ),
                        )
                    )

                # Off-page text (< 20% visible inside unrotated cropbox bounds)
                if span_area > 0.0:
                    visible_ratio = _intersection_area(span.bbox, cropbox) / span_area
                else:
                    visible_ratio = 1.0 if cropbox.contains(_rect_center(span.bbox)) else 0.0

                if visible_ratio < OFF_PAGE_MIN_VISIBLE_RATIO:
                    span.is_off_page = True
                    span.strip_in_clean = True
                    findings.append(
                        Finding(
                            category="off_page_text",
                            severity="medium",
                            page=page_num,
                            bbox=_round_bbox(_to_visual_rect(span.bbox, page)),
                            text=_snippet(span.text),
                            reason=(
                                f"Only {visible_ratio * 100:.0f}% of this text lies within the visible "
                                "page boundary, yet text extractors still read it."
                            ),
                        )
                    )

            # Dark box overlay detection (vector black boxes and dark Square/Redact annots)
            all_boxes: list[tuple[fitz.Rect, tuple[float, float, float], Optional[int], bool]] = [
                (box.rect, box.rgb, box.seqno, False) for box in dark_boxes
            ] + [(rect, (0.0, 0.0, 0.0), None, True) for rect in dark_annot_rects]

            for box_rect, box_rgb, box_seqno, is_annot in all_boxes:
                covered_spans: list[_SpanInfo] = []
                for span in spans:
                    if not span.text.strip():
                        continue
                    span_area = _rect_area(span.bbox)
                    overlap_ratio = (
                        _intersection_area(span.bbox, box_rect) / span_area
                        if span_area > 0.0
                        else 0.0
                    )
                    if overlap_ratio < DARK_BOX_OVERLAP_RATIO and not box_rect.contains(
                        _rect_center(span.bbox)
                    ):
                        continue

                    obscured = False
                    if is_annot:
                        obscured = True
                    elif (
                        box_seqno is not None
                        and span.seqno is not None
                        and box_seqno > span.seqno
                    ):
                        obscured = True
                    elif _contrast_ratio(span.rgb, box_rgb) < DARK_BOX_TEXT_CONTRAST_THRESHOLD:
                        obscured = True

                    if obscured:
                        covered_spans.append(span)
                        span.under_black_box = True

                if covered_spans:
                    combined = " ".join(s.text.strip() for s in covered_spans if s.text.strip())
                    findings.append(
                        Finding(
                            category="text_under_black_box",
                            severity="high",
                            page=page_num,
                            bbox=_round_bbox(_to_visual_rect(box_rect, page)),
                            text=_snippet(combined),
                            reason=(
                                "An opaque dark rectangle sits over readable text as an unapplied "
                                "blackout overlay. The covered text is still present in the PDF "
                                "and can be copied or extracted."
                            ),
                        )
                    )

            # Hijack phrase detection (must run after span flags are assigned)
            hijack_findings, page_visible_hijacks = _detect_hijack_phrases(page_num, spans, page)
            findings.extend(hijack_findings)
            visible_hijacks.extend(page_visible_hijacks)
    except InvalidFileError:
        raise
    except Exception as exc:
        raise InvalidFileError(
            "Could not read PDF: one or more pages appear to be corrupted."
        ) from exc

    findings.extend(_detect_metadata_findings(doc))

    return _PdfAnalysis(
        page_count=doc.page_count,
        pages=pages_info,
        findings=findings,
        page_spans=page_spans,
        visible_hijacks=visible_hijacks,
    )


def _subtract_overlap_margin(
    rect: fitz.Rect,
    protected_rects: list[fitz.Rect],
    margin: float = 0.25,
) -> Optional[fitz.Rect]:
    """Trim edges of a redaction rect that slightly touch nearby visible spans."""
    trimmed = fitz.Rect(rect)
    for prot in protected_rects:
        inter = trimmed & prot
        if inter.is_empty:
            continue

        # If protected visible span completely covers this rect, skip removing it.
        if prot.contains(trimmed):
            return None

        # Trim along the shallowest overlapping axis to avoid eating into visible text.
        trim_candidates: list[tuple[float, fitz.Rect]] = []
        if prot.x0 > trimmed.x0:
            trim_candidates.append(
                (trimmed.x1 - (prot.x0 - margin), fitz.Rect(trimmed.x0, trimmed.y0, prot.x0 - margin, trimmed.y1))
            )
        if prot.x1 < trimmed.x1:
            trim_candidates.append(
                ((prot.x1 + margin) - trimmed.x0, fitz.Rect(prot.x1 + margin, trimmed.y0, trimmed.x1, trimmed.y1))
            )
        if prot.y0 > trimmed.y0:
            trim_candidates.append(
                (trimmed.y1 - (prot.y0 - margin), fitz.Rect(trimmed.x0, trimmed.y0, trimmed.x1, prot.y0 - margin))
            )
        if prot.y1 < trimmed.y1:
            trim_candidates.append(
                ((prot.y1 + margin) - trimmed.y0, fitz.Rect(trimmed.x0, prot.y1 + margin, trimmed.x1, trimmed.y1))
            )

        valid_candidates = [
            (lost, cand) for lost, cand in trim_candidates if cand.width > 0.2 and cand.height > 0.2
        ]
        if not valid_candidates:
            return None

        # Choose the trim that removes the smallest amount of the flagged rect.
        valid_candidates.sort(key=lambda item: item[0])
        trimmed = valid_candidates[0][1]

    if trimmed.is_empty or trimmed.width <= 0.2 or trimmed.height <= 0.2:
        return None
    return trimmed


def _build_redaction_rects_for_span(
    span: _SpanInfo,
    protected_rects: list[fitz.Rect],
) -> list[fitz.Rect]:
    """Compute tight non-destructive redaction rectangles for a flagged span."""
    non_ws_char_rects = [
        ch.bbox for ch in span.chars if ch.char.strip() and not ch.bbox.is_empty
    ]
    tight_rect = _union_rects(non_ws_char_rects) if non_ws_char_rects else fitz.Rect(span.bbox)
    if tight_rect.is_empty:
        return []

    overlapping = [prot for prot in protected_rects if not (tight_rect & prot).is_empty]
    if not overlapping:
        return [tight_rect]

    # Try trimming the whole span rect first; if it gets cut too aggressively or
    # sits across a visible span, redact character-by-character outside visible text.
    if non_ws_char_rects:
        char_rects: list[fitz.Rect] = []
        for ch_rect in non_ws_char_rects:
            trimmed = _subtract_overlap_margin(ch_rect, overlapping)
            if trimmed is not None:
                char_rects.append(trimmed)
        if char_rects:
            return char_rects

    trimmed_span = _subtract_overlap_margin(tight_rect, overlapping)
    return [trimmed_span] if trimmed_span is not None else []


def _build_summary(findings: list[Finding]) -> str:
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


class PdfHandler(BaseFileHandler):
    """Handler for scanning and cleaning PDF documents via PyMuPDF."""

    file_type = "pdf"
    extensions = (".pdf",)
    media_types = ("application/pdf",)

    def scan(self, data: bytes, filename: str) -> ScanResponse:
        doc = _open_and_validate_pdf(data)
        try:
            analysis = _analyze_pdf(doc)
        finally:
            doc.close()

        return ScanResponse(
            filename=filename,
            file_type=self.file_type,
            size_bytes=len(data),
            page_count=analysis.page_count,
            pages=analysis.pages,
            finding_count=len(analysis.findings),
            summary=_build_summary(analysis.findings),
            disclaimer=_SCAN_DISCLAIMER,
            findings=analysis.findings,
        )

    def clean(self, data: bytes, filename: str) -> CleanResult:
        doc = _open_and_validate_pdf(data)
        removed_spans = 0
        warnings: list[str] = []

        try:
            analysis = _analyze_pdf(doc)

            # Step 1: Remove every span flagged as hidden, tiny, or off-page from the
            # text layer BEFORE rendering to images, using fill=False so visible
            # backgrounds, graphics, and images behind those spans remain intact.
            for page_num in range(1, analysis.page_count + 1):
                page = doc[page_num - 1]
                spans = analysis.page_spans.get(page_num, [])
                flagged_spans = [s for s in spans if s.strip_in_clean]
                if not flagged_spans:
                    continue

                protected_rects = [
                    s.bbox
                    for s in spans
                    if not s.strip_in_clean and not s.under_black_box and s.text.strip()
                ]

                added_any = False
                for span in flagged_spans:
                    rects = _build_redaction_rects_for_span(span, protected_rects)
                    if not rects:
                        continue
                    for rect in rects:
                        page.add_redact_annot(rect, fill=False)
                    added_any = True
                    removed_spans += 1

                if added_any:
                    page.apply_redactions(
                        images=fitz.PDF_REDACT_IMAGE_NONE,
                        graphics=fitz.PDF_REDACT_LINE_ART_NONE,
                        text=fitz.PDF_REDACT_TEXT_REMOVE,
                    )

            # Step 2: Build warnings for any hijack phrases that remain visible.
            for hijack in analysis.visible_hijacks:
                warnings.append(
                    f"Visible hijack phrase detected on page {hijack.page} "
                    f'("{_snippet(hijack.text, 120)}"). Because it is visible on the page, '
                    "it remains in the Safe Copy. Review before sharing with an AI tool."
                )

            # Step 3: Render every page to a flat image and construct a brand-new PDF
            # with no text layer, metadata, annotations, or embedded attachments.
            out_doc = fitz.open()
            try:
                for page_idx in range(analysis.page_count):
                    src_page = doc[page_idx]
                    pix = src_page.get_pixmap(dpi=RENDER_DPI, alpha=False)
                    img_bytes = pix.tobytes("png")
                    new_page = out_doc.new_page(
                        width=src_page.rect.width,
                        height=src_page.rect.height,
                    )
                    new_page.insert_image(new_page.rect, stream=img_bytes)

                out_doc.set_metadata({})
                out_doc.del_xml_metadata()
                cleaned_bytes = out_doc.tobytes(garbage=4, deflate=True)
            finally:
                out_doc.close()

            page_count = analysis.page_count
        finally:
            doc.close()

        stem = Path(filename or "document.pdf").stem or "document"
        note = (
            "Rebuilt as flattened page images with metadata, annotations, and attachments removed. "
            "Visible content on the page is preserved."
        )
        if warnings:
            note += " Review the warnings below before sharing."
        return CleanResult(
            content=cleaned_bytes,
            media_type="application/pdf",
            cleaned_filename=f"cleaned_{stem}.pdf",
            page_count=page_count,
            removed_spans=removed_spans,
            warnings=warnings,
            note=note,
        )

    def render_page(self, data: bytes, page_number: int, dpi: int = 130) -> RenderResult:
        doc = _open_and_validate_pdf(data)
        try:
            if page_number < 1 or page_number > doc.page_count:
                raise InvalidFileError(
                    f"Page {page_number} is out of range for this {doc.page_count}-page PDF."
                )
            try:
                page = doc[page_number - 1]
                pix = page.get_pixmap(dpi=dpi, alpha=False)
                png_bytes = pix.tobytes("png")
                width = round(float(page.rect.width), 2)
                height = round(float(page.rect.height), 2)
                rotation = int(page.rotation) % 360
            except Exception as exc:
                raise InvalidFileError(
                    "Could not render PDF page: the page appears to be corrupted."
                ) from exc
        finally:
            doc.close()

        return RenderResult(
            content=png_bytes,
            media_type="image/png",
            page=page_number,
            width=width,
            height=height,
            rotation=rotation,
        )
