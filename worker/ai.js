export const CHAT_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

const MAX_MESSAGES = 12;
const MAX_MESSAGE_LENGTH = 4000;
const MAX_TOTAL_LENGTH = 20000;

export function validateChatMessages(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) {
    return { ok: false, error: "Send between 1 and 12 chat messages." };
  }

  const messages = [];
  let totalLength = 0;
  for (const item of value) {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") {
      return { ok: false, error: "Chat messages must contain only user or assistant text." };
    }
    const content = item.content.trim();
    if (!content || content.length > MAX_MESSAGE_LENGTH) {
      return { ok: false, error: "Each chat message must be between 1 and 4,000 characters." };
    }
    totalLength += content.length;
    if (totalLength > MAX_TOTAL_LENGTH) {
      return { ok: false, error: "Recent chat context exceeds the 20,000 character limit." };
    }
    messages.push({ role: item.role, content });
  }

  if (messages[messages.length - 1].role !== "user") {
    return { ok: false, error: "The latest chat message must be from the user." };
  }
  return { ok: true, messages };
}

export async function generateChatResponse(env, messages) {
  if (!env.AI || typeof env.AI.run !== "function") {
    return { ok: false, status: 503, error: "Cloudflare Workers AI is not configured for this Worker yet." };
  }

  try {
    const result = await env.AI.run(CHAT_MODEL, {
      messages: [
        {
          role: "system",
          content: "You are the assistant in a private personal workspace. Answer the latest user message clearly and in the user's language. You only receive recent text messages; you cannot access files, browse the internet, or execute tasks. For cybersecurity, focus on defensive learning and securing systems the user owns; do not provide instructions that enable unauthorized exploitation."
        },
        ...messages
      ],
      max_tokens: 1024,
      temperature: 0.6
    });
    const reply = typeof result?.response === "string" ? result.response.trim() : "";
    if (!reply) return { ok: false, status: 502, error: "Cloudflare AI returned an empty response." };
    return { ok: true, reply };
  } catch (error) {
    console.error("Workers AI request failed", error instanceof Error ? error.name : "UnknownError");
    return { ok: false, status: 502, error: "Cloudflare AI could not complete the request. Check the model setup and try again." };
  }
}

export async function submitModelAgreement(env) {
  if (!env.AI || typeof env.AI.run !== "function") {
    return { ok: false, status: 503, error: "Cloudflare Workers AI is not configured for this Worker yet." };
  }

  try {
    const result = await env.AI.run(CHAT_MODEL, { prompt: "agree" });
    const reply = typeof result?.response === "string" ? result.response.trim() : "";
    if (!reply) return { ok: false, status: 502, error: "Cloudflare did not confirm the model setup. Try again or check the model's API response." };
    return { ok: true };
  } catch (error) {
    console.error("Workers AI model agreement failed", error instanceof Error ? error.name : "UnknownError");
    return { ok: false, status: 502, error: "Cloudflare could not complete the model setup. Check the confirmations and try again." };
  }
}
