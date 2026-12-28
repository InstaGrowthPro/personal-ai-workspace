const WORKSPACE_KEYS = [
  "agents",
  "tasks",
  "projects",
  "automations",
  "schedules",
  "plugins",
  "files",
  "messages",
  "chats",
  "activeChatId"
];

export function getAccessToken(request) {
  const cookies = Object.fromEntries(
    (request.headers.get("Cookie") || "")
      .split(";")
      .map(value => value.trim())
      .filter(Boolean)
      .map(value => {
        const index = value.indexOf("=");
        return index < 0 ? [value, ""] : [value.slice(0, index), decodeURIComponent(value.slice(index + 1))];
      })
  );
  return cookies["__Host-orbit_access"] || "";
}

export function validateWorkspaceData(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Workspace data must be an object." };
  }
  if (Object.keys(value).some(key => !WORKSPACE_KEYS.includes(key))) {
    return { ok: false, error: "Workspace data contains an unsupported field." };
  }
  if (value.activeChatId !== undefined && value.activeChatId !== null && typeof value.activeChatId !== "string") {
    return { ok: false, error: "Active chat identifier must be text." };
  }
  for (const key of WORKSPACE_KEYS) {
    if (key === "activeChatId") continue;
    if (value[key] !== undefined && !Array.isArray(value[key])) {
      return { ok: false, error: `Workspace field "${key}" must be a list.` };
    }
    if (Array.isArray(value[key]) && value[key].length > 10000) {
      return { ok: false, error: `Workspace field "${key}" has too many items.` };
    }
  }
  const json = JSON.stringify(value);
  if (new TextEncoder().encode(json).byteLength > 1_000_000) {
    return { ok: false, error: "Workspace data exceeds the 1 MB limit." };
  }
  const normalized = Object.fromEntries(WORKSPACE_KEYS.map(key => [
    key,
    key === "activeChatId" ? (typeof value[key] === "string" ? value[key] : null) : (value[key] || [])
  ]));
  return { ok: true, data: normalized };
}

function databaseHeaders(env, accessToken, extra = {}) {
  return {
    apikey: env.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    ...extra
  };
}

export async function readWorkspace(env, accessToken, userId) {
  const query = new URLSearchParams({
    select: "data,updated_at",
    user_id: `eq.${userId}`
  });
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/workspace_state?${query}`, {
    headers: databaseHeaders(env, accessToken)
  });
  if (!response.ok) return { ok: false, status: response.status };
  const rows = await response.json();
  return { ok: true, data: rows[0]?.data || null, updatedAt: rows[0]?.updated_at || null };
}

export async function writeWorkspace(env, accessToken, userId, data) {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/workspace_state?on_conflict=user_id`, {
    method: "POST",
    headers: databaseHeaders(env, accessToken, {
      Prefer: "resolution=merge-duplicates,return=minimal"
    }),
    body: JSON.stringify({
      user_id: userId,
      data,
      updated_at: new Date().toISOString()
    })
  });
  return { ok: response.ok, status: response.status };
}
