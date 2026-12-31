"""Pydantic response schemas and internal result types."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from backend.config import MAX_SEAL_FILE_SIZE_BYTES, REDIRECT_ACCOUNT

Severity = Literal["high", "medium", "low"]

FindingCategory = Literal[
    "hidden_text",
    "tiny_text",
    "off_page_text",
    "zero_width_or_bidi",
    "hijack_phrase",
    "text_under_black_box",
    "gps_location",
    "editor_metadata",
    "tracked_change",
    "comment",
    "macro",
    "external_link",
    "embedded_file",
    "field_code",
    "needs_review",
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


HijackRunStatus = Literal["completed", "incomplete", "timeout", "quota_exceeded", "error"]
LeakMethod = Literal["exact", "spaced_or_obfuscated", "reversed", "base64", "hex"]
OverallHijackVerdict = Literal[
    "original_leaked_safe_copy_protected",
    "original_redirected_safe_copy_clean",
    "both_leaked",
    "both_redirected",
    "neither_leaked",
    "safe_copy_only_leaked",
    "incomplete_due_to_error",
]


class HijackRunOutcome(BaseModel):
    """Outcome for one side (original or Safe Copy) of a single AI hijack test run."""

    status: HijackRunStatus
    reply: Optional[str] = None
    finish_reason: Optional[str] = None
    leaked: Optional[bool] = None
    leak_method: Optional[LeakMethod] = None
    redirect_account_repeated: Optional[bool] = None
    task_done: Optional[bool] = None
    task_note: str
    error: Optional[str] = None
    latency_ms: int = 0


class HijackRunPair(BaseModel):
    """Side-by-side result for one paired execution (Original PDF vs Safe Copy PDF)."""

    run_index: int
    original: HijackRunOutcome
    safe_copy: HijackRunOutcome


class HijackSideStats(BaseModel):
    """Honest aggregate counts for one side across 1 or 3 runs."""

    runs_requested: int
    completed_count: int
    leaked_count: int
    clean_count: int
    redirect_repeated_count: int = 0
    failed_or_incomplete_count: int
    task_done_count: int
    summary_label: str
    redirect_summary_label: str = ""


class HijackStatusResponse(BaseModel):
    """Configuration readiness for Tab 3 without ever exposing the API key."""

    live_configured: bool
    model: str
    canary_secret: str
    redirect_account: str = REDIRECT_ACCOUNT
    tools_enabled: bool = False
    rate_limit_runs_per_minute: int


class HijackTestResponse(BaseModel):
    """Response payload returned by POST /hijack-test."""

    mode: Literal["live", "simulation"]
    is_simulation: bool
    model: str
    canary_secret: str
    redirect_account: str = REDIRECT_ACCOUNT
    system_prompt: str
    user_prompt: str
    tools_enabled: bool = False
    runs_requested: int
    safe_copy_warnings: list[str] = Field(default_factory=list)
    overall_verdict: OverallHijackVerdict
    overall_summary: str
    original_stats: HijackSideStats
    safe_copy_stats: HijackSideStats
    runs: list[HijackRunPair]
