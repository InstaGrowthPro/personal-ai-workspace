import test from "node:test";
import assert from "node:assert/strict";
import { getAccessToken, validateWorkspaceData } from "../worker/workspace.js";

test("valid workspace state fills omitted collections with empty lists", () => {
  const result = validateWorkspaceData({ projects: [{ id: "p1" }], activeChatId: "chat-1" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.projects, [{ id: "p1" }]);
  assert.deepEqual(result.data.messages, []);
  assert.equal(result.data.activeChatId, "chat-1");
});

test("workspace state rejects invalid shape and unknown collections", () => {
  assert.equal(validateWorkspaceData([]).ok, false);
  assert.equal(validateWorkspaceData({ projects: {} }).ok, false);
  assert.equal(validateWorkspaceData({ secrets: [] }).ok, false);
  assert.equal(validateWorkspaceData({ activeChatId: 7 }).ok, false);
});

test("workspace state enforces item and payload size limits", () => {
  assert.equal(validateWorkspaceData({ projects: Array(10001).fill({}) }).ok, false);
  assert.equal(validateWorkspaceData({ messages: ["x".repeat(1_000_001)] }).ok, false);
});

test("access token is read from the HttpOnly session cookie", () => {
  const request = new Request("https://workspace.example/api/workspace", {
    headers: { Cookie: "__Host-orbit_access=abc%3D123; orbit_csrf=xyz" }
  });
  assert.equal(getAccessToken(request), "abc=123");
});
