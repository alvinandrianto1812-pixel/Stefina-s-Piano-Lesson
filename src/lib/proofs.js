import { supabase } from "./supabaseClient";

export const PROOF_BUCKET = "proofs";

export const PROOF_MIME_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export const ALLOWED_TYPES = Object.keys(PROOF_MIME_EXT);
export const MAX_SIZE = 5 * 1024 * 1024; // 5MB

// Error with a user-safe (Indonesian) message; anything else is shown generically.
export class ProofError extends Error {
  constructor(message) {
    super(message);
    this.name = "ProofError";
  }
}

export function validateProofFile(file) {
  if (!file || !ALLOWED_TYPES.includes(file.type)) {
    throw new ProofError(
      "Format tidak didukung. Gunakan JPG, PNG, WEBP, atau PDF.",
    );
  }
  if (file.size > MAX_SIZE) {
    throw new ProofError("Ukuran file maksimal 5MB.");
  }
}

function uuidv4() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Uploads to the proofs bucket and returns the storage PATH (not a URL).
export async function uploadPublicProof(file, prefix) {
  validateProofFile(file);
  const ext = PROOF_MIME_EXT[file.type];
  const path = `${prefix}/${uuidv4()}.${ext}`;
  const { error } = await supabase.storage
    .from(PROOF_BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
  if (error) {
    console.error("proof upload failed:", error?.message);
    throw new ProofError("Gagal upload bukti. Silakan coba lagi.");
  }
  return path;
}

// Maps RPC errors (P0001 + known code) to a friendly message.
export function mapRpcError(err, messages) {
  const code = err?.message;
  if (
    err?.code === "P0001" &&
    code &&
    Object.prototype.hasOwnProperty.call(messages, code)
  ) {
    return messages[code];
  }
  console.error("RPC error:", err?.code, err?.message);
  return messages.GENERIC || "Something went wrong. Please try again.";
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;

// storage-js puts the object name into the request URL WITHOUT encoding
// (`POST {url}/object/sign/{bucket}/{name}` with the admin's JWT), and fetch
// normalises `%2e%2e` to `..`. So an object name may only contain characters
// that fetch cannot reinterpret: no `%`, `?`, `#`, `\`, whitespace or unicode.
const SAFE_OBJECT_NAME =
  /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;

function isSafeObjectName(n) {
  if (typeof n !== "string" || !SAFE_OBJECT_NAME.test(n)) return false;
  return !n.split("/").some((s) => /^\.+$/.test(s));
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
// events.id is uuid; same shape as the DB CHECK on payment_proof_path.
const EVENT_PROOF_PATH = new RegExp(
  `^event/(${UUID})/${UUID}\\.(jpg|png|webp|pdf)$`,
);
// Old payments.proof_url paths from Questionnaire: <user uuid|anonymous>/<ms>.<ext>
const PAYMENT_PROOF_PATH = new RegExp(
  `^(anonymous|${UUID})/[0-9]+\\.(jpe?g|png|webp|pdf)$`,
  "i",
);
// Old EventRSVP names in bucket payment-proofs: event_<event uuid>_<ms>.<ext>
const LEGACY_EVENT_NAME = new RegExp(
  `^event_(${UUID})_[0-9]+\\.(jpe?g|png|webp|pdf)$`,
  "i",
);
const LEGACY_EVENT_BUCKET = "payment-proofs";

// Buckets that legacy full URLs may point to.
const LEGACY_BUCKETS = [PROOF_BUCKET, LEGACY_EVENT_BUCKET];
const LEGACY_KINDS = ["public", "sign", "authenticated"];

// The only object shapes the admin UI will sign, per kind and bucket:
//   payment: proofs/<uuid|anonymous>/<ms>.<ext>
//   event:   proofs/event/<eventId>/<uuid>.<ext>
//            payment-proofs/event_<eventId>_<ms>.<ext>   (legacy)
function isAllowedProof(kind, bucket, name, eventId) {
  if (!isSafeObjectName(name)) return false;
  if (kind === "payment") {
    return bucket === PROOF_BUCKET && PAYMENT_PROOF_PATH.test(name);
  }
  if (kind === "event" && typeof eventId === "string") {
    if (bucket === PROOF_BUCKET) {
      const m = EVENT_PROOF_PATH.exec(name);
      return !!m && m[1] === eventId;
    }
    if (bucket === LEGACY_EVENT_BUCKET) {
      const m = LEGACY_EVENT_NAME.exec(name);
      return !!m && m[1].toLowerCase() === eventId.toLowerCase();
    }
  }
  return false;
}

// Returns { bucket, objectName } for a legacy Supabase storage URL, or null
// if the URL is not exactly one of ours.
function parseLegacyUrl(legacyUrl) {
  if (typeof legacyUrl !== "string") return null;
  // Printable ASCII only, no backslash: nothing the URL parser would
  // silently strip (tab/newline/space) or rewrite (`\` -> `/`).
  if (/[^\x21-\x7e]/.test(legacyUrl) || legacyUrl.includes("\\")) return null;
  try {
    const base = new URL(import.meta.env.VITE_SUPABASE_URL);
    const u = new URL(legacyUrl);
    if (
      u.protocol !== base.protocol ||
      u.origin !== base.origin ||
      u.username ||
      u.password
    ) {
      return null;
    }
    for (const k of LEGACY_KINDS) {
      for (const bucket of LEGACY_BUCKETS) {
        const prefix = `/storage/v1/object/${k}/${bucket}/`;
        if (!u.pathname.startsWith(prefix)) continue;
        const objectName = decodeURIComponent(u.pathname.slice(prefix.length));
        // Double-encoded input (%252e) would still carry a `%` here.
        if (objectName.includes("%")) return null;
        return { bucket, objectName };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function untrusted(value) {
  return { untrusted: true, raw: typeof value === "string" ? value : "" };
}

// Own properties only, so a polluted Object.prototype cannot supply them.
function own(obj, key) {
  return obj != null && Object.prototype.hasOwnProperty.call(obj, key)
    ? obj[key]
    : undefined;
}

// Resolves a proof for the admin UI. Returns { url, isImage } or
// { untrusted: true, raw }. Stored values were once written freely by anon,
// so nothing reaches createSignedUrl unless it matches a strict whitelist.
//   kind: "event" (event_registrations, needs eventId string) | "payment"
// The bucket of a legacy URL is taken from the URL and checked per kind;
// `legacyBucket` from callers is no longer needed.
export async function resolveAdminProof(args) {
  const path = own(args, "path");
  const legacyUrl = own(args, "legacyUrl");
  const kind = own(args, "kind");
  const eventId = own(args, "eventId");

  if (path) {
    if (!isAllowedProof(kind, PROOF_BUCKET, path, eventId)) {
      return untrusted(path);
    }
    const { data, error } = await supabase.storage
      .from(PROOF_BUCKET)
      .createSignedUrl(path, 3600);
    if (error) throw error;
    if (!data?.signedUrl) throw new Error("Signed URL tidak tersedia");
    return { url: data.signedUrl, isImage: IMAGE_EXT.test(path) };
  }

  if (legacyUrl) {
    const parsed = parseLegacyUrl(legacyUrl);
    if (
      !parsed ||
      !isAllowedProof(kind, parsed.bucket, parsed.objectName, eventId)
    ) {
      return untrusted(legacyUrl);
    }
    const { bucket, objectName } = parsed;
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(objectName, 3600);
    // Never fall back to the stored URL: it is untrusted input.
    if (error) throw error;
    if (!data?.signedUrl) throw new Error("Signed URL tidak tersedia");
    return { url: data.signedUrl, isImage: IMAGE_EXT.test(objectName) };
  }

  return untrusted(legacyUrl || path);
}
