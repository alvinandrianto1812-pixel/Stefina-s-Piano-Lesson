// src/lib/waLinks.js
// ─── WhatsApp number ────────────────────────────────────────
export const WA_NUMBER = '6287848441575';

// ─── Template: General question ─────────────────────────────
const GENERAL_MSG = `Hello Guru Nada, I have a question.`;

// ─── Exported links ──────────────────────────────────────────
export const WA_GENERAL = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(GENERAL_MSG)}`;
