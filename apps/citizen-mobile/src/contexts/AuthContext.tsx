
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from "react";

import {
  AuthResult,
  AuthUser,
  getMe,
  login as apiLogin,
  register as apiRegister,
  RegisterInput,
} from "../services/auth";

import {
  clearToken,
  getToken,
  saveToken,
} from "../services/tokenStorage";

import { setUnauthorizedHandler } from "../services/http";

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: RegisterInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);

  // Convert /users/me response into the authenticated user object.
  const mapUser = useCallback(
    (me: Awaited<ReturnType<typeof getMe>>): AuthUser => ({
      id: me.id,
      email: me.email,
      role: me.role,
      fullName: me.profile?.fullName ?? null,
      areaName: me.profile?.area?.name ?? null,
      areaId: me.profile?.area?.id ?? null,
    }),
    [],
  );

  // Refresh authenticated user information from the backend.
  const refreshUser = useCallback(async () => {
    const me = await getMe();
    setUser(mapUser(me));
  }, [mapUser]);

  const signOut = useCallback(async () => {
    await clearToken();
    setUser(null);
  }, []);

  // Validate saved token and restore authenticated user.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const token = await getToken();

        if (!token) {
          return;
        }

        const me = await getMe();

        if (!cancelled) {
          setUser(mapUser(me));
        }
      } catch {
        await clearToken();
      } finally {
        if (!cancelled) {
          setInitializing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mapUser]);

  // Handle unauthorized API responses.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });

    return () => setUnauthorizedHandler(null);
  }, []);

  const applyAuthResult = useCallback(
    async (result: AuthResult) => {
      await saveToken(result.token);
      await refreshUser();
    },
    [refreshUser],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      setLoading(true);

      try {
        const result = await apiLogin(email, password);
        await applyAuthResult(result);
      } finally {
        setLoading(false);
      }
    },
    [applyAuthResult],
  );

  const signUp = useCallback(async (input: RegisterInput) => {
    setLoading(true);

    try {
      // User must sign in after registration.
      await apiRegister(input);
    } finally {
      setLoading(false);
    }
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      initializing,
      signIn,
      signUp,
      signOut,
      refreshUser,
    }),
    [
      user,
      loading,
      initializing,
      signIn,
      signUp,
      signOut,
      refreshUser,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);

  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }

  return ctx;
}
