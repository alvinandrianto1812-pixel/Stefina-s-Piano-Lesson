import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { getRecoveryUser, endRecovery } from "../lib/passwordRecovery";

// Same minimum as sign-up, where Supabase Auth enforces it on the server
// (minimum_password_length). If the server asks for more, its message is shown.
const MIN_LENGTH = 6;

export default function ResetPassword() {
  // checking | invalid | ready | done | doneStillLoggedIn
  const [status, setStatus] = useState("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getRecoveryUser().then((user) => {
      if (!active) return;
      setEmail(user?.email ?? "");
      setStatus(user ? "ready" : "invalid");
    });
    return () => {
      active = false;
    };
  }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (password.length < MIN_LENGTH) {
      setError(`Use at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      // Asked again here: another tab may have logged in as someone else, and
      // the change would then apply to that account.
      if (!(await getRecoveryUser())) {
        setStatus("invalid");
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        if (updateError.name === "AuthSessionMissingError") setStatus("invalid");
        else setError(updateError.message || "Your password could not be changed. Please try again.");
        return;
      }
      endRecovery();
      // Ends every session of this account, so anyone else who was logged in
      // has to use the new password too. If that fails, the password is changed
      // all the same but this device keeps its session.
      const { error: signOutError } = await supabase.auth
        .signOut()
        .catch((err) => ({ error: err }));
      setStatus(signOutError ? "doneStillLoggedIn" : "done");
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="brand-page min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[rgba(232,224,204,.9)] bg-white shadow-[0_12px_24px_rgba(16,24,40,.08)] overflow-hidden">
        <div className="h-28 flex items-center justify-center bg-gradient-to-tr from-[#272925] via-[#50553C] to-[#D1A799]">
          <img
            src="/brand/gurunada_final_light-03.png"
            alt="Gurunada"
            className="h-8 md:h-10 w-auto select-none"
            draggable={false}
          />
        </div>

        <div className="p-6">
          {status === "checking" && (
            <p className="text-slate-600" role="status">
              Checking your reset link...
            </p>
          )}

          {status === "invalid" && (
            <>
              <h1 className="text-2xl mb-1">This link cannot be used</h1>
              <p className="text-slate-600 mb-6">
                You need a valid password reset link to open this page. A link
                works only once and for a limited time, so yours may have
                expired or already been used. To get a new one, enter your email
                on the log in page and choose &quot;Forget Password?&quot;.
              </p>
              <Link to="/auth" className="btn-brand w-full">
                Go to Log In
              </Link>
            </>
          )}

          {status === "ready" && (
            <>
              <h1 className="text-2xl mb-1">Set a new password</h1>
              <p className="text-slate-600 mb-6">
                Choose a new password, then log in with it.
              </p>
              <form onSubmit={onSubmit} className="space-y-4">
                <label className="block">
                  <span className="text-sm text-slate-700">Account</span>
                  <input
                    type="email"
                    value={email}
                    autoComplete="username"
                    readOnly
                    className="field mt-1 text-slate-500"
                  />
                </label>
                <label className="block">
                  <span className="text-sm text-slate-700">
                    New password (at least {MIN_LENGTH} characters)
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    className="field mt-1"
                  />
                </label>
                <label className="block">
                  <span className="text-sm text-slate-700">
                    Repeat new password
                  </span>
                  <input
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    autoComplete="new-password"
                    required
                    className="field mt-1"
                  />
                </label>
                {error && (
                  <p role="alert" className="text-sm text-red-700">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-brand w-full"
                >
                  {saving ? "Saving..." : "Save New Password"}
                </button>
              </form>
            </>
          )}

          {status === "done" && (
            <>
              <h1 className="text-2xl mb-1">Password changed</h1>
              <p className="text-slate-600 mb-6" role="status">
                You can now log in with your new password.
              </p>
              <Link to="/auth" className="btn-brand w-full">
                Log In
              </Link>
            </>
          )}

          {status === "doneStillLoggedIn" && (
            <>
              <h1 className="text-2xl mb-1">Password changed</h1>
              <p className="text-slate-600 mb-6" role="status">
                Your password was changed, but this device is still logged in.
                Log out, then log in with your new password.
              </p>
              <Link to="/logout" className="btn-brand w-full">
                Log Out
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
