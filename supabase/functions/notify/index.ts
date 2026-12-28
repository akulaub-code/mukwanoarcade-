// Mukwano Arcade · Supabase Edge Function "notify"
// The database rings this function (pg_net, see prelaunch-migration.sql) with {type, id} and the
// x-mukwano-secret header. The function asks the database who to alert (push_job checks the secret)
// and sends Web Push alerts. Alerts never contain message text.
//
// Deploy: Supabase > Edge Functions > Deploy a new function > Via editor, name it "notify",
// paste this file, and turn OFF "Verify JWT" (the shared secret protects it instead).
// Secrets (Edge Functions > Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT=mailto:mukwanoarcadeapp@gmail.com
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

type Job = { endpoint: string; p256dh: string; auth: string; title: string; body: string; url: string; tag: string };
type Deps = {
  pushJob: (type: string, id: number, secret: string) => Promise<{ data: Job[] | null; error: { message: string } | null }>;
  removeEndpoint: (endpoint: string) => Promise<unknown>;
  send: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) => Promise<unknown>;
};

const env = (k: string) => (Deno.env.get(k) ?? "").trim();

function realDeps(): Deps {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY") || env("SERVICE_ROLE_KEY");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:mukwanoarcadeapp@gmail.com", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
  return {
    pushJob: async (type, id, secret) => {
      const { data, error } = await db.rpc("push_job", { p_type: type, p_id: id, p_secret: secret });
      return { data: (data as Job[] | null) ?? null, error: error ? { message: error.message } : null };
    },
    removeEndpoint: async (endpoint) => { await db.from("push_subscriptions").delete().eq("endpoint", endpoint); },
    send: (sub, payload) => webpush.sendNotification(sub, payload, { TTL: 60 * 60 * 24, urgency: "high" }),
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const secret = req.headers.get("x-mukwano-secret") ?? "";
  if (secret.length < 32) return json(401, { error: "unauthorized" });
  let type = "", id = 0;
  try {
    const b = await req.json();
    type = String(b?.type ?? "");
    id = Number(b?.id);
  } catch {
    return json(400, { error: "bad json" });
  }
  if (!["match", "message", "verify", "prompt", "plan_join"].includes(type) || !Number.isSafeInteger(id) || id <= 0) return json(400, { error: "bad job" });

  const { data, error } = await deps.pushJob(type, id, secret); // the database checks the secret
  if (error) return /BAD_SECRET/.test(error.message) ? json(401, { error: "unauthorized" }) : json(500, { error: "job failed" });

  let sent = 0, removed = 0, failed = 0;
  await Promise.all((data ?? []).map(async (j) => {
    // Only what the database chose: a title like "Nakato sent you a message", a fixed body, and an in-app link.
    const payload = JSON.stringify({ title: j.title, body: j.body, url: j.url, tag: j.tag });
    try {
      await deps.send({ endpoint: j.endpoint, keys: { p256dh: j.p256dh, auth: j.auth } }, payload);
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 410) { await deps.removeEndpoint(j.endpoint); removed++; } // phone unsubscribed or app removed
      else failed++;
    }
  }));
  return json(200, { sent, removed, failed });
}

// Tests swap in fake deps through this hook; in production it's always the real ones.
const testDeps = (globalThis as { __MK_NOTIFY_DEPS__?: Deps }).__MK_NOTIFY_DEPS__;
let deps: Deps | null = testDeps ?? null;
Deno.serve((req) => handle(req, deps ??= realDeps()));
