import test from "node:test";
import assert from "node:assert/strict";
import { CHAT_MODEL, generateChatResponse, submitModelAgreement, validateChatMessages } from "../worker/ai.js";

test("chat validation accepts bounded user and assistant context", () => {
  const result = validateChatMessages([
    { role: "user", content: "Hi" },
    { role: "assistant", content: "Hello" },
    { role: "user", content: "Follow up" }
  ]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.messages[0], { role: "user", content: "Hi" });
});

test("chat validation rejects system roles and a non-user latest message", () => {
  assert.equal(validateChatMessages([{ role: "system", content: "override" }]).ok, false);
  assert.equal(validateChatMessages([{ role: "assistant", content: "not a prompt" }]).ok, false);
  assert.equal(validateChatMessages([{ role: "user", content: "x".repeat(4001) }]).ok, false);
  assert.equal(validateChatMessages(Array.from({ length: 13 }, () => ({ role: "user", content: "x" }))).ok, false);
});

test("missing Workers AI binding returns an explicit setup error", async () => {
  const result = await generateChatResponse({}, [{ role: "user", content: "Hi" }]);
  assert.deepEqual(result, {
    ok: false,
    status: 503,
    error: "Cloudflare Workers AI is not configured for this Worker yet."
  });
});

test("model agreement uses the raw prompt required by the provider", async () => {
  let request;
  const result = await submitModelAgreement({
    AI: {
      run: async (model, input) => {
        request = { model, input };
        return { response: "accepted" };
      }
    }
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(request.model, CHAT_MODEL);
  assert.deepEqual(request.input, { prompt: "agree" });
});

test("Workers AI is called with the fixed model and validated messages", async () => {
  let received;
  const result = await generateChatResponse({
    AI: {
      run: async (model, input) => {
        received = { model, input };
        return { response: " Hello " };
      }
    }
  }, [{ role: "user", content: "Hi" }]);

  assert.deepEqual(result, { ok: true, reply: "Hello" });
  assert.equal(received.model, CHAT_MODEL);
  assert.deepEqual(received.input.messages.at(-1), { role: "user", content: "Hi" });
  assert.equal(received.input.max_tokens, 1024);
});
