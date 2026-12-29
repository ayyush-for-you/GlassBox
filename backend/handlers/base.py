"""Abstract interface implemented by each file-type handler module."""

from __future__ import annotations

from abc import ABC, abstractmethod

from backend.models import CleanResult, ScanResponse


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
