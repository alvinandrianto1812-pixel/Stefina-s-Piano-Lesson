/**
 * scripts/check-send-email.mjs
 * Self-check untuk supabase/functions/send-email/index.ts (tanpa test framework).
 * Supabase Auth, tabel users dan Resend dipalsukan: tidak ada email terkirim.
 * Jalankan: node scripts/check-send-email.mjs   (Node 22.18 ke atas)
 */

import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const BASE = "https://project.test";
const SITE = "https://gurunada.vercel.app";
const RESEND_KEY = "resend-secret";
const ROLES = { adm: "admin", own: "owner", tch: "teacher", stu: "student", usr: "user", nil: null };

let env, sent, calls, resendReply, authStatus, roleStatus, handler;
const logs = [];
console.error = (...args) => logs.push(args.join(" "));

globalThis.Deno = {
  env: { get: (name) => env[name] },
  serve: (fn) => {
    handler = fn;
  },
};

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

// Token palsu "tok-<id>" dianggap sesi sah milik <id>; token lain ditolak Auth.
globalThis.fetch = async (url, init = {}) => {
  calls.push(String(url));
  const headers = new Headers(init.headers);
  const id = headers.get("Authorization")?.match(/^Bearer tok-(\w+)$/)?.[1];
  if (url === `${BASE}/auth/v1/user`) {
    if (authStatus) return json({ msg: "auth internal detail" }, authStatus);
    return id ? json({ id }) : json({ msg: "invalid token" }, 403);
  }
  if (String(url).startsWith(`${BASE}/rest/v1/users?`)) {
    if (roleStatus) return json({ message: "db internal detail" }, roleStatus);
    const asked = new URL(url).searchParams.get("id");
    assert.equal(asked, `eq.${id}`, "role must be read for the token's own user");
    return json(id in ROLES ? [{ role: ROLES[id] }] : []);
  }
  if (url === "https://api.resend.com/emails") {
    assert.equal(headers.get("Authorization"), `Bearer ${RESEND_KEY}`);
    sent.push(JSON.parse(init.body));
    return resendReply();
  }
  throw new Error(`unexpected request: ${url}`);
};

await import("../supabase/functions/send-email/index.ts");

function reset() {
  env = { SUPABASE_URL: BASE, RESEND_API_KEY: RESEND_KEY };
  sent = [];
  calls = [];
  authStatus = roleStatus = null;
  resendReply = () => json({ id: "email-1" });
}

const good = { to: "parent@example.com", subject: "Invoice Baru — Gurunada", html: "<p>Halo</p>" };

