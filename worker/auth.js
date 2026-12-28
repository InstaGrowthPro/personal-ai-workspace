const COOKIE_NAMES = {
  access: "__Host-orbit_access",
  refresh: "__Host-orbit_refresh",
  csrf: "orbit_csrf"
};

export function parseCookies(cookieHeader = "") {
  return Object.fromEntries(
    cookieHeader.split(";").map(part => part.trim()).filter(Boolean).map(part => {
      const index = part.indexOf("=");
      return index < 0 ? [part, ""] : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
    })
  );
}

export function secureCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (options.secure) parts.push("Secure");
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
  return parts.join("; ");
}

export function csrfCookie(value, secure) {
  return `orbit_csrf=${encodeURIComponent(value)}; Path=/; SameSite=Strict${secure ? "; Secure" : ""}; Max-Age=1800`;
}

export function clearCookies(secure) {
  const suffix = `; Path=/; Max-Age=0${secure ? "; Secure" : ""}`;
  return [
    `${COOKIE_NAMES.access}=; HttpOnly; SameSite=Lax${suffix}`,
    `${COOKIE_NAMES.refresh}=; HttpOnly; SameSite=Lax${suffix}`,
    `orbit_csrf=; SameSite=Strict${suffix}`
  ];
}

export function randomToken(bytes = 32) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export function securityHeaders(extra = {}) {
  return {
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "X-Frame-Options": "DENY",
    ...extra
  };
}

async function supabaseFetch(env, path, options = {}) {
  const service = options.service === true;
  const accessToken = options.accessToken;
  const headers = new Headers(options.headers || {});
  headers.set("apikey", service ? env.SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_ANON_KEY);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  else if (service) headers.set("Authorization", `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${env.SUPABASE_URL}${path}`, { ...options, headers });
  return response;
}

export function validateEnvironment(env) {
  const required = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "AUTH_INITIAL_PASSWORD", "AUTH_INTERNAL_EMAIL"];
  return required.filter(name => !env[name]);
}

async function audit(env, event, request, details = {}) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown";
  await supabaseFetch(env, "/rest/v1/audit_logs", {
    method: "POST",
    service: true,
    headers: { "Prefer": "return=minimal" },
    body: JSON.stringify({
      event,
      ip,
      user_agent: (request.headers.get("User-Agent") || "").slice(0, 500),
      details
    })
  }).catch(() => undefined);
}

async function getRecentAttempts(env, ip) {
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const path = `/rest/v1/auth_attempts?select=id&ip=eq.${encodeURIComponent(ip)}&created_at=gte.${encodeURIComponent(since)}`;
  const response = await supabaseFetch(env, path, { method: "GET", service: true });
  if (!response.ok) return 0;
  const rows = await response.json();
  return Array.isArray(rows) ? rows.length : 0;
}

async function recordAttempt(env, ip) {
  await supabaseFetch(env, "/rest/v1/auth_attempts", {
    method: "POST",
    service: true,
    headers: { "Prefer": "return=minimal" },
    body: JSON.stringify({ ip })
  }).catch(() => undefined);
}

async function signIn(env, password) {
  return supabaseFetch(env, "/auth/v1/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email: env.AUTH_INTERNAL_EMAIL, password })
  });
}

async function ensureUser(env) {
  const list = await supabaseFetch(env, "/auth/v1/admin/users?page=1&per_page=1000", {
    method: "GET",
    service: true
  });
  if (list.ok) {
    const found = await list.json();
    const users = Array.isArray(found.users) ? found.users : Array.isArray(found) ? found : [];
    if (users.some(user => user.email?.toLowerCase() === env.AUTH_INTERNAL_EMAIL.toLowerCase())) return true;
  }
  const created = await supabaseFetch(env, "/auth/v1/admin/users", {
    method: "POST",
    service: true,
    body: JSON.stringify({
      email: env.AUTH_INTERNAL_EMAIL,
      password: env.AUTH_INITIAL_PASSWORD,
      email_confirm: true,
      app_metadata: { username: env.AUTH_USERNAME || "ai-agent", orbit_workspace: true }
    })
  });
  return created.ok;
}

export async function login(env, request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.username !== "string" || typeof body.password !== "string") return { status: 400, body: { error: "Invalid login request." } };
  if (body.username.trim() !== (env.AUTH_USERNAME || "ai-agent")) return { status: 401, body: { error: "Incorrect username or password." } };

  const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown";
  const recent = await getRecentAttempts(env, ip);
  if (recent >= 5) {
    await audit(env, "auth.lockout", request, {});
    return { status: 429, body: { error: "Too many login attempts. Try again later." } };
  }

  await recordAttempt(env, ip);
  const delayMs = Math.min(recent * 250, 1000);
  if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));

  const ensured = await ensureUser(env);
  if (!ensured) {
    await audit(env, "auth.bootstrap_failed", request, {});
    return { status: 503, body: { error: "Authentication service unavailable." } };
  }

  const response = await signIn(env, body.password);
  if (!response.ok) {
    await audit(env, "auth.login_failed", request, {});
    return { status: 401, body: { error: "Incorrect username or password." } };
  }
  const session = await response.json();
  if (!session.access_token || !session.refresh_token) return { status: 503, body: { error: "Authentication service unavailable." } };

  await audit(env, "auth.login_success", request, {});
  return { status: 200, body: { ok: true, expiresIn: session.expires_in || 3600 }, session };
}

export async function getSession(env, request) {
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const accessToken = cookies[COOKIE_NAMES.access];
  if (!accessToken) return null;
  const response = await supabaseFetch(env, "/auth/v1/user", { method: "GET", accessToken });
  if (!response.ok) return null;
  return response.json();
}

export async function refreshSession(env, request) {
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const refreshToken = cookies[COOKIE_NAMES.refresh];
  if (!refreshToken) return null;
  const response = await supabaseFetch(env, "/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    body: JSON.stringify({ refresh_token: refreshToken })
  });
  if (!response.ok) return null;
  return response.json();
}

export async function logout(env, request) {
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const accessToken = cookies[COOKIE_NAMES.access];
  if (accessToken) await supabaseFetch(env, "/auth/v1/logout", { method: "POST", accessToken }).catch(() => undefined);
  await audit(env, "auth.logout", request, {});
}

export async function changePassword(env, request, currentPassword, newPassword) {
  if (!currentPassword || !newPassword || newPassword.length < 12) {
    return { status: 400, body: { error: "New password must be at least 12 characters." } };
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const current = await signIn(env, currentPassword);
  if (!current.ok) {
    await audit(env, "auth.password_change_failed", request, {});
    return { status: 401, body: { error: "Incorrect current password." } };
  }
  const session = await current.json();
  const updated = await supabaseFetch(env, "/auth/v1/user", {
    method: "PUT",
    accessToken: session.access_token,
    body: JSON.stringify({ password: newPassword })
  });
  if (!updated.ok) return { status: 400, body: { error: "Password could not be changed." } };
  await audit(env, "auth.password_changed", request, { ip });
  return { status: 200, body: { ok: true } };
}

