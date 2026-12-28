# Stage 3: Private cloud workspace persistence

This stage syncs the workspace data already supported by the frontend to one private Supabase row:

- projects, agent profiles, task records, automation/schedule definitions, plugin/file metadata
- project-specific chat histories plus the general chat

Each project card has an **Open project chat** action. It opens that project's saved conversation; creating or sending messages there keeps that history separate from the general chat.

It does not upload file contents, implement AI providers, or execute automations/schedules.
The current chat remains a UI/history prototype and does not send prompts to an AI. A connected model can only use project instructions/history as model context after its connector is implemented and explicitly enabled in a later stage.

## Database migration

In Supabase SQL Editor, run `supabase/migrations/20261228_stage3_workspace.sql`.
The table has RLS owner policies. The Worker uses the signed-in Supabase user token for database requests; it does not use the service-role key for workspace data.

## Deployment

The Cloudflare Worker and frontend are deployed from the connected GitHub repository. Pushing changes to `main` triggers the configured build/deploy.

After the migration and a successful deployment:

1. Sign in at the Cloudflare Worker URL.
2. Create a test project or chat message.
3. Wait briefly for the automatic save.
4. Open the same URL on another device and sign in.
5. Confirm the same workspace data appears.

The existing local browser data is uploaded on first sign-in only when the cloud workspace row does not exist. Once a cloud row exists, it is the source restored on sign-in.

Each save is limited to 1 MB. File attachment bytes remain local/not uploaded; only metadata already represented in the existing UI can sync.

