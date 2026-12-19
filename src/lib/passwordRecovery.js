// Tells the reset page whether this tab was opened from a password reset email.
// main.jsx loads this at startup: Supabase removes the tokens from the URL once
// it has checked them, so reading the hash any later would miss a valid link.
import { supabase } from "./supabaseClient";

const RESET_PATH = "/reset-password";
const STORAGE_KEY = "passwordRecoveryUser";

const hash = new URLSearchParams(window.location.hash.slice(1));
let openedFromLink =
  hash.get("type") === "recovery" && hash.has("access_token");

// Supabase sends people to the Site URL when the reset page is not on its
// redirect allow list, and for reset emails sent from its dashboard. They would
// be signed in there without ever being asked for a new password.
if (openedFromLink && window.location.pathname !== RESET_PATH) {
  window.history.replaceState(null, "", RESET_PATH + window.location.hash);
}

// Kept for this tab only, so a reload does not waste the one-time link.
let recoveryUserId = null;
try {
  recoveryUserId = sessionStorage.getItem(STORAGE_KEY);
} catch {
  // Storage blocked: the copy in memory still works until a reload.
}

function remember(userId) {
  recoveryUserId = userId;
  try {
    if (userId) sessionStorage.setItem(STORAGE_KEY, userId);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked, see above.
  }
}

// The user whose password may be set, or null. A normal session is not enough,
// and neither is a session that another tab has since switched to someone else.
export async function getRecoveryUser() {
  // Waits for Supabase to check the link.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  // Only the link's own session counts: after some link errors Supabase keeps
  // the session that was already there.
  if (openedFromLink && session?.access_token === hash.get("access_token")) {
    remember(session.user.id);
  }
  openedFromLink = false;
  return session && session.user.id === recoveryUserId ? session.user : null;
}

export function endRecovery() {
  remember(null);
}

// A reset that was opened but not finished must not outlive the login.
supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") endRecovery();
});
