// src/lib/waLinks.js
// ─── WhatsApp number ────────────────────────────────────────
export const WA_NUMBER = '62818359580';

// ─── Template: General question ─────────────────────────────
const GENERAL_MSG = `Hello Gurunada, I have a question.`;

// ─── Template: Register a sibling ───────────────────────────
const SIBLING_MSG = `Hello Gurunada, I am a current student and would like to register a sibling.`;

// ─── Exported links ──────────────────────────────────────────
export const WA_GENERAL = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(GENERAL_MSG)}`;
export const WA_SIBLING = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(SIBLING_MSG)}`;
