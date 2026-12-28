import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";

const env = {
  ASSETS: { fetch: async () => new Response("asset") },
  SUPABASE_URL: "https://project.example",
  SUPABASE_ANON_KEY: "test-publishable-key",
  SUPABASE_SERVICE_ROLE_KEY: "test-server-secret",
  AUTH_INITIAL_PASSWORD: "test-only-password",
  AUTH_INTERNAL_EMAIL: "ai-agent@example.invalid",
  AUTH_USERNAME: "ai-agent"
};

test("private workspace read rejects missing session", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { status: 401 });
  try {
    const response = await worker.fetch(new Request("https://workspace.example/api/workspace"), env, {});
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Authentication required." });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("private workspace read uses the authenticated user's token", async () => {
  const originalFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    seen.push({ url, headers: new Headers(init.headers || {}) });
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: "owner-id", email: "ai-agent@example.invalid" });
    }
    return Response.json([{ data: { projects: [{ id: "project-one" }] }, updated_at: "2026-12-28T00:00:00Z" }]);
  };
  try {
    const request = new Request("https://workspace.example/api/workspace", {
      headers: { Cookie: "__Host-orbit_access=session-token" }
    });
    const response = await worker.fetch(request, env, {});
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.projects[0].id, "project-one");
    assert.equal(seen.length, 2);
    assert.equal(seen[1].headers.get("Authorization"), "Bearer session-token");
    assert.equal(seen[1].headers.get("apikey"), "test-publishable-key");
    assert.match(seen[1].url, /user_id=eq\.owner-id/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("workspace update requires CSRF and validates data before database access", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount++;
    return Response.json({ id: "owner-id" });
  };
  try {
    const noCsrf = await worker.fetch(new Request("https://workspace.example/api/workspace", {
      method: "PUT",
      headers: { Cookie: "__Host-orbit_access=session-token", "Content-Type": "application/json" },
      body: JSON.stringify({ data: { projects: [] } })
    }), env, {});
    assert.equal(noCsrf.status, 403);
    assert.equal(fetchCount, 0);

    const request = new Request("https://workspace.example/api/workspace", {
      method: "PUT",
      headers: {
        Cookie: "__Host-orbit_access=session-token; orbit_csrf=csrf-token",
        "X-Orbit-CSRF": "csrf-token",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ data: { unexpected: [] } })
    });
    const invalid = await worker.fetch(request, env, {});
    assert.equal(invalid.status, 400);
    assert.equal(fetchCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
