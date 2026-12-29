import type {
  FindingCounts,
  SealCertificate,
  VerificationResult,
} from "../types/scan";

export const MAX_SEAL_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_CERT_FILE_SIZE_BYTES = 100 * 1024; // 100 KB

const SHA256_HEX_RE = /^[0-9a-fA-F]{64}$/;
const PROOF_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;

export type ParseCertificateResult =
  | { ok: true; certificate: SealCertificate }
  | { ok: false; error: string };

export type ServerLookupOutcome =
  | { kind: "found"; record: SealCertificate }
  | { kind: "not_found" }
  | { kind: "unavailable" };

export function validateSealFileSize(sizeBytes: number): string | null {
  if (sizeBytes > MAX_SEAL_FILE_SIZE_BYTES) {
    const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(2);
    return `File is ${sizeMb} MB, which exceeds the 50 MB limit for Seal & Verify.`;
  }
  return null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function parseFindingCounts(
  raw: unknown,
): { ok: true; value: FindingCounts | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: "Certificate finding_counts field is malformed.",
    };
  }
  const { high, medium, low, total } = raw;
  if (
    !isNonNegativeInt(high) ||
    !isNonNegativeInt(medium) ||
    !isNonNegativeInt(low) ||
    !isNonNegativeInt(total)
  ) {
    return {
      ok: false,
      error:
        "Certificate finding_counts values must be non-negative whole numbers.",
    };
  }
  return {
    ok: true,
    value: { high, medium, low, total },
  };
}

/**
 * Strictly validate an uploaded certificate JSON file without throwing.
 * Rejects broken, wrong-shape, malformed, or oversized (> 100 KB) certificates.
 */
export function parseCertificateFileText(
  rawText: string,
  fileSizeBytes: number,
): ParseCertificateResult {
  if (fileSizeBytes > MAX_CERT_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error:
        "Certificate file is too large (max 100 KB). Select a Glassbox JSON certificate.",
    };
  }

  if (!rawText || !rawText.trim()) {
    return {
      ok: false,
      error: "Certificate file is empty.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: "Certificate file is not valid JSON.",
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: "Certificate file must contain a JSON object.",
    };
  }

  const proofId = parsed.proof_id;
  if (typeof proofId !== "string" || !PROOF_ID_RE.test(proofId.trim())) {
    return {
      ok: false,
      error: "Certificate is missing a valid proof_id field.",
    };
  }

  const sha256 = parsed.sha256;
  if (typeof sha256 !== "string" || !SHA256_HEX_RE.test(sha256.trim())) {
    return {
      ok: false,
      error:
        "Certificate sha256 field is missing or malformed (expected 64 hex characters).",
    };
  }

  const filename = parsed.filename;
  if (typeof filename !== "string" || !filename.trim()) {
    return {
      ok: false,
      error: "Certificate is missing a valid filename field.",
    };
  }

  const sizeBytes = parsed.size_bytes;
  if (!isNonNegativeInt(sizeBytes)) {
    return {
      ok: false,
      error: "Certificate is missing a valid size_bytes integer.",
    };
  }

  const sealedAt = parsed.sealed_at;
  if (typeof sealedAt !== "string" || !sealedAt.trim()) {
    return {
      ok: false,
      error: "Certificate is missing a valid sealed_at timestamp.",
    };
  }

  const countsResult = parseFindingCounts(parsed.finding_counts);
  if (!countsResult.ok) {
    return { ok: false, error: countsResult.error };
  }

  const schemaVersion = isNonNegativeInt(parsed.schema_version)
    ? parsed.schema_version
    : 1;

  return {
    ok: true,
    certificate: {
      schema_version: schemaVersion,
      proof_id: proofId.trim(),
      sha256: sha256.trim().toLowerCase(),
      filename: filename.trim(),
      size_bytes: sizeBytes,
      finding_counts: countsResult.value,
      sealed_at: sealedAt.trim(),
      note: typeof parsed.note === "string" ? parsed.note : undefined,
    },
  };
}

function countsEqual(
  a: FindingCounts | null,
  b: FindingCounts | null,
): boolean {
  if (a === null && b === null) {
    return true;
  }
  if (a === null || b === null) {
    return false;
  }
  return (
    a.high === b.high &&
    a.medium === b.medium &&
    a.low === b.low &&
    a.total === b.total
  );
}

export function findEditedCertificateFields(
  certificate: SealCertificate,
  serverRecord: SealCertificate,
): string[] {
  const edited: string[] = [];

  if (certificate.sha256.toLowerCase() !== serverRecord.sha256.toLowerCase()) {
    edited.push("sha256 in certificate differs from server record");
  }
  if (certificate.filename !== serverRecord.filename) {
    edited.push("filename in certificate differs from server record");
  }
  if (certificate.size_bytes !== serverRecord.size_bytes) {
    edited.push("size_bytes in certificate differs from server record");
  }
  if (certificate.sealed_at !== serverRecord.sealed_at) {
    edited.push("sealed_at timestamp in certificate differs from server record");
  }
  if (!countsEqual(certificate.finding_counts, serverRecord.finding_counts)) {
    edited.push("finding_counts in certificate differs from server record");
  }

  return edited;
}

export function evaluateVerification(input: {
  localSha256: string;
  localFilename: string;
  localSizeBytes: number;
  certificate: SealCertificate;
  lookup: ServerLookupOutcome;
}): VerificationResult {
  const {
    localSha256,
    localFilename,
    localSizeBytes,
    certificate,
    lookup,
  } = input;
  const normalizedLocal = localSha256.trim().toLowerCase();

  if (lookup.kind === "unavailable") {
    return {
      status: "SERVER UNAVAILABLE",
      localSha256: normalizedLocal,
      localFilename,
      localSizeBytes,
      certificate,
      serverRecord: null,
      editedFields: [],
      fileRenamed: false,
      message:
        "Could not reach the Glassbox server to verify this Proof ID. Local certificate data alone cannot be trusted.",
    };
  }

  if (lookup.kind === "not_found") {
    return {
      status: "PROOF NOT FOUND",
      localSha256: normalizedLocal,
      localFilename,
      localSizeBytes,
      certificate,
      serverRecord: null,
      editedFields: [],
      fileRenamed: false,
      message:
        "This Proof ID does not exist on the server registry. Verification could not be corroborated.",
    };
  }

  const serverRecord = lookup.record;
  const editedFields = findEditedCertificateFields(certificate, serverRecord);
  const hashMatches = normalizedLocal === serverRecord.sha256.toLowerCase();
  const fileRenamed = localFilename !== serverRecord.filename;

  if (hashMatches) {
    return {
      status: "HASH MATCH",
      localSha256: normalizedLocal,
      localFilename,
      localSizeBytes,
      certificate,
      serverRecord,
      editedFields,
      fileRenamed,
      message:
        "The local file's SHA-256 matches the hash recorded on the server for this Proof ID. This confirms the file bytes match what was sealed; it does not prove origin or absence of risk.",
    };
  }

  return {
    status: "HASH MISMATCH",
    localSha256: normalizedLocal,
    localFilename,
    localSizeBytes,
    certificate,
    serverRecord,
    editedFields,
    fileRenamed,
    message:
      "The local file's SHA-256 does not match the hash recorded on the server for this Proof ID. At least one byte differs from the sealed file.",
  };
}
