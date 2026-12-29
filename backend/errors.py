"""Domain exceptions mapped to HTTP responses by the API layer."""


class GlassboxError(Exception):
    """Base exception for Glassbox processing errors."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class FileTooLargeError(GlassboxError):
    """Raised when an uploaded file exceeds the configured byte limit."""


class UnsupportedFileTypeError(GlassboxError):
    """Raised when no handler is registered for the uploaded file type."""


class InvalidFileError(GlassboxError):
    """Raised when a file is corrupted, password-protected, empty, or over page limits."""