async function call({ token = "tok-adm", apikey = "public-key", origin = SITE, method = "POST", body = good } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (apikey) headers.apikey = apikey;
  if (origin) headers.Origin = origin;
  const res = await handler(
    new Request(`${BASE}/functions/v1/send-email`, {
      method,
      headers,
      body: method !== "POST" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: res.status, headers: res.headers, text: await res.text() };
}

let n = 0;
async function check(name, fn) {
  reset();
  try {
    await fn();
  } catch (err) {
    err.message = `${name}: ${err.message}`;
    throw err;
  }
  n++;
}

// --- Siapa yang boleh mengirim ---
for (const id of ["adm", "own"]) {
  await check(`role ${ROLES[id]} sends`, async () => {
    const res = await call({ token: `tok-${id}` });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(sent, [
      { from: "Gurunada <onboarding@resend.dev>", to: [good.to], subject: good.subject, html: good.html },
    ]);
  });
}
for (const id of ["tch", "stu", "usr", "nil", "norow"]) {
  await check(`role ${ROLES[id]} (${id}) is refused`, async () => {
    assert.equal((await call({ token: `tok-${id}` })).status, 403);
    assert.equal(sent.length, 0);
  });
}
for (const [name, opts] of Object.entries({
  "no token": { token: null },
  "public key as token": { token: "public-key" },
  "forged or expired token": { token: "eyJhbGciOiJub25lIn0.e30." },
  "no api key": { apikey: null },
})) {
  await check(name, async () => {
    assert.equal((await call(opts)).status, 401);
    assert.equal(sent.length, 0);
  });
}
await check("a role claimed in the body is ignored", async () => {
  assert.equal((await call({ token: "tok-stu", body: { ...good, role: "admin" } })).status, 403);
  assert.equal(sent.length, 0);
});
await check("access is checked before the input", async () => {
  assert.equal((await call({ token: null, body: "not json" })).status, 401);
});

// --- Pemeriksaan gagal = email tidak dikirim ---
for (const [name, set] of Object.entries({
  "Auth down": () => (authStatus = 503),
  "Auth rate limit": () => (authStatus = 429),
  "role lookup down": () => (roleStatus = 500),
  "role lookup refused": () => (roleStatus = 401),
  "Resend key missing": () => delete env.RESEND_API_KEY,
})) {
  await check(name, async () => {
    set();
    const res = await call();
    assert.equal(res.status, 500);
    assert.equal(res.text, '{"error":"The email could not be sent"}');
    assert.equal(sent.length, 0);
  });
}

// --- Validasi isian ---
for (const [name, patch] of Object.entries({
  "missing to": { to: undefined },
  "empty to": { to: "" },
  "list of recipients": { to: ["a@example.com", "b@example.com"] },
  "comma list": { to: "a@example.com,b@example.com" },
  "semicolon list": { to: "a@example.com; b@example.com" },
  "display name": { to: "Bank <a@example.com>" },
  "header injection in to": { to: "a@example.com\r\nBcc: b@example.com" },
  "no domain dot": { to: "a@localhost" },
  "long address": { to: `${"a".repeat(250)}@example.com` },
  "empty subject": { subject: " \n " },
  "long subject": { subject: "x".repeat(301) },
  "subject not text": { subject: { a: 1 } },
  "empty html": { html: "  " },
  "long html": { html: "x".repeat(100_001) },
})) {
  await check(`invalid: ${name}`, async () => {
    assert.equal((await call({ body: { ...good, ...patch } })).status, 400);
    assert.equal(sent.length, 0);
  });
}
for (const body of ["not json", "null", "[]", '"text"', "7"]) {
  await check(`invalid body ${body}`, async () => {
    assert.equal((await call({ body })).status, 400);
    assert.equal(sent.length, 0);
  });
}
await check("spaces around the address and line breaks in the subject are cleaned", async () => {
  const res = await call({ body: { ...good, to: " a.b+c@mail.example.co.id ", subject: "Event A\r\nBcc: x" } });
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(sent[0].to, ["a.b+c@mail.example.co.id"]);
  assert.equal(sent[0].subject, "Event A Bcc: x");
});

// --- Tidak membocorkan detail ---
await check("Resend errors stay on the server", async () => {
  resendReply = () => json({ name: "validation_error", message: "only to owner@private.example" }, 403);
  logs.length = 0;
  const res = await call();
  assert.equal(res.status, 502);
  assert.equal(res.text, '{"error":"The email could not be sent"}');
  assert.match(logs.join("\n"), /403 validation_error/);
  assert.doesNotMatch(logs.join("\n"), /private\.example|resend-secret|tok-/);
});
await check("a network failure stays on the server", async () => {
  resendReply = () => {
    throw new Error("connect failed to internal-host");
  };
  const res = await call();
  assert.equal(res.status, 500);
  assert.doesNotMatch(res.text, /internal-host/);
});

// --- CORS ---
for (const origin of [SITE, "http://localhost:5173", "http://127.0.0.1:4173"]) {
  await check(`origin ${origin} is allowed`, async () => {
    const pre = await call({ method: "OPTIONS", origin, token: null, apikey: null });
    assert.equal(pre.status, 200);
    assert.equal(pre.headers.get("Access-Control-Allow-Origin"), origin);
    assert.match(pre.headers.get("Access-Control-Allow-Headers"), /authorization, x-client-info, apikey, content-type/);
    assert.equal((await call({ origin })).headers.get("Access-Control-Allow-Origin"), origin);
    assert.equal((await call({ origin, token: null })).headers.get("Access-Control-Allow-Origin"), origin);
  });
}
for (const origin of [
  "https://evil.example",
  "https://gurunada.vercel.app.evil.example",
  "http://gurunada.vercel.app",
  "https://other.vercel.app",
  "http://localhost.evil.example",
  "http://localhost:5173.evil.example",
  "null",
  null,
]) {
  await check(`origin ${origin} gets no CORS access`, async () => {
    const pre = await call({ method: "OPTIONS", origin, token: null, apikey: null });
    assert.equal(pre.headers.get("Access-Control-Allow-Origin"), null);
    assert.equal(pre.headers.get("Vary"), "Origin");
    assert.equal(calls.length, 0);
  });
}
await check("GET is refused", async () => {
  assert.equal((await call({ method: "GET" })).status, 405);
  assert.equal(calls.length, 0);
});

// --- Pemanggil yang ada: supabase.functions.invoke, tanpa perubahan ---
const clientFor = (token) =>
  createClient(BASE, "public-key", {
    accessToken: async () => token,
    global: { fetch: (url, init) => handler(new Request(url, init)) },
  });
await check("supabase.functions.invoke works for an admin", async () => {
  const { data, error } = await clientFor("tok-adm").functions.invoke("send-email", { body: good });
  assert.equal(error, null);
  assert.deepEqual(data, { success: true });
  assert.equal(sent.length, 1);
});
await check("supabase.functions.invoke returns an error when nobody is logged in", async () => {
  const { error } = await clientFor(null).functions.invoke("send-email", { body: good });
  assert.equal(error.context.status, 401);
  assert.equal(sent.length, 0);
});

console.log(`OK: ${n} checks passed`);
