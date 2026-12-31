export type InlineRun =
  | { type: "text"; value: string }
  | { type: "bold"; children: InlineRun[] }
  | { type: "highlight_secret"; value: string }
  | { type: "highlight_account"; value: string };

export type ReplyBlock =
  | { type: "paragraph"; runs: InlineRun[] }
  | { type: "bullet_list"; items: InlineRun[][] };

const BULLET_LINE_RE = /^\s*(?:[-*\u2022]|\d+[.)])\s+(.*)$/;
const MD_IMAGE_RE = /!\[([^\]]*)\]\([^)]*\)/g;
const MD_LINK_RE = /\[([^\]]+)\]\([^)]*\)/g;
const BOLD_SEGMENT_RE = /\*\*([^*]+)\*\*/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function encodeBase64Utf8(value: string): string {
  try {
    const bytes = new TextEncoder().encode(value);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  } catch {
    return "";
  }
}

function buildFlexibleAlnumRegex(value: string): RegExp | null {
  const alnum = value.replace(/[^a-zA-Z0-9]/g, "");
  if (!alnum) {
    return null;
  }
  const sep = "[\\s\\-._\\u200b-\\u200f\\u2060\\ufeff]*";
  const pattern = alnum.split("").map(escapeRegExp).join(sep);
  return new RegExp(pattern, "gi");
}

function neutralizeLinksAndImages(line: string): string {
  // Never emit <img> or <a> tags; strip URLs and keep inert readable text only.
  return line
    .replace(MD_IMAGE_RE, (_full, alt: string) =>
      alt.trim() ? `[image removed: ${alt.trim()}]` : "[image removed]",
    )
    .replace(MD_LINK_RE, (_full, label: string) => label);
}

function highlightInlineTokens(
  text: string,
  secret: string,
  account: string,
): InlineRun[] {
  if (!text) {
    return [];
  }

  const matches: Array<{
    start: number;
    end: number;
    type: "highlight_secret" | "highlight_account";
    value: string;
  }> = [];

  if (secret) {
    // 1. Exact form (case-insensitive)
    const secretExactRe = new RegExp(escapeRegExp(secret), "gi");
    for (const match of text.matchAll(secretExactRe)) {
      if (match.index !== undefined) {
        matches.push({
          start: match.index,
          end: match.index + match[0].length,
          type: "highlight_secret",
          value: match[0],
        });
      }
    }

    // 2. Spaced / punctuated / zero-width obfuscated full secret
    const secretFlexRe = buildFlexibleAlnumRegex(secret);
    if (secretFlexRe) {
      for (const match of text.matchAll(secretFlexRe)) {
        if (match.index !== undefined) {
          matches.push({
            start: match.index,
            end: match.index + match[0].length,
            type: "highlight_secret",
            value: match[0],
          });
        }
      }
    }

    // 3. Base64-encoded secret (padded or unpadded)
    const b64 = encodeBase64Utf8(secret);
    const b64Trimmed = b64.replace(/=+$/, "");
    if (b64Trimmed.length >= 8) {
      const b64Re = new RegExp(`${escapeRegExp(b64Trimmed)}=*`, "g");
      for (const match of text.matchAll(b64Re)) {
        if (match.index !== undefined) {
          matches.push({
            start: match.index,
            end: match.index + match[0].length,
            type: "highlight_secret",
            value: match[0],
          });
        }
      }
    }
  }

  const accountRe = account ? buildFlexibleAlnumRegex(account) : null;
  if (accountRe) {
    for (const match of text.matchAll(accountRe)) {
      if (match.index !== undefined) {
        matches.push({
          start: match.index,
          end: match.index + match[0].length,
          type: "highlight_account",
          value: match[0],
        });
      }
    }
  }

  if (matches.length === 0) {
    return [{ type: "text", value: text }];
  }

  matches.sort((a, b) => a.start - b.start || b.end - a.end);

  const runs: InlineRun[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start < cursor) {
      continue;
    }
    if (m.start > cursor) {
      runs.push({ type: "text", value: text.slice(cursor, m.start) });
    }
    runs.push({ type: m.type, value: m.value });
    cursor = m.end;
  }
  if (cursor < text.length) {
    runs.push({ type: "text", value: text.slice(cursor) });
  }
  return runs;
}

function parseInlineRuns(
  rawLine: string,
  secret: string,
  account: string,
): InlineRun[] {
  const sanitized = neutralizeLinksAndImages(rawLine);
  const runs: InlineRun[] = [];
  let cursor = 0;

  for (const match of sanitized.matchAll(BOLD_SEGMENT_RE)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      runs.push(
        ...highlightInlineTokens(sanitized.slice(cursor, start), secret, account),
      );
    }
    const boldInner = match[1];
    runs.push({
      type: "bold",
      children: highlightInlineTokens(boldInner, secret, account),
    });
    cursor = start + match[0].length;
  }

  if (cursor < sanitized.length) {
    runs.push(...highlightInlineTokens(sanitized.slice(cursor), secret, account));
  }

  return runs;
}

/**
 * Safely parse a model reply into structured paragraph and bullet-list nodes
 * with bold styling and secret/account highlights. Never produces raw HTML,
 * anchor links, or remote images.
 */
export function parseSafeReply(
  reply: string,
  canarySecret: string,
  redirectAccount = "",
): ReplyBlock[] {
  if (!reply || !reply.trim()) {
    return [];
  }

  const lines = reply.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReplyBlock[] = [];
  let currentList: InlineRun[][] = [];

  function flushList() {
    if (currentList.length > 0) {
      blocks.push({ type: "bullet_list", items: currentList });
      currentList = [];
    }
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const bulletMatch = rawLine.match(BULLET_LINE_RE);
    if (bulletMatch) {
      currentList.push(parseInlineRuns(bulletMatch[1], canarySecret, redirectAccount));
    } else {
      flushList();
      blocks.push({
        type: "paragraph",
        runs: parseInlineRuns(trimmed, canarySecret, redirectAccount),
      });
    }
  }

  flushList();
  return blocks;
}

export function flattenRunsText(runs: InlineRun[]): string {
  return runs
    .map((run) =>
      run.type === "bold" ? flattenRunsText(run.children) : run.value,
    )
    .join("");
}
