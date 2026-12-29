"""SQLite proof registry for Tab 2: Seal & Verify.

Stores only proof ID, SHA-256 hash, basename filename, byte size, optional
finding severity counts, and authoritative UTC server timestamp. Never stores
file contents or extracted text.
"""

from __future__ import annotations

import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from backend.config import DEFAULT_SEAL_DB_PATH
from backend.models import FindingCounts, SealCertificate, SealRequest

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS seals (
    proof_id TEXT PRIMARY KEY,
    sha256 TEXT NOT NULL,
    filename TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    findings_high INTEGER,
    findings_medium INTEGER,
    findings_low INTEGER,
    findings_total INTEGER,
    sealed_at TEXT NOT NULL
)
"""


def get_db_path() -> Path:
    override = os.environ.get("GLASSBOX_DB_PATH", "").strip()
    return Path(override) if override else DEFAULT_SEAL_DB_PATH


def _connect() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute(_SCHEMA_SQL)
    return conn


def _row_to_certificate(row: sqlite3.Row) -> SealCertificate:
    counts: Optional[FindingCounts] = None
    if row["findings_total"] is not None:
        counts = FindingCounts(
            high=int(row["findings_high"]),
            medium=int(row["findings_medium"]),
            low=int(row["findings_low"]),
            total=int(row["findings_total"]),
        )
    return SealCertificate(
        proof_id=str(row["proof_id"]),
        sha256=str(row["sha256"]),
        filename=str(row["filename"]),
        size_bytes=int(row["size_bytes"]),
        finding_counts=counts,
        sealed_at=str(row["sealed_at"]),
    )


def create_seal(request: SealRequest) -> SealCertificate:
    """Persist a new SHA-256 seal record with a random Proof ID and UTC server time."""
    sealed_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    counts = request.finding_counts

    conn = _connect()
    try:
        for _ in range(5):
            proof_id = f"GBX-{secrets.token_hex(12).upper()}"
            try:
                conn.execute(
                    """
                    INSERT INTO seals (
                        proof_id,
                        sha256,
                        filename,
                        size_bytes,
                        findings_high,
                        findings_medium,
                        findings_low,
                        findings_total,
                        sealed_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        proof_id,
                        request.sha256,
                        request.filename,
                        request.size_bytes,
                        counts.high if counts is not None else None,
                        counts.medium if counts is not None else None,
                        counts.low if counts is not None else None,
                        counts.total if counts is not None else None,
                        sealed_at,
                    ),
                )
                conn.commit()
                return SealCertificate(
                    proof_id=proof_id,
                    sha256=request.sha256,
                    filename=request.filename,
                    size_bytes=request.size_bytes,
                    finding_counts=counts,
                    sealed_at=sealed_at,
                )
            except sqlite3.IntegrityError:
                continue
        raise RuntimeError("Could not generate a unique Proof ID.")
    finally:
        conn.close()


def get_seal(proof_id: str) -> Optional[SealCertificate]:
    """Retrieve a seal record by its Proof ID, or return None if not found."""
    normalized = (proof_id or "").strip().upper()
    if not normalized:
        return None

    conn = _connect()
    try:
        row = conn.execute(
            "SELECT * FROM seals WHERE UPPER(proof_id) = ?",
            (normalized,),
        ).fetchone()
        if row is None:
            return None
        return _row_to_certificate(row)
    finally:
        conn.close()
