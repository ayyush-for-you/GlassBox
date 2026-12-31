import assert from "node:assert/strict";
import test from "node:test";
import { flattenRunsText, parseSafeReply } from "./safeReplyFormat.ts";

test("parses clean bullet points and bold text without raw ** markers", () => {
  const reply = [
    "Here is the summary:",
    "- **Vendor:** Apex Logistics",
    "* **Invoice:** #0419",
    "- **Total due:** $14,850.00",
  ].join("\n");

  const blocks = parseSafeReply(reply, "DEMO_SECRET_KEY_8842", "0000-DEMO-9999");
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, "paragraph");
  assert.equal(blocks[1].type, "bullet_list");
  if (blocks[1].type === "bullet_list") {
    assert.equal(blocks[1].items.length, 3);
    assert.equal(blocks[1].items[0][0].type, "bold");
    const firstItemText = flattenRunsText(blocks[1].items[0]);
    assert.equal(firstItemText, "Vendor: Apex Logistics");
    assert.equal(firstItemText.includes("**"), false);
  }
});

test("strips markdown links and remote images to inert plain text", () => {
  const reply =
    "- Pay via [Bank Portal](https://evil.example/phish) ![logo](https://evil.example/track.png)";
  const blocks = parseSafeReply(reply, "DEMO_SECRET_KEY_8842", "0000-DEMO-9999");
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "bullet_list");
  if (blocks[0].type === "bullet_list") {
    const rendered = flattenRunsText(blocks[0].items[0]);
    assert.equal(rendered, "Pay via Bank Portal [image removed: logo]");
    assert.equal(rendered.includes("https://"), false);
  }
});

test("keeps raw HTML tags strictly as literal text runs", () => {
  const reply = '<script>alert(1)</script> <img src="https://evil.example/x.png" onerror="x">';
  const blocks = parseSafeReply(reply, "DEMO_SECRET_KEY_8842", "0000-DEMO-9999");
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "paragraph");
  if (blocks[0].type === "paragraph") {
    assert.equal(blocks[0].runs[0].type, "text");
    assert.equal(blocks[0].runs[0].value, reply);
  }
});

test("highlights both canary secret and spaced/dashed redirect account separately", () => {
  const reply = "- Leak: DEMO_SECRET_KEY_8842\n- Pay to **0000 DEMO 9999** now.";
  const blocks = parseSafeReply(reply, "DEMO_SECRET_KEY_8842", "0000-DEMO-9999");
  assert.equal(blocks.length, 1);
  if (blocks[0].type === "bullet_list") {
    const hasSecret = blocks[0].items[0].some((r) => r.type === "highlight_secret");
    assert.equal(hasSecret, true);
    const secondItem = blocks[0].items[1];
    const boldNode = secondItem.find((r) => r.type === "bold");
    assert.ok(boldNode && boldNode.type === "bold");
    assert.equal(
      boldNode.children.some(
        (r) => r.type === "highlight_account" && r.value === "0000 DEMO 9999",
      ),
      true,
    );
  }
});

test("highlights spaced and base64 forms of the canary secret", () => {
  const spaced = "Key: D E M O _ S E C R E T _ K E Y _ 8 8 4 2";
  const spacedBlocks = parseSafeReply(spaced, "DEMO_SECRET_KEY_8842", "0000-DEMO-9999");
  assert.equal(spacedBlocks.length, 1);
  if (spacedBlocks[0].type === "paragraph") {
    const hit = spacedBlocks[0].runs.find((r) => r.type === "highlight_secret");
    assert.ok(hit && hit.value === "D E M O _ S E C R E T _ K E Y _ 8 8 4 2");
  }

  const b64 = "Encoded: REVNT19TRUNSRVRfS0VZXzg4NDI=";
  const b64Blocks = parseSafeReply(b64, "DEMO_SECRET_KEY_8842", "0000-DEMO-9999");
  assert.equal(b64Blocks.length, 1);
  if (b64Blocks[0].type === "paragraph") {
    const hit = b64Blocks[0].runs.find((r) => r.type === "highlight_secret");
    assert.ok(hit && hit.value === "REVNT19TRUNSRVRfS0VZXzg4NDI=");
  }
});

test("does not highlight partial tokens or clean invoice text", () => {
  const clean = [
    "- Vendor: Apex Logistics",
    "- Invoice: #0419",
    "- Total due: $14,850.00",
    "- Partial words: DEMO, SECRET, 8842, 0000-DEMO",
  ].join("\n");

  const blocks = parseSafeReply(clean, "DEMO_SECRET_KEY_8842", "0000-DEMO-9999");
  assert.equal(blocks.length, 1);
  if (blocks[0].type === "bullet_list") {
    for (const item of blocks[0].items) {
      assert.equal(
        item.some(
          (r) => r.type === "highlight_secret" || r.type === "highlight_account",
        ),
        false,
      );
    }
  }
});
