"""JPEG image handler module for Check & Clean."""

from __future__ import annotations

import io
from pathlib import Path

from backend.handlers.base import BaseFileHandler
from backend.handlers.image_common import (
    IMAGE_SCAN_DISCLAIMER,
    build_image_summary,
    build_jpeg_contrast_view,
    extract_exif_findings,
    extract_xmp_software_values,
    get_exif_rotation_degrees,
    match_editor_name,
    open_and_validate_image,
    prepare_clean_pixels,
    render_upright_png,
)
from backend.models import CleanResult, Finding, PageInfo, RenderResult, ScanResponse


def _snippet(value: str, limit: int = 180) -> str:
    cleaned = " ".join(str(value).split())
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[: limit - 3] + "..."


class JpgHandler(BaseFileHandler):
    """Handler for scanning and cleaning JPEG images."""

    file_type = "jpg"
    extensions = (".jpg", ".jpeg")
    media_types = ("image/jpeg",)

    def scan(self, data: bytes, filename: str) -> ScanResponse:
        img = open_and_validate_image(data, expected_format="JPEG")
        try:
            width, height = img.size
            rotation = get_exif_rotation_degrees(img)
            findings: list[Finding] = []

            # 1. EXIF / GPS / Software fields
            findings.extend(extract_exif_findings(img))

            # 2. JPEG comment segment (COM)
            comment = (img.info or {}).get("comment")
            if comment:
                comment_str = (
                    comment.decode("utf-8", errors="ignore")
                    if isinstance(comment, bytes)
                    else str(comment)
                ).strip()
                if comment_str:
                    findings.append(
                        Finding(
                            category="metadata",
                            severity="low",
                            page=1,
                            bbox=None,
                            text=f"Comment: {_snippet(comment_str)}",
                            reason=(
                                "The JPEG contains an embedded comment header. "
                                "Comments are removed in the Safe Copy."
                            ),
                        )
                    )

            # 3. XMP APP1 XML packet
            xmp_bytes = (img.info or {}).get("xmp")
            if xmp_bytes:
                xmp_str = (
                    xmp_bytes.decode("utf-8", errors="ignore")
                    if isinstance(xmp_bytes, bytes)
                    else str(xmp_bytes)
                ).strip()
                if xmp_str:
                    seen_editors: set[str] = set()
                    for sw_val in extract_xmp_software_values(xmp_str):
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
                            text=f"XMP metadata ({len(xmp_str)} bytes)",
                            reason=(
                                "The JPEG contains embedded XMP XML metadata, which can include "
                                "editing history or tool tags and is removed in the Safe Copy."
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
        img = open_and_validate_image(data, expected_format="JPEG")
        try:
            clean_img = prepare_clean_pixels(img, keep_alpha=False)
            buf = io.BytesIO()
            clean_img.save(buf, format="JPEG", quality=92, optimize=True)
            cleaned_bytes = buf.getvalue()
        finally:
            img.close()

        stem = Path(filename or "image.jpg").stem or "image"
        return CleanResult(
            content=cleaned_bytes,
            media_type="image/jpeg",
            cleaned_filename=f"cleaned_{stem}.jpg",
            page_count=1,
            removed_spans=0,
            warnings=[],
            note=(
                "Applied photo rotation, converted colour profile to sRGB, "
                "and saved only RGB pixels with no metadata."
            ),
        )

    def render_page(self, data: bytes, page_number: int, dpi: int = 130) -> RenderResult:
        del dpi
        img = open_and_validate_image(data, expected_format="JPEG")
        try:
            if page_number != 1:
                from backend.errors import InvalidFileError

                raise InvalidFileError(f"Page {page_number} is out of range for a JPEG image.")
            return render_upright_png(img)
        finally:
            img.close()

    def render_contrast_view(self, data: bytes) -> RenderResult:
        img = open_and_validate_image(data, expected_format="JPEG")
        try:
            return build_jpeg_contrast_view(img)
        finally:
            img.close()
