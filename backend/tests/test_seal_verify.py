"""Pytest suite for Tab 2: Seal & Verify (SQLite proof registry)."""

from __future__ import annotations

import hashlib
import re
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.config import MAX_SEAL_FILE_SIZE_BYTES
from backend.main import app
from backend.make_samples import generate_samples

client = TestClient(app)

_FORBIDDEN_WORDS_RE = re.compile(r"\b(?:authentic|fake|ai-safe|safe)\b", re.IGNORECASE)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    db_file = tmp_path / "test_glassbox.db"
    monkeypatch.setenv("GLASSBOX_DB_PATH", str(db_file))
    return db_file


def _sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def test_create_and_lookup_seal_with_and_without_counts(isolated_db: Path) -> None:
    digest = _sha256_hex(b"hello glassbox seal")
    resp = client.post(
        "/seal",
        json={
            "sha256": digest.upper(),
            "filename": "report.pdf",
            "size_bytes": 19,
            "finding_counts": {"high": 2, "medium": 1, "low": 4, "total": 7},
        },
    )
    assert resp.status_code == 201, resp.text
    cert = resp.json()
    assert cert["schema_version"] == 1
    assert cert["proof_id"].startswith("GBX-")
    assert len(cert["proof_id"]) == 28
    assert cert["sha256"] == digest
    assert cert["filename"] == "report.pdf"
    assert cert["size_bytes"] == 19
    assert cert["finding_counts"] == {"high": 2, "medium": 1, "low": 4, "total": 7}
    assert cert["sealed_at"].endswith("Z")
    assert "—" not in cert["note"]
    assert _FORBIDDEN_WORDS_RE.search(cert["note"]) is None

    # Retrieve from server registry
    get_resp = client.get(f"/seal/{cert['proof_id']}")
    assert get_resp.status_code == 200
    assert get_resp.json() == cert

    # Case-insensitive lookup works cleanly
    lower_resp = client.get(f"/seal/{cert['proof_id'].lower()}")
    assert lower_resp.status_code == 200
    assert lower_resp.json()["proof_id"] == cert["proof_id"]

    # Seal without finding counts (standalone Tab 2 seal)
    resp2 = client.post(
        "/seal",
        json={
            "sha256": digest,
            "filename": "archive.bin",
            "size_bytes": 19,
            "finding_counts": None,
        },
    )
    assert resp2.status_code == 201
    cert2 = resp2.json()
    assert cert2["proof_id"] != cert["proof_id"]
    assert cert2["finding_counts"] is None

    # SQLite schema must contain NO extracted text or content columns.
    conn = sqlite3.connect(str(isolated_db))
    try:
        cols = [row[1] for row in conn.execute("PRAGMA table_info(seals)").fetchall()]
    finally:
        conn.close()
    assert set(cols) == {
        "proof_id",
        "sha256",
        "filename",
        "size_bytes",
        "findings_high",
        "findings_medium",
        "findings_low",
        "findings_total",
        "sealed_at",
    }


def test_lookup_missing_proof_returns_404() -> None:
    resp = client.get("/seal/GBX-000000000000000000000000")
    assert resp.status_code == 404
    assert "not found" in resp.json()["detail"].lower()


def test_seal_rejects_extracted_text_and_invalid_payloads() -> None:
    digest = _sha256_hex(b"payload")

    # Extra fields such as extracted text must be rejected (422).
    bad_extra = client.post(
        "/seal",
        json={
            "sha256": digest,
            "filename": "invoice.pdf",
            "size_bytes": 100,
            "extracted_text": "secret body text",
        },
    )
    assert bad_extra.status_code == 422

    # Extra field inside finding_counts must also be rejected (422).
    bad_count_extra = client.post(
        "/seal",
        json={
            "sha256": digest,
            "filename": "invoice.pdf",
            "size_bytes": 100,
            "finding_counts": {"high": 0, "medium": 0, "low": 0, "total": 0, "text": "nope"},
        },
    )
    assert bad_count_extra.status_code == 422

    # Bad SHA-256 format
    bad_hash = client.post(
        "/seal",
        json={"sha256": "not-a-sha256", "filename": "a.pdf", "size_bytes": 10},
    )
    assert bad_hash.status_code == 422

    # Inconsistent finding_counts total
    bad_total = client.post(
        "/seal",
        json={
            "sha256": digest,
            "filename": "a.pdf",
            "size_bytes": 10,
            "finding_counts": {"high": 1, "medium": 1, "low": 0, "total": 9},
        },
    )
    assert bad_total.status_code == 422

    # Exceeds 50 MB limit
    too_big = client.post(
        "/seal",
        json={
            "sha256": digest,
            "filename": "huge.zip",
            "size_bytes": MAX_SEAL_FILE_SIZE_BYTES + 1,
        },
    )
    assert too_big.status_code == 422


def test_safe_copy_end_to_end_seal_and_tamper_detection(tmp_path: Path) -> None:
    _, poisoned_path = generate_samples(tmp_path / "samples")
    poisoned_bytes = poisoned_path.read_bytes()

    clean_resp = client.post(
        "/clean",
        files={"file": ("poisoned_invoice.pdf", poisoned_bytes, "application/pdf")},
    )
    assert clean_resp.status_code == 200
    safe_copy_bytes = clean_resp.content

    scan_resp = client.post(
        "/scan",
        files={"file": ("cleaned_poisoned_invoice.pdf", safe_copy_bytes, "application/pdf")},
    )
    assert scan_resp.status_code == 200
    findings = scan_resp.json()["findings"]
    counts = {
        "high": sum(1 for f in findings if f["severity"] == "high"),
        "medium": sum(1 for f in findings if f["severity"] == "medium"),
        "low": sum(1 for f in findings if f["severity"] == "low"),
        "total": len(findings),
    }

    safe_hash = _sha256_hex(safe_copy_bytes)
    seal_resp = client.post(
        "/seal",
        json={
            "sha256": safe_hash,
            "filename": "cleaned_poisoned_invoice.pdf",
            "size_bytes": len(safe_copy_bytes),
            "finding_counts": counts,
        },
    )
    assert seal_resp.status_code == 201
    cert = seal_resp.json()

    lookup_resp = client.get(f"/seal/{cert['proof_id']}")
    assert lookup_resp.status_code == 200
    server_record = lookup_resp.json()
    assert server_record["sha256"] == safe_hash
    assert server_record["finding_counts"] == {"high": 0, "medium": 0, "low": 0, "total": 0}

    # Flipping a single byte changes the digest and fails comparison.
    tampered = bytearray(safe_copy_bytes)
    tampered[-1] ^= 0x01
    assert _sha256_hex(bytes(tampered)) != server_record["sha256"]


def test_seal_supports_non_latin_and_emoji_filenames() -> None:
    digest = _sha256_hex(b"unicode name test")
    resp = client.post(
        "/seal",
        json={
            "sha256": digest,
            "filename": "चालान_🔒_invoice.pdf",
            "size_bytes": 17,
            "finding_counts": None,
        },
    )
    assert resp.status_code == 201
    cert = resp.json()
    assert cert["filename"] == "चालान_🔒_invoice.pdf"
    fetched = client.get(f"/seal/{cert['proof_id']}").json()
    assert fetched["filename"] == "चालान_🔒_invoice.pdf"
