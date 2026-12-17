import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { supabase } from "../lib/supabaseClient";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  // Kept with its owner's id, so one user's role is never applied to another.
  const [roleRecord, setRoleRecord] = useState(null); // { userId, role }
  const [loading, setLoading] = useState(true);
  const [roleLoading, setRoleLoading] = useState(true);
  const resolvedRef = useRef(false);
  const roleRequestRef = useRef(0);

  // Fetch role dari DB - dipanggil sekali per session
  const fetchRole = async (user) => {
    const request = ++roleRequestRef.current;
    if (!user) {
      setRoleRecord(null);
      setRoleLoading(false);
      return;
    }
    const { data, error } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    // A newer request or a sign-out replaced this one.
    if (request !== roleRequestRef.current) return;
    // On error keep the record: it still counts only for the same user.
    if (!error) setRoleRecord({ userId: user.id, role: data?.role ?? null });
    setRoleLoading(false);
  };

  const resolve = (sess) => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    setSession(sess);
    setLoading(false);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: sess } }) => {
      resolve(sess);
      fetchRole(sess?.user ?? null);
    });

    const fallback = setTimeout(() => {
      console.warn("[AuthProvider] getSession timeout – treating as guest");
      resolve(null);
    }, 4000);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, sess) => {
      clearTimeout(fallback);
      resolve(sess);
      setSession(sess);
      fetchRole(sess?.user ?? null); // ← update role saat login/logout
    });

    return () => {
      clearTimeout(fallback);
      subscription.unsubscribe();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const role =
    session && roleRecord?.userId === session.user.id ? roleRecord.role : null;

  const value = {
    session,
    user: session?.user ?? null,
    role,
    roleLoading,
    signOut: () => supabase.auth.signOut(),

    // ✅ TAMBAHAN: helper cek role (biar tidak perlu import useAuth + manual compare)
    isOwner: role === "owner",
    isAdmin: role === "admin" || role === "owner",
    isTeacher: role === "teacher",
    isStudent: role === "student",
    isPending: role === "user",
  };
  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F8F6ED",
        }}
      >
        <p
          style={{
            color: "#94A3B8",
            fontSize: "14px",
            fontFamily: "system-ui",
          }}
        >
          Memuat sesi…
        </p>
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

// Tambahkan setelah fungsi useAuth() yang sudah ada
export function useRole() {
  const { role, roleLoading, isOwner, isAdmin, isTeacher, isStudent, isPending } = useAuth();
  return { role, roleLoading, isOwner, isAdmin, isTeacher, isStudent, isPending };
}
