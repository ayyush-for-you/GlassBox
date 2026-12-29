"""Pydantic response schemas and internal result types."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal, Optional

from pydantic import BaseModel, Field

Severity = Literal["high", "medium", "low"]

FindingCategory = Literal[
    "hidden_text",
    "tiny_text",
    "off_page_text",
    "zero_width_or_bidi",
    "hijack_phrase",
    "text_under_black_box",
    "metadata",
]


class Finding(BaseModel):
    """Single observable clue discovered during a file scan."""

    category: FindingCategory
    severity: Severity
    page: Optional[int] = Field(
        default=None,
        description="1-indexed page number for page findings, or null for document-level findings.",
    )
    bbox: Optional[list[float]] = Field(
        default=None,
        description="[x0, y0, x1, y1] bounding box in PDF points, or null if not localized.",
    )
    text: str
    reason: str


class PageInfo(BaseModel):
    """Page dimensions in PDF points so the UI can scale highlight overlays."""

    page: int
    width: float
    height: float
    rotation: int = 0


class ScanResponse(BaseModel):
    """Response payload returned by POST /scan."""

    filename: str
    file_type: str
    size_bytes: int
    page_count: int
    pages: list[PageInfo]
    finding_count: int
    summary: str
    disclaimer: str
    findings: list[Finding]


@dataclass
class CleanResult:
    """Output returned by a file handler's clean() operation."""

    content: bytes
    media_type: str
    cleaned_filename: str
    page_count: int
    removed_spans: int
    warnings: list[str] = field(default_factory=list)
    note: str = (
        "Rebuilt as flattened page images with metadata, annotations, and attachments removed. "
        "Visible content on the page is preserved; review any warnings before sharing."
    )


@dataclass
class RenderResult:
    """Rendered PNG image output for a single document page."""

    content: bytes
    media_type: str
    page: int
    width: float
    height: float
    rotation: int
