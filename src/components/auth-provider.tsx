import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type AppRole = Database["public"]["Enums"]["app_role"];

type AuthContextValue = {
  user: User | null;
  profile: Profile | null;
  role: AppRole | null;
  loading: boolean;
  refreshAccount: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeUserId = useRef<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAccount = useCallback(async (userId: string) => {
    const [profileResult, rolesResult] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId).limit(1),
    ]);

    if (activeUserId.current !== userId) return;
    setProfile(profileResult.error ? null : profileResult.data);
    setRole(rolesResult.error ? null : (rolesResult.data?.[0]?.role ?? null));
    setLoading(false);
  }, []);

  const refreshAccount = useCallback(async () => {
    const { data, error } = await supabase.auth.getUser();
    const nextUser = error ? null : data.user;
    activeUserId.current = nextUser?.id ?? null;
    setUser(nextUser);

    if (!nextUser) {
      setProfile(null);
      setRole(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    await loadAccount(nextUser.id);
  }, [loadAccount]);

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;

      const nextUser = session?.user ?? null;
      activeUserId.current = nextUser?.id ?? null;
      setUser(nextUser);

      if (!nextUser) {
        setProfile(null);
        setRole(null);
        setLoading(false);
      } else {
        setLoading(true);
        void loadAccount(nextUser.id);
      }

      router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });

    void supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      const initialUser = error ? null : data.user;
      activeUserId.current = initialUser?.id ?? null;
      setUser(initialUser);
      if (initialUser) {
        setLoading(true);
        void loadAccount(initialUser.id);
      } else {
        setProfile(null);
        setRole(null);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadAccount, queryClient, router]);

  const signOut = useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, [queryClient]);

  const value = useMemo(
    () => ({ user, profile, role, loading, refreshAccount, signOut }),
    [user, profile, role, loading, refreshAccount, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthState(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuthState must be used within AuthProvider");
  return value;
}