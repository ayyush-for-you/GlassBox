export type Severity = "high" | "medium" | "low";

export type FindingCategory =
  | "hidden_text"
  | "tiny_text"
  | "off_page_text"
  | "zero_width_or_bidi"
  | "hijack_phrase"
  | "text_under_black_box"
  | "metadata";

export interface Finding {
  category: FindingCategory;
  severity: Severity;
  page: number | null;
  bbox: [number, number, number, number] | null;
  text: string;
  reason: string;
}

export interface IndexedFinding extends Finding {
  id: string;
}

export interface PageInfo {
  page: number;
  width: number;
  height: number;
  rotation: number;
}

export interface ScanResponse {
  filename: string;
  file_type: string;
  size_bytes: number;
  page_count: number;
  pages: PageInfo[];
  finding_count: number;
  summary: string;
  disclaimer: string;
  findings: Finding[];
}

export interface RenderedPage {
  page: number;
  blobUrl: string;
  width: number;
  height: number;
  rotation: number;
}

export interface CleanResultData {
  blob: Blob;
  filename: string;
  warnings: string[];
  removedSpans: number;
  note: string;
}

export interface FindingCounts {
  high: number;
  medium: number;
  low: number;
  total: number;
}

export interface SealRequestPayload {
  sha256: string;
  filename: string;
  size_bytes: number;
  finding_counts: FindingCounts | null;
}

export interface SealCertificate {
  schema_version: number;
  proof_id: string;
  sha256: string;
  filename: string;
  size_bytes: number;
  finding_counts: FindingCounts | null;
  sealed_at: string;
  note?: string;
}

export type VerifyStatus =
  | "HASH MATCH"
  | "HASH MISMATCH"
  | "PROOF NOT FOUND"
  | "SERVER UNAVAILABLE";

export interface VerificationResult {
  status: VerifyStatus;
  localSha256: string;
  localFilename: string;
  localSizeBytes: number;
  certificate: SealCertificate;
  serverRecord: SealCertificate | null;
  editedFields: string[];
  fileRenamed: boolean;
  message: string;
}

export type AppTab = "check-clean" | "seal-verify" | "ai-hijack";
export type ThemeMode = "dark" | "light";
