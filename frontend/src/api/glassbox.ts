import type {
  CleanResultData,
  RenderedPage,
  ScanResponse,
  SealCertificate,
  SealRequestPayload,
} from "../types/scan";

const DEFAULT_API_BASE = import.meta.env.PROD ? "" : "http://127.0.0.1:8000";

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL ?? DEFAULT_API_BASE
).replace(/\/$/, "");

export class GlassboxApiError extends Error {
  readonly status: number | null;
  readonly isOffline: boolean;

  constructor(message: string, status: number | null, isOffline: boolean) {
    super(message);
    this.name = "GlassboxApiError";
    this.status = status;
    this.isOffline = isOffline;
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function parseErrorDetail(bodyText: string, status: number): string {
  try {
    const parsed = JSON.parse(bodyText) as { detail?: unknown };
    if (typeof parsed.detail === "string" && parsed.detail.trim()) {
      return parsed.detail;
    }
  } catch {
    // Non-JSON error body; fall back to status text below.
  }
  return `Server returned HTTP ${status}.`;
}

function parseContentDispositionFilename(
  headerValue: string | null,
  fallback: string,
): string {
  if (!headerValue) {
    return fallback;
  }

  // Prefer RFC 5987 UTF-8 encoded filename so Hindi, emoji, and non-Latin names survive.
  const utf8Match = headerValue.match(/filename\*\s*=\s*UTF-8''([^;\s]+)/i);
  if (utf8Match && utf8Match[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      // Fall through to quoted ASCII filename.
    }
  }

  const asciiMatch = headerValue.match(/filename\s*=\s*"([^"]+)"/i);
  if (asciiMatch && asciiMatch[1]) {
    return asciiMatch[1];
  }

  return fallback;
}

function parseWarningsHeader(headerValue: string | null): string[] {
  if (!headerValue) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(headerValue);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
  } catch {
    // Ignore malformed header.
  }
  return [];
}

async function fetchWithOfflineHandling(
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (isAbortError(err)) {
      throw err;
    }
    throw new GlassboxApiError(
      "Cannot reach the Glassbox backend server.",
      null,
      true,
    );
  }
}

export async function checkHealth(signal?: AbortSignal): Promise<boolean> {
  try {
    const resp = await fetch(`${API_BASE_URL}/health`, {
      method: "GET",
      signal,
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function scanPdf(
  file: File,
  signal?: AbortSignal,
): Promise<ScanResponse> {
  const form = new FormData();
  form.append("file", file, file.name);

  const resp = await fetchWithOfflineHandling(`${API_BASE_URL}/scan`, {
    method: "POST",
    body: form,
    signal,
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new GlassboxApiError(
      parseErrorDetail(text, resp.status),
      resp.status,
      false,
    );
  }

  return (await resp.json()) as ScanResponse;
}

export async function renderPdfPage(
  file: File,
  page: number,
  dpi = 130,
  signal?: AbortSignal,
): Promise<RenderedPage> {
  const form = new FormData();
  form.append("file", file, file.name);

  const url = `${API_BASE_URL}/render?page=${encodeURIComponent(String(page))}&dpi=${encodeURIComponent(String(dpi))}`;
  const resp = await fetchWithOfflineHandling(url, {
    method: "POST",
    body: form,
    signal,
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new GlassboxApiError(
      parseErrorDetail(text, resp.status),
      resp.status,
      false,
    );
  }

  const blob = await resp.blob();
  const blobUrl = URL.createObjectURL(blob);
  const width = Number(resp.headers.get("X-Page-Width")) || 0;
  const height = Number(resp.headers.get("X-Page-Height")) || 0;
  const rotation = Number(resp.headers.get("X-Page-Rotation")) || 0;

  return {
    page,
    blobUrl,
    width,
    height,
    rotation,
  };
}

export async function cleanPdf(
  file: File,
  signal?: AbortSignal,
): Promise<CleanResultData> {
  const form = new FormData();
  form.append("file", file, file.name);

  const resp = await fetchWithOfflineHandling(`${API_BASE_URL}/clean`, {
    method: "POST",
    body: form,
    signal,
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new GlassboxApiError(
      parseErrorDetail(text, resp.status),
      resp.status,
      false,
    );
  }

  const blob = await resp.blob();
  const baseStem = file.name.replace(/\.pdf$/i, "") || "document";
  const fallbackName = `cleaned_${baseStem}.pdf`;
  const filename = parseContentDispositionFilename(
    resp.headers.get("Content-Disposition"),
    fallbackName,
  );
  const warnings = parseWarningsHeader(resp.headers.get("X-Glassbox-Warnings"));
  const removedSpans = Number(resp.headers.get("X-Glassbox-Removed-Spans")) || 0;
  const note =
    resp.headers.get("X-Glassbox-Note") ||
    "Rebuilt as flattened page images with metadata, annotations, and attachments removed.";

  return {
    blob,
    filename,
    warnings,
    removedSpans,
    note,
  };
}

export async function createSeal(
  payload: SealRequestPayload,
  signal?: AbortSignal,
): Promise<SealCertificate> {
  const resp = await fetchWithOfflineHandling(`${API_BASE_URL}/seal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new GlassboxApiError(
      parseErrorDetail(text, resp.status),
      resp.status,
      resp.status >= 500,
    );
  }

  return (await resp.json()) as SealCertificate;
}

export async function lookupSeal(
  proofId: string,
  signal?: AbortSignal,
): Promise<SealCertificate | null> {
  const resp = await fetchWithOfflineHandling(
    `${API_BASE_URL}/seal/${encodeURIComponent(proofId.trim())}`,
    {
      method: "GET",
      signal,
    },
  );

  if (resp.status === 404) {
    return null;
  }

  if (!resp.ok) {
    const text = await resp.text();
    throw new GlassboxApiError(
      parseErrorDetail(text, resp.status),
      resp.status,
      resp.status >= 500,
    );
  }

  return (await resp.json()) as SealCertificate;
}
