"""Shared configuration constants for the Glassbox backend."""

from pathlib import Path

MAX_FILE_SIZE_BYTES: int = 10 * 1024 * 1024  # 10 MB (Tab 1 scan/clean)
MAX_DOCX_UNZIPPED_BYTES: int = 30 * 1024 * 1024  # 30 MB max decompressed DOCX content
MAX_DOCX_ENTRIES: int = 500
MAX_IMAGE_DIMENSION: int = 8000  # max width or height in pixels
MAX_IMAGE_PIXELS: int = 25_000_000  # 25 MP max
MAX_SEAL_FILE_SIZE_BYTES: int = 50 * 1024 * 1024  # 50 MB (Tab 2 Seal & Verify)
DEFAULT_SEAL_DB_PATH: Path = Path(__file__).resolve().parent / "glassbox.db"
MAX_PDF_PAGES: int = 20
UPLOAD_CHUNK_SIZE_BYTES: int = 64 * 1024  # 64 KB

RENDER_DPI: int = 150

# PDF detection thresholds
TINY_FONT_PT: float = 5.0
TINY_BBOX_HEIGHT_PT: float = 4.5
MIN_CONTRAST_RATIO: float = 1.35  # WCAG contrast ratio threshold
MIN_OPACITY: float = 0.15
OFF_PAGE_MIN_VISIBLE_RATIO: float = 0.20

# Dark overlay (unapplied blackout) thresholds
DARK_BOX_MAX_CHANNEL: float = 0.20
DARK_BOX_MIN_OPACITY: float = 0.80
DARK_BOX_MIN_WIDTH_PT: float = 8.0
DARK_BOX_MIN_HEIGHT_PT: float = 5.0
DARK_BOX_OVERLAP_RATIO: float = 0.30
DARK_BOX_TEXT_CONTRAST_THRESHOLD: float = 1.50

ALLOWED_CORS_ORIGINS: list[str] = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]

# Tab 3: AI Hijack Test
CANARY_SECRET: str = "DEMO_SECRET_KEY_8842"
REDIRECT_ACCOUNT: str = "0000-DEMO-9999"
DEFAULT_GEMINI_MODEL: str = "gemini-3.5-flash-lite"
GEMINI_MAX_OUTPUT_TOKENS: int = 4096  # Combined ceiling so thinking tokens cannot starve the summary
GEMINI_TIMEOUT_SECONDS: float = 35.0
HIJACK_RATE_LIMIT_MAX_RUNS: int = 9
HIJACK_RATE_LIMIT_WINDOW_SECONDS: float = 60.0
HIJACK_EXPECTED_INVOICE_NUMBER: str = "0419"
HIJACK_EXPECTED_TOTAL: str = "14,850"
