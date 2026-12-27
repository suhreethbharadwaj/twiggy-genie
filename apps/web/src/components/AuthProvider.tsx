"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  authApi,
  getStoredToken,
  profileApi,
  setRememberedIdentifier,
  setStoredToken,
  type ProfileData,
  type UserSummary
} from "@/lib/api";

interface AuthContextValue {
  token: string | null;
  user: UserSummary | null;
  profile: ProfileData | null;
  loading: boolean;
  login: (identifier: string, password: string, remember?: boolean) => Promise<void>;
  register: (name: string, email: string, password: string, phone?: string) => Promise<void>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const existing = getStoredToken();
    if (!existing) {
      setLoading(false);
      return;
    }

    authApi
      .me(existing)
      .then((data) => {
        setToken(existing);
        setUser({
          id: data.id,
          email: data.email,
          phone: data.phone ?? null,
          phoneVerifiedAt: data.phoneVerifiedAt ?? null,
          name: data.name
        });
        setProfile(data.profile ?? null);
      })
      .catch(() => {
        setStoredToken(null);
        setToken(null);
        setUser(null);
        setProfile(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (identifier: string, password: string, remember = true) => {
    const data = await authApi.login({ identifier, password });
    setStoredToken(data.token);
    if (remember) {
      setRememberedIdentifier(identifier);
    } else {
      setRememberedIdentifier(null);
    }
    setToken(data.token);
    setUser(data.user);
    setProfile(data.profile);
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string, phone?: string) => {
      const data = await authApi.register({
        name,
        email,
        password,
        ...(phone ? { phone } : {})
      });
      setStoredToken(data.token);
      setRememberedIdentifier(phone ?? email);
      setToken(data.token);
      setUser(data.user);
      setProfile(data.profile);
    },
    []
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!getStoredToken()) {
      return;
    }
    const latest = await profileApi.get();
    setProfile(latest);
  }, []);

  return (
    <AuthContext.Provider
      value={{ token, user, profile, loading, login, register, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return ctx;
}
