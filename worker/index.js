import {
  changePassword,
  clearCookies,
  csrfCookie,
  getSession,
  login,
  logout,
  parseCookies,
  randomToken,
  refreshSession,
  secureCookie,
  securityHeaders,
  validateEnvironment
} from "./auth.js";
import { getAccessToken, readWorkspace, validateWorkspaceData, writeWorkspace } from "./workspace.js";
import { generateChatResponse, submitModelAgreement, validateChatMessages } from "./ai.js";

function json(request, status, body, headers = {}) {
  const secure = new URL(request.url).protocol === "https:";
  const responseHeaders = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store", ...securityHeaders(), ...headers });
  if (secure) responseHeaders.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown";
}

function csrfValid(request) {
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const cookieToken = cookies.orbit_csrf;
  const headerToken = request.headers.get("X-Orbit-CSRF");
  return Boolean(cookieToken && headerToken && cookieToken === headerToken);
}

function sessionCookies(request, session) {
  const secure = new URL(request.url).protocol === "https:";
  return [
    secureCookie("__Host-orbit_access", session.access_token, { secure, maxAge: session.expires_in || 3600 }),
    secureCookie("__Host-orbit_refresh", session.refresh_token, { secure, maxAge: session.refresh_token ? 604800 : 3600 })
  ];
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    const missing = validateEnvironment(env);
    if (missing.length) return json(request, 503, { error: "Authentication is not configured.", missing });

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json(request, 200, { ok: true, authConfigured: true });
    }

    if (url.pathname === "/api/auth/csrf" && request.method === "GET") {
      const secure = url.protocol === "https:";
      const token = randomToken();
      return json(request, 200, { csrfToken: token }, { "Set-Cookie": csrfCookie(token, secure) });
    }

    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      if (!csrfValid(request)) return json(request, 403, { error: "Invalid CSRF token." });
      const result = await login(env, request);
      if (result.session) {
        const secure = url.protocol === "https:";
        const csrf = randomToken();
        const cookies = sessionCookies(request, result.session);
        cookies.push(csrfCookie(csrf, secure));
        const responseHeaders = new Headers(securityHeaders());
        responseHeaders.set("Content-Type", "application/json");
        responseHeaders.set("Cache-Control", "no-store");
        if (secure) responseHeaders.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
        cookies.forEach(cookie => responseHeaders.append("Set-Cookie", cookie));
        return new Response(JSON.stringify({ ok: result.body.ok, expiresIn: result.body.expiresIn, csrfToken: csrf }), { status: result.status, headers: responseHeaders });
      }
      return json(request, result.status, result.body);
    }

    if (url.pathname === "/api/auth/me" && request.method === "GET") {
      let session = await getSession(env, request);
      if (!session) {
        const refreshed = await refreshSession(env, request);
        if (refreshed) {
          session = await getSession(env, { ...request, headers: new Headers(request.headers) });
          if (!session) {
            const me = await (await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
              headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${refreshed.access_token}` }
            })).json().catch(() => null);
            session = me;
          }
          if (session) {
            const secure = url.protocol === "https:";
            const cookies = sessionCookies(request, refreshed);
            const headers = securityHeaders({ "Content-Type": "application/json", "Cache-Control": "no-store" });
            if (secure) headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
            const responseHeaders = new Headers(headers);
            cookies.forEach(cookie => responseHeaders.append("Set-Cookie", cookie));
            return new Response(JSON.stringify({ authenticated: true, user: session }), { status: 200, headers: responseHeaders });
          }
        }
      }
      if (!session) return json(request, 401, { authenticated: false });
      return json(request, 200, { authenticated: true, user: session });
    }

    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      if (!csrfValid(request)) return json(request, 403, { error: "Invalid CSRF token." });
      await logout(env, request);
      const secure = url.protocol === "https:";
      const cookies = clearCookies(secure);
      const responseHeaders = new Headers(securityHeaders());
      responseHeaders.set("Content-Type", "application/json");
      responseHeaders.set("Cache-Control", "no-store");
      cookies.forEach(cookie => responseHeaders.append("Set-Cookie", cookie));
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: responseHeaders });
    }

    if (url.pathname === "/api/auth/password" && request.method === "POST") {
      if (!csrfValid(request)) return json(request, 403, { error: "Invalid CSRF token." });
      const session = await getSession(env, request);
      if (!session) return json(request, 401, { error: "Authentication required." });
      const body = await request.json().catch(() => null);
      const result = await changePassword(env, request, body?.currentPassword, body?.newPassword);
      if (result.status === 200) {
        const secure = url.protocol === "https:";
        const responseHeaders = new Headers(securityHeaders());
        responseHeaders.set("Content-Type", "application/json");
        clearCookies(secure).forEach(cookie => responseHeaders.append("Set-Cookie", cookie));
        return new Response(JSON.stringify(result.body), { status: 200, headers: responseHeaders });
      }
      return json(request, result.status, result.body);
    }

    if (url.pathname === "/api/ai/accept-model" && request.method === "POST") {
      if (!csrfValid(request)) return json(request, 403, { error: "Invalid CSRF token." });
      const session = await getSession(env, request);
      if (!session) return json(request, 401, { error: "Authentication required." });
      const declaredLength = Number(request.headers.get("Content-Length") || 0);
      if (declaredLength > 2_000) return json(request, 413, { error: "Model setup request is too large." });
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > 2_000) {
        return json(request, 413, { error: "Model setup request is too large." });
      }
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        return json(request, 400, { error: "Invalid JSON request." });
      }
      if (payload?.licenseAccepted !== true || payload?.regionEligible !== true) {
        return json(request, 400, { error: "Read and accept both model terms and confirm regional eligibility first." });
      }
      const result = await submitModelAgreement(env);
      if (!result.ok) return json(request, result.status, { error: result.error });
      return json(request, 200, { ok: true });
    }

    if (url.pathname === "/api/ai/chat" && request.method === "POST") {
      if (!csrfValid(request)) return json(request, 403, { error: "Invalid CSRF token." });
      const session = await getSession(env, request);
      if (!session) return json(request, 401, { error: "Authentication required." });
      const declaredLength = Number(request.headers.get("Content-Length") || 0);
      if (declaredLength > 100_000) return json(request, 413, { error: "Chat request exceeds the 100 KB limit." });
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > 100_000) {
        return json(request, 413, { error: "Chat request exceeds the 100 KB limit." });
      }
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        return json(request, 400, { error: "Invalid JSON request." });
      }
      const validated = validateChatMessages(payload?.messages);
      if (!validated.ok) return json(request, 400, { error: validated.error });
      const result = await generateChatResponse(env, validated.messages);
      if (!result.ok) return json(request, result.status, { error: result.error });
      return json(request, 200, { reply: result.reply });
    }

    if (url.pathname === "/api/workspace" && request.method === "GET") {
      const session = await getSession(env, request);
      if (!session) return json(request, 401, { error: "Authentication required." });
      const result = await readWorkspace(env, getAccessToken(request), session.id);
      if (!result.ok) {
        return json(request, result.status >= 500 ? 503 : result.status, { error: "Workspace data could not be loaded." });
      }
      return json(request, 200, { data: result.data, updatedAt: result.updatedAt });
    }

    if (url.pathname === "/api/workspace" && request.method === "PUT") {
      if (!csrfValid(request)) return json(request, 403, { error: "Invalid CSRF token." });
      const session = await getSession(env, request);
      if (!session) return json(request, 401, { error: "Authentication required." });
      const declaredLength = Number(request.headers.get("Content-Length") || 0);
      if (declaredLength > 1_000_000) return json(request, 413, { error: "Workspace data exceeds the 1 MB limit." });
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > 1_000_000) {
        return json(request, 413, { error: "Workspace data exceeds the 1 MB limit." });
      }
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        return json(request, 400, { error: "Invalid JSON request." });
      }
      const validated = validateWorkspaceData(payload?.data);
      if (!validated.ok) return json(request, 400, { error: validated.error });
      const result = await writeWorkspace(env, getAccessToken(request), session.id, validated.data);
      if (!result.ok) {
        return json(request, result.status >= 500 ? 503 : result.status, { error: "Workspace data could not be saved." });
      }
      return json(request, 200, { ok: true, updatedAt: new Date().toISOString() });
    }

    return json(request, 404, { error: "Not found." });
  }
};
