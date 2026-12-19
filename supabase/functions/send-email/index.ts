// supabase/functions/send-email/index.ts
// Sends one email as Gurunada. Only a signed-in admin or owner may call it.
// No imports on purpose: the file can be pasted into the dashboard editor as it
// is, and scripts/check-send-email.mjs can load it in Node.

const SITE_ORIGIN = "https://gurunada.vercel.app";
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const MAX_EMAIL = 254;
const MAX_SUBJECT = 300;
const MAX_HTML = 100_000;
// One bare address: no display name, list separator, quote or whitespace.
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

function corsHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  const origin = req.headers.get("Origin") ?? "";
  if (origin === SITE_ORIGIN || LOCAL_ORIGIN.test(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

// Returns 200 for an admin or owner, otherwise the status to answer with.
// Auth checks the token (signature, expiry, session still open). The role is
// then read from public.users as the caller, so RLS applies and no service key
// is needed. Throws when a check cannot be completed: no answer, no email.
async function checkCaller(req: Request): Promise<200 | 401 | 403> {
  const authorization = req.headers.get("Authorization") ?? "";
  // The site's own public key, which supabase-js sends with every call. It only
  // opens the API; the identity comes from the token alone.
  const apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer \S+$/i.test(authorization) || !apikey) return 401;

  const base = Deno.env.get("SUPABASE_URL");
  const headers = { Authorization: authorization, apikey };

  const userRes = await fetch(`${base}/auth/v1/user`, { headers });
  if (userRes.status === 429 || userRes.status >= 500) {
    throw new Error(`token check failed with status ${userRes.status}`);
  }
  if (!userRes.ok) return 401;
  const { id } = await userRes.json();
  if (!id) return 401;

  const roleRes = await fetch(
    `${base}/rest/v1/users?select=role&id=eq.${encodeURIComponent(id)}`,
    { headers },
  );
  if (!roleRes.ok) throw new Error(`role check failed with status ${roleRes.status}`);
  const [row] = await roleRes.json();
  return row?.role === "admin" || row?.role === "owner" ? 200 : 403;
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req);
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  try {
    const access = await checkCaller(req);
    if (access === 401) return reply(401, { error: "Please log in" });
    if (access !== 200) return reply(403, { error: "Admin or owner access required" });

    const body = await req.json().catch(() => null);
    const { to, subject, html } = body ?? {};
    if (typeof to !== "string" || typeof subject !== "string" || typeof html !== "string") {
      return reply(400, { error: "to, subject and html must be text" });
    }
    const recipient = to.trim();
    if (recipient.length > MAX_EMAIL || !EMAIL.test(recipient)) {
      return reply(400, { error: "to must be one email address" });
    }
    // Line breaks and other control characters do not belong in a subject.
    const cleanSubject = subject.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
    if (!cleanSubject || cleanSubject.length > MAX_SUBJECT) {
      return reply(400, { error: `subject must be 1 to ${MAX_SUBJECT} characters` });
    }
    if (!html.trim() || html.length > MAX_HTML) {
      return reply(400, { error: `html must be 1 to ${MAX_HTML} characters` });
    }

    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) throw new Error("RESEND_API_KEY is not set");

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: "Gurunada <onboarding@resend.dev>",
        to: [recipient],
        subject: cleanSubject,
        html,
      }),
    });
    if (!res.ok) {
      // Resend's message can name the account owner's address, so only its
      // error type is logged and nothing of it is returned.
      const detail = await res.json().catch(() => null);
      console.error("send-email: Resend refused the email:", res.status, detail?.name);
      return reply(502, { error: "The email could not be sent" });
    }

    return reply(200, { success: true });
  } catch (err) {
    console.error("send-email:", err instanceof Error ? err.message : "unknown error");
    return reply(500, { error: "The email could not be sent" });
  }
});
