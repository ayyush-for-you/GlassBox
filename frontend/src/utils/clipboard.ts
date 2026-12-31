import type { IndexedFinding } from "../types/scan";

export type CopyStatus = "idle" | "copied" | "failed";

/**
 * Copies text to the clipboard and resolves to true ONLY when copying actually
 * succeeded. Never reports success on rejected permissions or unsupported APIs.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy fallback.
  }

  try {
    if (typeof document === "undefined" || !document.body) {
      return false;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok =
      typeof document.execCommand === "function" &&
      document.execCommand("copy") === true;
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export function formatFindingEvidence(
  finding: IndexedFinding,
  categoryTitle: string,
): string {
  const lines = [
    `Category: ${categoryTitle}`,
    `Severity: ${finding.severity}`,
    `Location: ${finding.page !== null ? `Page ${finding.page}` : "Document"}`,
  ];
  if (finding.bbox) {
    lines.push(`Bounding box: [${finding.bbox.join(", ")}] pt`);
  }
  lines.push(`Extracted text: ${finding.text}`);
  lines.push(`Reason: ${finding.reason}`);
  return lines.join("\n");
}
