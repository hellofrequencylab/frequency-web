import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// gte-small embeddings (384-d) for help search (docs/SUPPORT-SYSTEM.md, ADR-067).
// Runs Supabase's built-in model in the Edge runtime — no external vendor, no
// per-call cost. Same model embeds the index and the query (consistency is
// mandatory).
//
// Deployed with verify_jwt = false (SEC-083): the platform gateway checks JWTs with the
// project's LEGACY shared secret, which Aikido flags. Only the app's server (lib/ai/embed.ts,
// service-role client) calls this, so the function checks for the service-role key itself and
// refuses everything else. Compared in constant time so a caller cannot time its way to the key.
const model = new Supabase.ai.Session("gte-small");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function isServiceCaller(req: Request): boolean {
  const header = req.headers.get("authorization") ?? "";
  const given = new TextEncoder().encode(header.replace(/^Bearer\s+/i, ""));
  const want = new TextEncoder().encode(SERVICE_KEY);
  if (!SERVICE_KEY || given.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= given[i] ^ want[i];
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (!isServiceCaller(req)) {
    return new Response(JSON.stringify({ error: "Not allowed." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  try {
    const { text } = await req.json();
    if (typeof text !== "string" || !text.trim()) {
      return new Response(JSON.stringify({ error: "`text` (non-empty string) required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    // mean_pool + normalize => a unit-length 384-d vector suited to cosine search.
    const embedding = await model.run(text, { mean_pool: true, normalize: true });
    return new Response(JSON.stringify({ embedding }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    // The real error goes to the function log, where an operator can read it. The RESPONSE says
    // only that it failed (CodeQL "information exposure through a stack trace"): String(e) on a
    // thrown Error carries its message, and a model-runtime message names paths, versions and
    // internals that a caller has no business seeing and an attacker can fingerprint.
    console.error("[embed]", e);
    return new Response(JSON.stringify({ error: "Embedding failed." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
