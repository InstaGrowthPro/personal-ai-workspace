# Stage 4: Cloudflare Workers AI chat

The private Worker can answer text chat using `@cf/meta/llama-3.2-11b-vision-instruct`. The model is selected server-side; the browser never receives an AI provider key. `wrangler.toml` declares the `AI` binding.

## What is sent

The chat requires an unchecked-by-default consent box before a request. While it is checked, each send includes the current prompt and up to 11 recent user/assistant text messages from the active chat (up to 20,000 characters total). System notices, project metadata, and attachment names/bytes are not sent. Do not send sensitive or confidential information.

The model page currently lists vision support and zero data retention. It does not make this app capable of uploading attachments: file bytes, PDFs, videos, browser access, and tool execution are not implemented. Saved agent profiles are not routed to the model.

## Cloudflare model setup

1. In Cloudflare, enable Workers AI for the account used by this Worker.
2. Before the model's first use, accept Meta's Llama 3.2 license and Acceptable Use Policy. Follow the acceptance flow on the [model page](https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/). The model page describes an initial agreement request; do not put a Cloudflare token in source code or share it in chat.
3. Deploy the updated Worker. The `AI` binding is configured in `wrangler.toml`; no Gemini key or AI secret is needed.
4. Sign in, check the chat consent box, and send a harmless test prompt.

## Free-plan allowance

Cloudflare currently grants 10,000 Workers AI Neurons per day at no charge across the account. This is a finite quota, not unlimited usage. On the Workers Free plan, requests stop working after the free daily allowance is exhausted. Check the Cloudflare dashboard for usage; upgrading to a paid plan can incur charges.

The chat endpoint requires the signed-in session and CSRF token. It accepts only bounded user/assistant text and returns a clear error if the AI binding or model setup is unavailable.
