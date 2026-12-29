"""Abstract interface implemented by each file-type handler module."""

from __future__ import annotations

from abc import ABC, abstractmethod

from backend.errors import UnsupportedFileTypeError
from backend.models import CleanResult, RenderResult, ScanResponse


class BaseFileHandler(ABC):
    """Contract for scanning and cleaning a specific file format."""

    file_type: str
    extensions: tuple[str, ...]
    media_types: tuple[str, ...]

    @abstractmethod
    def scan(self, data: bytes, filename: str) -> ScanResponse:
        """Analyze raw file bytes and return structured findings."""

    @abstractmethod
    def clean(self, data: bytes, filename: str) -> CleanResult:
        """Produce a sanitized copy of the file and report any remaining warnings."""

    def render_page(self, data: bytes, page_number: int, dpi: int = 130) -> RenderResult:
        """Render a single page to PNG bytes for visual inspection."""
        raise UnsupportedFileTypeError(
            f"Page rendering is not supported for file type '{self.file_type}'."
        )

    def render_contrast_view(self, data: bytes) -> RenderResult:
        """Render an optional visual-aid contrast view for image inspection."""
        raise UnsupportedFileTypeError(
            f"Contrast view is not supported for file type '{self.file_type}'."
        )
