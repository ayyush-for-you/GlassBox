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

export type AppTab = "check-clean" | "seal-verify" | "ai-hijack";
export type ThemeMode = "dark" | "light";
