"""Pydantic response schemas and internal result types."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from backend.config import MAX_SEAL_FILE_SIZE_BYTES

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
        "Visible content on the page is preserved."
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


_SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")


class FindingCounts(BaseModel):
    """Aggregate severity counts recorded at seal time (never contains extracted text)."""

    model_config = ConfigDict(extra="forbid")

    high: int = Field(..., ge=0)
    medium: int = Field(..., ge=0)
    low: int = Field(..., ge=0)
    total: int = Field(..., ge=0)

    @model_validator(mode="after")
    def validate_total(self) -> "FindingCounts":
        expected = self.high + self.medium + self.low
        if self.total != expected:
            raise ValueError(
                f"total ({self.total}) must equal high + medium + low ({expected})."
            )
        return self


class SealRequest(BaseModel):
    """JSON payload accepted by POST /seal. Extra fields such as extracted text are rejected."""

    model_config = ConfigDict(extra="forbid")

    sha256: str
    filename: str
    size_bytes: int = Field(..., ge=0, le=MAX_SEAL_FILE_SIZE_BYTES)
    finding_counts: Optional[FindingCounts] = None

    @field_validator("sha256")
    @classmethod
    def validate_sha256(cls, value: str) -> str:
        cleaned = value.strip()
        if not _SHA256_RE.match(cleaned):
            raise ValueError("sha256 must be a 64-character hexadecimal digest.")
        return cleaned.lower()

    @field_validator("filename")
    @classmethod
    def validate_filename(cls, value: str) -> str:
        cleaned = Path(value.replace("\\", "/")).name.strip()
        if not cleaned:
            raise ValueError("filename must not be empty.")
        if len(cleaned) > 255:
            raise ValueError("filename must be 255 characters or fewer.")
        return cleaned


class SealCertificate(BaseModel):
    """Authoritative seal record returned by POST /seal and GET /seal/{proof_id}."""

    schema_version: int = 1
    proof_id: str
    sha256: str
    filename: str
    size_bytes: int
    finding_counts: Optional[FindingCounts] = None
    sealed_at: str
    note: str = (
        "Records the SHA-256 digest and metadata at seal time. "
        "Matching a hash confirms byte identity only and does not prove a file is genuine or free of risk."
    )
