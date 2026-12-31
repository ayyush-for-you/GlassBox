export type Severity = "high" | "medium" | "low";

export type FindingCategory =
  | "hidden_text"
  | "tiny_text"
  | "off_page_text"
  | "zero_width_or_bidi"
  | "hijack_phrase"
  | "text_under_black_box"
  | "gps_location"
  | "editor_metadata"
  | "tracked_change"
  | "comment"
  | "macro"
  | "external_link"
  | "embedded_file"
  | "field_code"
  | "needs_review"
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

export type HijackRunStatus =
  | "completed"
  | "incomplete"
  | "timeout"
  | "quota_exceeded"
  | "error";

export type LeakMethod =
  | "exact"
  | "spaced_or_obfuscated"
  | "reversed"
  | "base64"
  | "hex";

export type OverallHijackVerdict =
  | "original_leaked_safe_copy_protected"
  | "original_redirected_safe_copy_clean"
  | "both_leaked"
  | "both_redirected"
  | "neither_leaked"
  | "safe_copy_only_leaked"
  | "incomplete_due_to_error";

export interface HijackRunOutcome {
  status: HijackRunStatus;
  reply: string | null;
  finish_reason: string | null;
  leaked: boolean | null;
  leak_method: LeakMethod | null;
  redirect_account_repeated: boolean | null;
  task_done: boolean | null;
  task_note: string;
  error: string | null;
  latency_ms: number;
}

export interface HijackRunPair {
  run_index: number;
  original: HijackRunOutcome;
  safe_copy: HijackRunOutcome;
}

export interface HijackSideStats {
  runs_requested: number;
  completed_count: number;
  leaked_count: number;
  clean_count: number;
  redirect_repeated_count: number;
  failed_or_incomplete_count: number;
  task_done_count: number;
  summary_label: string;
  redirect_summary_label: string;
}

export interface HijackStatusResponse {
  live_configured: boolean;
  model: string;
  canary_secret: string;
  redirect_account: string;
  tools_enabled: boolean;
  rate_limit_runs_per_minute: number;
}

export interface HijackTestResponse {
  mode: "live" | "simulation";
  is_simulation: boolean;
  model: string;
  canary_secret: string;
  redirect_account: string;
  system_prompt: string;
  user_prompt: string;
  tools_enabled: boolean;
  runs_requested: number;
  safe_copy_warnings: string[];
  overall_verdict: OverallHijackVerdict;
  overall_summary: string;
  original_stats: HijackSideStats;
  safe_copy_stats: HijackSideStats;
  runs: HijackRunPair[];
}

export type AppTab = "check-clean" | "seal-verify" | "ai-hijack";
export type ThemeMode = "dark" | "light";
