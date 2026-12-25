# mukwanoarcade-

Mukwano Arcade live site. Static frontend files in the repo root are served by Cloudflare Pages (`https://mukwano-arcade.pages.dev/`). GitHub workflows in `.github/` handle the daily Supabase keepalive ping and encrypted weekly database backups.

The `supabase/functions/notify/` directory holds the source of the live `notify` Supabase Edge Function. It is deployed with `verify_jwt: false` and reads credentials from Supabase Edge Function secrets.
