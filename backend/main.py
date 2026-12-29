"""FastAPI entry point for the Glassbox backend (Tab 1: Check & Clean)."""

from __future__ import annotations

import json
import re
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from backend.config import (
    ALLOWED_CORS_ORIGINS,
    MAX_FILE_SIZE_BYTES,
    UPLOAD_CHUNK_SIZE_BYTES,
)
from backend.errors import (
    FileTooLargeError,
    InvalidFileError,
    UnsupportedFileTypeError,
)
from backend.models import ScanResponse
from backend.registry import get_handler

app = FastAPI(
    title="Glassbox API",
    description="Inspects untrusted files for observable hidden-content indicators and builds flattened Safe Copies.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=[
        "Content-Disposition",
        "X-Glassbox-Warnings",
        "X-Glassbox-Warning-Count",
        "X-Glassbox-Removed-Spans",
        "X-Glassbox-Note",
    ],
)


async def read_upload_limited(upload: UploadFile, max_bytes: int) -> bytes:
    """Stream an upload in chunks and abort as soon as it exceeds max_bytes."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(UPLOAD_CHUNK_SIZE_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            limit_mb = max_bytes // (1024 * 1024)
            raise FileTooLargeError(
                f"File exceeds the maximum allowed size of {limit_mb} MB."
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _safe_header_filename(name: str) -> str:
    """Strip path separators and unsafe characters for Content-Disposition."""
    base = Path(name or "cleaned.pdf").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return cleaned or "cleaned.pdf"


@app.get("/health")
def health() -> dict[str, str]:
    """Basic readiness check."""
    return {"status": "ok"}


@app.post("/scan", response_model=ScanResponse)
async def scan_file(file: UploadFile = File(...)) -> ScanResponse:
    """Scan an uploaded file and return structured clues for UI highlighting."""
    filename = Path(file.filename or "upload").name
    try:
        data = await read_upload_limited(file, MAX_FILE_SIZE_BYTES)
        if not data:
            raise InvalidFileError("The uploaded file is empty.")
        handler = get_handler(filename, file.content_type, data)
        return handler.scan(data, filename)
    except FileTooLargeError as exc:
        raise HTTPException(status_code=413, detail=exc.message) from exc
    except UnsupportedFileTypeError as exc:
        raise HTTPException(status_code=415, detail=exc.message) from exc
    except InvalidFileError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    finally:
        await file.close()


@app.post("/clean")
async def clean_file(file: UploadFile = File(...)) -> Response:
    """Remove hidden/tiny/off-page spans, flatten pages to images, and strip metadata."""
    filename = Path(file.filename or "upload").name
    try:
        data = await read_upload_limited(file, MAX_FILE_SIZE_BYTES)
        if not data:
            raise InvalidFileError("The uploaded file is empty.")
        handler = get_handler(filename, file.content_type, data)
        result = handler.clean(data, filename)
    except FileTooLargeError as exc:
        raise HTTPException(status_code=413, detail=exc.message) from exc
    except UnsupportedFileTypeError as exc:
        raise HTTPException(status_code=415, detail=exc.message) from exc
    except InvalidFileError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    finally:
        await file.close()

    download_name = _safe_header_filename(result.cleaned_filename)
    headers = {
        "Content-Disposition": f'attachment; filename="{download_name}"',
        "X-Glassbox-Warnings": json.dumps(result.warnings, ensure_ascii=True),
        "X-Glassbox-Warning-Count": str(len(result.warnings)),
        "X-Glassbox-Removed-Spans": str(result.removed_spans),
        "X-Glassbox-Note": result.note,
    }
    return Response(
        content=result.content,
        media_type=result.media_type,
        headers=headers,
    )
