import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, json } from "@/api";
export type User = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "member" | "client_admin" | "client_user" | "supplier" | "subcontractor" | "lite_user";
  lite_access: boolean;
  is_active: boolean;
  tools: ("configurator" | "pallet" | "chat" | "analysis" | "catalog")[];
  /** The administrator who opened the client area as this person. */
  opened_by?: string;
};
export const isStaff = (user: User) => user.role === "admin" || user.role === "member";
type Auth = {
  user: User | null;
  loading: boolean;
  setupRequired: boolean;
  setupEnabled: boolean;
  mailEnabled: boolean;
  error: string;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  setup: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (name: string) => Promise<void>;
};
const Context = createContext<Auth | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [setupRequired, setSetup] = useState(false),
    [setupEnabled, setSetupEnabled] = useState(true),
    [mailEnabled, setMailEnabled] = useState(false),
    [error, setError] = useState("");
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const status = await api<{
        setup_required: boolean;
        setup_enabled: boolean;
        mail_enabled: boolean;
      }>("/auth/status");
      setSetup(status.setup_required);
      setSetupEnabled(status.setup_enabled);
      setMailEnabled(status.mail_enabled);
      try {
        setUser(await api<User>("/auth/me"));
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) setUser(null);
        else throw e;
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
    const expired = () => setUser(null);
    window.addEventListener("auth:expired", expired);
    return () => window.removeEventListener("auth:expired", expired);
  }, []);
  async function signIn(email: string, password: string) {
    setUser(await api<User>("/auth/login", json({ email, password })));
    setSetup(false);
  }
  async function setup(name: string, email: string, password: string) {
    const created = await api<User>(
      "/auth/setup",
      json({ name, email, password }),
    );
    const legacyId = localStorage.getItem("checkpoint.project.v1");
    if (legacyId) {
      localStorage.setItem("checkpoint.project.v2:" + created.id, legacyId);
      const config = localStorage.getItem("checkpoint.automation.v1");
      if (config)
        localStorage.setItem(
          `checkpoint.automation.v2:${created.id}:${legacyId}`,
          config,
        );
    }
    const pallet = localStorage.getItem("checkpoint.pallet.v2");
    if (pallet)
      localStorage.setItem("checkpoint.pallet.v3:" + created.id, pallet);
    setUser(created);
    setSetup(false);
  }
  async function updateProfile(name: string) {
    setUser(await api<User>("/auth/me", json({ name }, "PATCH")));
  }
  async function signOut() {
    await api("/auth/logout", json({}));
    setUser(null);
  }
  return (
    <Context.Provider
      value={{
        user,
        loading,
        setupRequired,
        setupEnabled,
        mailEnabled,
        error,
        refresh,
        signIn,
        setup,
        signOut,
        updateProfile,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("AuthProvider is missing");
  return value;
}
