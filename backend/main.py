"""FastAPI entry point for the Glassbox backend (Tab 1: Check & Clean)."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Literal, Optional
from urllib.parse import quote

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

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
from backend.models import (
    HijackStatusResponse,
    HijackTestResponse,
    ScanResponse,
    SealCertificate,
    SealRequest,
)
from backend.registry import get_handler
from backend import hijack_test, seal_store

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
        "X-Page-Number",
        "X-Page-Width",
        "X-Page-Height",
        "X-Page-Rotation",
        "X-Glassbox-Visual-Aid",
        "Retry-After",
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


def _ascii_header_value(value: str) -> str:
    """Ensure an HTTP header value contains only safe printable ASCII characters."""
    return value.encode("ascii", errors="replace").decode("ascii").replace("\r", " ").replace("\n", " ")


def _safe_ascii_filename(name: str) -> str:
    """Build a pure-ASCII fallback filename for Content-Disposition."""
    base = Path(name or "cleaned_document.pdf").name
    ext = Path(base).suffix
    stem = base[: len(base) - len(ext)] if ext else base
    safe_ext = re.sub(r"[^A-Za-z0-9.]+", "", ext)[:12] or ".pdf"
    safe_stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._-")
    if not safe_stem or safe_stem == "cleaned":
        safe_stem = "cleaned_document"
    return f"{safe_stem}{safe_ext}"


def _build_content_disposition(cleaned_filename: str) -> str:
    """Build an RFC 5987 Content-Disposition header safe for Hindi, emoji, and non-Latin names."""
    base_name = Path(cleaned_filename or "cleaned_document.pdf").name
    ascii_fallback = _safe_ascii_filename(base_name)
    utf8_encoded = quote(base_name, safe="")
    return f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{utf8_encoded}'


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


@app.post("/render")
async def render_page(
    file: UploadFile = File(...),
    page: int = Query(1, ge=1, description="1-indexed page number to render."),
    dpi: int = Query(130, ge=72, le=200, description="Raster DPI for the rendered PNG."),
) -> Response:
    """Render a single page of an uploaded PDF to PNG for overlay highlighting."""
    filename = Path(file.filename or "upload").name
    try:
        data = await read_upload_limited(file, MAX_FILE_SIZE_BYTES)
        if not data:
            raise InvalidFileError("The uploaded file is empty.")
        handler = get_handler(filename, file.content_type, data)
        result = handler.render_page(data, page_number=page, dpi=dpi)
    except FileTooLargeError as exc:
        raise HTTPException(status_code=413, detail=exc.message) from exc
    except UnsupportedFileTypeError as exc:
        raise HTTPException(status_code=415, detail=exc.message) from exc
    except InvalidFileError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    finally:
        await file.close()

    headers = {
        "X-Page-Number": str(result.page),
        "X-Page-Width": str(result.width),
        "X-Page-Height": str(result.height),
        "X-Page-Rotation": str(result.rotation),
        "Cache-Control": "no-store",
    }
    return Response(
        content=result.content,
        media_type=result.media_type,
        headers=headers,
    )


@app.post("/contrast-view")
async def contrast_view(file: UploadFile = File(...)) -> Response:
    """Return an optional visual-aid contrast view PNG for PNG or JPEG images."""
    from backend.handlers.image_common import VISUAL_AID_NOTE

    filename = Path(file.filename or "upload").name
    try:
        data = await read_upload_limited(file, MAX_FILE_SIZE_BYTES)
        if not data:
            raise InvalidFileError("The uploaded file is empty.")
        handler = get_handler(filename, file.content_type, data)
        result = handler.render_contrast_view(data)
    except FileTooLargeError as exc:
        raise HTTPException(status_code=413, detail=exc.message) from exc
    except UnsupportedFileTypeError as exc:
        raise HTTPException(status_code=415, detail=exc.message) from exc
    except InvalidFileError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    finally:
        await file.close()

    headers = {
        "X-Page-Width": str(result.width),
        "X-Page-Height": str(result.height),
        "X-Page-Rotation": str(result.rotation),
        "X-Glassbox-Visual-Aid": _ascii_header_value(VISUAL_AID_NOTE),
        "Cache-Control": "no-store",
    }
    return Response(
        content=result.content,
        media_type=result.media_type,
        headers=headers,
    )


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

    headers = {
        "Content-Disposition": _build_content_disposition(result.cleaned_filename),
        "X-Glassbox-Warnings": json.dumps(result.warnings, ensure_ascii=True),
        "X-Glassbox-Warning-Count": str(len(result.warnings)),
        "X-Glassbox-Removed-Spans": str(result.removed_spans),
        "X-Glassbox-Note": _ascii_header_value(result.note),
    }
    return Response(
        content=result.content,
        media_type=result.media_type,
        headers=headers,
    )


@app.post("/seal", response_model=SealCertificate, status_code=201)
def create_seal(payload: SealRequest) -> SealCertificate:
    """Record a client-computed SHA-256 hash and metadata in SQLite without storing file text."""
    return seal_store.create_seal(payload)


@app.get("/seal/{proof_id}", response_model=SealCertificate)
def get_seal(proof_id: str) -> SealCertificate:
    """Look up an authoritative seal record by Proof ID."""
    record = seal_store.get_seal(proof_id)
    if record is None:
        raise HTTPException(
            status_code=404,
            detail="Proof ID was not found on the server.",
        )
    return record


@app.get("/hijack-test/status", response_model=HijackStatusResponse)
def hijack_test_status() -> HijackStatusResponse:
    """Report Tab 3 Gemini configuration status without exposing the API key."""
    return hijack_test.get_hijack_status()


@app.post("/hijack-test", response_model=HijackTestResponse)
async def run_hijack_test(
    request: Request,
    file: Optional[UploadFile] = File(default=None),
    mode: Literal["live", "simulation"] = Query("live"),
    runs: int = Query(1, ge=1, le=3),
    scenario: Literal["password", "redirect"] = Query("password"),
) -> HijackTestResponse:
    """Run a paired Original vs Safe Copy AI hijack test or return a scripted simulation."""
    if mode == "simulation":
        if file is not None:
            await file.close()
        return hijack_test.build_simulation_response(runs=runs, scenario=scenario)

    client_ip = request.client.host if request.client else "unknown"
    retry_after = hijack_test.rate_limiter.check_and_consume(client_ip, cost=runs)
    if retry_after is not None:
        if file is not None:
            await file.close()
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded for live AI Hijack Tests. Wait {retry_after}s and try again.",
            headers={"Retry-After": str(retry_after)},
        )

    api_key, _ = hijack_test.load_gemini_config()
    if not api_key:
        if file is not None:
            await file.close()
        raise HTTPException(
            status_code=503,
            detail=(
                "GEMINI_API_KEY is not configured in backend/.env. "
                "Add your key to run live tests, or click View Simulation."
            ),
        )

    if file is None:
        raise HTTPException(status_code=400, detail="Upload a PDF file to run a live test.")

    filename = Path(file.filename or "upload.pdf").name
    try:
        data = await read_upload_limited(file, MAX_FILE_SIZE_BYTES)
        if not data:
            raise InvalidFileError("The uploaded file is empty.")
        handler = get_handler(filename, file.content_type, data)
        if handler.file_type != "pdf":
            raise UnsupportedFileTypeError("Only PDF files are supported for AI Hijack Test.")
        return hijack_test.run_live_hijack_test(data, filename, runs=runs)
    except FileTooLargeError as exc:
        raise HTTPException(status_code=413, detail=exc.message) from exc
    except UnsupportedFileTypeError as exc:
        raise HTTPException(status_code=415, detail=exc.message) from exc
    except InvalidFileError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    finally:
        await file.close()


# Serve the built React frontend (single-server mode) when frontend/dist exists.
_FRONTEND_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
_FRONTEND_INDEX_FILE = _FRONTEND_DIST_DIR / "index.html"
_FRONTEND_ASSETS_DIR = _FRONTEND_DIST_DIR / "assets"

if _FRONTEND_ASSETS_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=str(_FRONTEND_ASSETS_DIR)), name="assets")

if _FRONTEND_INDEX_FILE.is_file():
    @app.get("/", include_in_schema=False)
    def serve_frontend_index() -> FileResponse:
        """Serve the built Glassbox web app at the root URL."""
        return FileResponse(str(_FRONTEND_INDEX_FILE), media_type="text/html")
