# mukwanoarcade-

Mukwano Arcade live site. Static frontend files in the repo root are served by Cloudflare Pages (`https://mukwano-arcade.pages.dev/`). GitHub workflows in `.github/` handle the daily Supabase keepalive ping and encrypted weekly database backups.

Pushes to `main` that change the public site automatically deploy to the Cloudflare Pages project `mukwano-arcade` via `.github/workflows/deploy-pages.yml`. That workflow stages only the public site files (HTML, JS, CSS, JSON, SVG, images, and `_headers`) into `_site` and publishes them with Wrangler. Changes limited to `supabase/`, `README.md`, `.github/workflows/backup.yml`, or `.github/workflows/keepalive.yml` do not trigger a deploy. You can also run the workflow manually with `workflow_dispatch`.

Add these GitHub Actions repository secrets before the first deploy:

- `CLOUDFLARE_API_TOKEN` — a Cloudflare API token with **Account → Cloudflare Pages:Edit** permission
- `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account ID that owns the `mukwano-arcade` Pages project

The `supabase/functions/notify/` directory holds the source of the live `notify` Supabase Edge Function. It is deployed with `verify_jwt: false` and reads credentials from Supabase Edge Function secrets.

Plans (weekly prompt + Kampala meetups) needs `supabase/migrations/20261228_plans_social.sql` applied in the Supabase SQL editor before the matching site deploy. After that SQL is applied, redeploy the `notify` Edge Function so it accepts the new `prompt` and `plan_join` push types. The deploy workflow does not publish files under `supabase/`.

The admin dashboard stats and user lookup need `supabase/migrations/20261229_admin_dashboard.sql` applied in the Supabase SQL editor. The site still works if that file is not applied yet: existing verification and report queues keep loading, and the dashboard shows a fallback until the new RPCs exist.

`supabase/migrations/20261229_hide_admin_from_public.sql` is already applied on the live database. It keeps staff accounts out of Liked you and Plans likes.

Suspend and ban need `supabase/migrations/20261229_moderation_suspend_ban.sql` applied after the hide-admin file. Until that SQL is applied, the admin Users tab stays as it is today and signed-in people are not shown a suspended or banned screen.
