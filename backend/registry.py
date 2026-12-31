"""Handler registry mapping file extensions, MIME types, and signatures to handlers."""

from __future__ import annotations

from pathlib import Path
from typing import Optional

from backend.errors import UnsupportedFileTypeError
from backend.handlers.base import BaseFileHandler
from backend.handlers.docx import DocxHandler
from backend.handlers.jpg import JpgHandler
from backend.handlers.pdf import PdfHandler
from backend.handlers.png import PngHandler

HANDLERS: tuple[BaseFileHandler, ...] = (
    PdfHandler(),
    PngHandler(),
    JpgHandler(),
    DocxHandler(),
)

_BY_EXTENSION: dict[str, BaseFileHandler] = {
    ext.lower(): handler
    for handler in HANDLERS
    for ext in handler.extensions
}

_BY_MEDIA_TYPE: dict[str, BaseFileHandler] = {
    media_type.lower(): handler
    for handler in HANDLERS
    for media_type in handler.media_types
}


def get_handler(
    filename: str,
    content_type: Optional[str],
    data: bytes,
) -> BaseFileHandler:
    """Resolve the appropriate file handler or raise UnsupportedFileTypeError.

    Files with a registered extension (for example ``.pdf``, ``.png``, ``.jpg``)
    are routed to that handler even if their bytes are corrupted so the handler
    can return a clear corruption error.
    """
    ext = Path(filename or "").suffix.lower()
    if ext in _BY_EXTENSION:
        return _BY_EXTENSION[ext]

    # If the caller supplied an explicit non-generic extension we do not support,
    # reject it immediately instead of sniffing.
    if ext:
        supported = ", ".join(sorted(_BY_EXTENSION.keys()))
        raise UnsupportedFileTypeError(
            f"Unsupported file type '{ext}'. Supported types: {supported}."
        )

    normalized_ct = (content_type or "").split(";", 1)[0].strip().lower()
    if normalized_ct in _BY_MEDIA_TYPE:
        return _BY_MEDIA_TYPE[normalized_ct]

    if data.startswith(b"%PDF-"):
        return _BY_EXTENSION[".pdf"]
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return _BY_EXTENSION[".png"]
    if data.startswith(b"\xff\xd8\xff"):
        return _BY_EXTENSION[".jpg"]
    if data.startswith(b"PK\x03\x04") and b"word/document.xml" in data:
        return _BY_EXTENSION[".docx"]

    supported = ", ".join(sorted(_BY_EXTENSION.keys()))
    raise UnsupportedFileTypeError(
        f"Unsupported file type. Supported types: {supported}."
    )
