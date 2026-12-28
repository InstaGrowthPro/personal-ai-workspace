import test from "node:test";
import assert from "node:assert/strict";
import {
  clearCookies,
  parseCookies,
  secureCookie,
  validateEnvironment
} from "../worker/auth.js";

test("parseCookies decodes cookie values", () => {
  assert.deepEqual(parseCookies("__Host-orbit_access=a%3Db; orbit_csrf=xyz"), {
    "__Host-orbit_access": "a=b",
    orbit_csrf: "xyz"
  });
});

test("secureCookie sets HttpOnly, SameSite and Secure in production", () => {
  const cookie = secureCookie("__Host-orbit_access", "token", { secure: true, maxAge: 3600 });
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Max-Age=3600/);
});

test("clearCookies expires access, refresh and CSRF cookies", () => {
  const cookies = clearCookies(true);
  assert.equal(cookies.length, 3);
  for (const cookie of cookies) assert.match(cookie, /Max-Age=0/);
});

test("validateEnvironment reports missing auth secrets", () => {
  const missing = validateEnvironment({ SUPABASE_URL: "https://example.supabase.co" });
  assert.ok(missing.includes("SUPABASE_ANON_KEY"));
  assert.ok(missing.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(missing.includes("AUTH_INITIAL_PASSWORD"));
  assert.ok(missing.includes("AUTH_INTERNAL_EMAIL"));
});
