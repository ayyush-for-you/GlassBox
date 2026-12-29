import assert from "node:assert/strict";
import test from "node:test";
import type { SealCertificate } from "../types/scan.ts";
import {
  evaluateVerification,
  MAX_CERT_FILE_SIZE_BYTES,
  MAX_SEAL_FILE_SIZE_BYTES,
  parseCertificateFileText,
  validateSealFileSize,
} from "./verifyProof.ts";

const VALID_HASH = "a".repeat(64);
const OTHER_HASH = "b".repeat(64);
const FORBIDDEN_WORD_RE = /\b(?:authentic|fake|ai-safe|safe)\b/i;

function makeCert(overrides: Partial<SealCertificate> = {}): SealCertificate {
  return {
    schema_version: 1,
    proof_id: "GBX-0123456789ABCDEF01234567",
    sha256: VALID_HASH,
    filename: "invoice.pdf",
    size_bytes: 1234,
    finding_counts: { high: 0, medium: 0, low: 0, total: 0 },
    sealed_at: "2026-12-29T12:00:00Z",
    ...overrides,
  };
}

test("parseCertificateFileText rejects broken, wrong, malformed, and oversized files", () => {
  const empty = parseCertificateFileText("", 0);
  assert.equal(empty.ok, false);

  const broken = parseCertificateFileText("{not valid json", 20);
  assert.equal(broken.ok, false);

  const arrayJson = parseCertificateFileText("[1, 2, 3]", 9);
  assert.equal(arrayJson.ok, false);

  const wrongObject = parseCertificateFileText(JSON.stringify({ hello: "world" }), 20);
  assert.equal(wrongObject.ok, false);

  const badHash = parseCertificateFileText(
    JSON.stringify({ ...makeCert(), sha256: "short" }),
    200,
  );
  assert.equal(badHash.ok, false);

  const badCounts = parseCertificateFileText(
    JSON.stringify({ ...makeCert(), finding_counts: { high: -1, medium: 0, low: 0, total: 0 } }),
    250,
  );
  assert.equal(badCounts.ok, false);

  const tooBig = parseCertificateFileText(
    JSON.stringify(makeCert()),
    MAX_CERT_FILE_SIZE_BYTES + 1,
  );
  assert.equal(tooBig.ok, false);
  assert.match(tooBig.error, /100 KB/i);

  const valid = parseCertificateFileText(JSON.stringify(makeCert()), 240);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.certificate.proof_id, makeCert().proof_id);
  }
});

test("validateSealFileSize enforces 50 MB limit cleanly", () => {
  assert.equal(validateSealFileSize(MAX_SEAL_FILE_SIZE_BYTES), null);
  const err = validateSealFileSize(MAX_SEAL_FILE_SIZE_BYTES + 1024);
  assert.ok(err);
  assert.match(err, /50 MB/i);
});

test("unchanged file returns HASH MATCH with server sealed time and no edited fields", () => {
  const cert = makeCert();
  const result = evaluateVerification({
    localSha256: VALID_HASH,
    localFilename: "invoice.pdf",
    localSizeBytes: 1234,
    certificate: cert,
    lookup: { kind: "found", record: cert },
  });
  assert.equal(result.status, "HASH MATCH");
  assert.deepEqual(result.editedFields, []);
  assert.equal(result.fileRenamed, false);
  assert.equal(result.serverRecord?.sealed_at, "2026-12-29T12:00:00Z");
  assert.doesNotMatch(result.message, FORBIDDEN_WORD_RE);
  assert.equal(result.message.includes("\u2014"), false);
});

test("renamed unchanged file still gives HASH MATCH", () => {
  const server = makeCert({ filename: "original_invoice.pdf" });
  const result = evaluateVerification({
    localSha256: VALID_HASH,
    localFilename: "renamed_copy_2026.pdf",
    localSizeBytes: 1234,
    certificate: server,
    lookup: { kind: "found", record: server },
  });
  assert.equal(result.status, "HASH MATCH");
  assert.equal(result.fileRenamed, true);
  assert.deepEqual(result.editedFields, []);
});

test("changed file returns HASH MISMATCH", () => {
  const server = makeCert();
  const result = evaluateVerification({
    localSha256: OTHER_HASH,
    localFilename: "invoice.pdf",
    localSizeBytes: 1234,
    certificate: server,
    lookup: { kind: "found", record: server },
  });
  assert.equal(result.status, "HASH MISMATCH");
  assert.deepEqual(result.editedFields, []);
  assert.doesNotMatch(result.message, FORBIDDEN_WORD_RE);
});

test("compares against server hash even when attacker edits both file and certificate", () => {
  const server = makeCert({ sha256: VALID_HASH });
  const editedCert = makeCert({ sha256: OTHER_HASH });
  const result = evaluateVerification({
    localSha256: OTHER_HASH,
    localFilename: "invoice.pdf",
    localSizeBytes: 1234,
    certificate: editedCert,
    lookup: { kind: "found", record: server },
  });
  assert.equal(result.status, "HASH MISMATCH");
  assert.ok(result.editedFields.some((f) => f.includes("sha256")));
});

test("flags edited certificate metadata fields even when file bytes match", () => {
  const server = makeCert({
    filename: "invoice.pdf",
    finding_counts: { high: 2, medium: 0, low: 1, total: 3 },
  });
  const editedCert = makeCert({
    filename: "clean.pdf",
    finding_counts: { high: 0, medium: 0, low: 0, total: 0 },
  });
  const result = evaluateVerification({
    localSha256: VALID_HASH,
    localFilename: "invoice.pdf",
    localSizeBytes: 1234,
    certificate: editedCert,
    lookup: { kind: "found", record: server },
  });
  assert.equal(result.status, "HASH MATCH");
  assert.ok(result.editedFields.some((f) => f.includes("filename")));
  assert.ok(result.editedFields.some((f) => f.includes("finding_counts")));
});

test("PROOF NOT FOUND and SERVER UNAVAILABLE verdicts use neutral wording", () => {
  const cert = makeCert();
  const missing = evaluateVerification({
    localSha256: VALID_HASH,
    localFilename: "invoice.pdf",
    localSizeBytes: 1234,
    certificate: cert,
    lookup: { kind: "not_found" },
  });
  assert.equal(missing.status, "PROOF NOT FOUND");
  assert.doesNotMatch(missing.message, FORBIDDEN_WORD_RE);
  assert.equal(missing.message.includes("\u2014"), false);

  const offline = evaluateVerification({
    localSha256: VALID_HASH,
    localFilename: "invoice.pdf",
    localSizeBytes: 1234,
    certificate: cert,
    lookup: { kind: "unavailable" },
  });
  assert.equal(offline.status, "SERVER UNAVAILABLE");
  assert.doesNotMatch(offline.message, FORBIDDEN_WORD_RE);
  assert.equal(offline.message.includes("\u2014"), false);
});
