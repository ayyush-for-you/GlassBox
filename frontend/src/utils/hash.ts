import type {
  Finding,
  FindingCounts,
  SealCertificate,
} from "../types/scan";

export {
  MAX_CERT_FILE_SIZE_BYTES,
  MAX_SEAL_FILE_SIZE_BYTES,
  validateSealFileSize,
} from "./verifyProof";

export async function hashFileSha256(file: Blob): Promise<string> {
  if (
    typeof window === "undefined" ||
    !window.crypto ||
    !window.crypto.subtle ||
    typeof window.crypto.subtle.digest !== "function"
  ) {
    throw new Error(
      "Web Crypto SHA-256 is unavailable in this browser context. Open Glassbox over HTTPS or localhost.",
    );
  }

  const buffer = await file.arrayBuffer();
  const digest = await window.crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export function countFindingsBySeverity(findings: Finding[]): FindingCounts {
  let high = 0;
  let medium = 0;
  let low = 0;
  for (const finding of findings) {
    if (finding.severity === "high") {
      high += 1;
    } else if (finding.severity === "medium") {
      medium += 1;
    } else {
      low += 1;
    }
  }
  return {
    high,
    medium,
    low,
    total: high + medium + low,
  };
}

export function certificateDownloadName(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, "");
  const base = withoutExt.trim() || "document";
  return `${base}.glassbox-proof.json`;
}

export function downloadCertificateJson(cert: SealCertificate): void {
  const json = JSON.stringify(cert, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = certificateDownloadName(cert.filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatUtcTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
}
