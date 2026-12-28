import { useLocation, useNavigate } from "react-router";
import { flushSync } from "react-dom";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, json } from "@/api";
import type { Project, ZohoSelection } from "@/types";
import { useAuth } from "@/features/auth/auth-provider";
type Tool = "configurator" | "pallet" | "warehouse" | "warehouse_budget" | "system_configurator";
type Projects = {
  project: Project | null;
  projects: Project[];
  busy: boolean;
  error: string;
  saveStatus: string;
  load: () => Promise<void>;
  refreshList: () => Promise<void>;
  select: (id: string) => Promise<void>;
  save: (name: string) => Promise<void>;
  renameWorkspace: (id: string, name: string) => Promise<void>;
  deleteWorkspace: (id: string) => Promise<void>;
  create: (name?: string, zoho?: ZohoSelection) => Promise<Project>;
  upload: (files: File[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
  updateTool: (tool: Tool, settings: any) => void;
  flush: () => Promise<void>;
  toolEpoch: number;
  refreshActiveTool: () => Promise<void>;
  share: (email: string) => Promise<void>;
  unshare: (id: string) => Promise<void>;
};
const Context = createContext<Projects | null>(null);
export function ProjectProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation(),
    navigate = useNavigate();
  const routeId = location.pathname.match(
    /^\/workspaces\/([^/]+)\/(?:configurator|system-configurator|pallet-calculator|data-analysis)$/,
  )?.[1];
  const [project, setProject] = useState<Project | null>(null),
    [projects, setProjects] = useState<Project[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saveStatus, setSaveStatus] = useState("All changes saved");
  const [toolEpoch, setToolEpoch] = useState(0);
  const current = useRef<Project | null>(null),
    pending = useRef<Partial<Record<Tool, any>>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    saving = useRef<Promise<void> | null>(null);
  const key = "checkpoint.project.v2:" + user!.id;
  const initialized = useRef(false);
  const routeAttempt = useRef<string | null>(null);
  const selectingRoute = useRef<string | null>(null);
  function remember(p: Project) {
    p = { ...p, tool_settings: { ...p.tool_settings, ...pending.current } };
    current.current = p;
    setProject(p);
    try {
      localStorage.setItem(key, p.id);
    } catch {
      /* Server persistence remains available without browser storage. */
    }
    setProjects((list) =>
      list.some((v) => v.id === p.id)
        ? list.map((v) => (v.id === p.id ? p : v))
        : [p, ...list],
    );
  }
  async function flush(): Promise<void> {
    clearTimeout(timer.current);
    if (saving.current) {
      await saving.current;
      if (Object.keys(pending.current).length) return flush();
      return;
    }
    const work = async () => {
      while (Object.keys(pending.current).length && current.current) {
        const tool = Object.keys(pending.current)[0] as Tool,
          settings = pending.current[tool],
          p = current.current;
        setSaveStatus("Saving...");
        try {
          const saved = await api<Project>(
            `/projects/${p.id}/tools/${tool}`,
            json({ settings, revision: p.revision }, "PUT"),
          );
          if (pending.current[tool] === settings) delete pending.current[tool];
          remember(saved);
        } catch (e) {
          setError((e as Error).message);
          setSaveStatus("Changes not saved");
          throw e;
        }
      }
      setSaveStatus("All changes saved");
      setError("");
    };
    saving.current = work();
    try {
      await saving.current;
    } finally {
      saving.current = null;
    }
  }
  function updateTool(tool: Tool, settings: any) {
    if (
      JSON.stringify(current.current?.tool_settings[tool]) ===
        JSON.stringify(settings) &&
      !pending.current[tool]
    )
      return;
    pending.current[tool] = settings;
    if (current.current) {
      current.current = {
        ...current.current,
        tool_settings: { ...current.current.tool_settings, [tool]: settings },
      };
      setProject(current.current);
    }
    setSaveStatus("Unsaved changes");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush().catch(() => {}), 500);
  }
  async function refreshActiveTool() {
    if (Object.keys(pending.current).length || saving.current)
      throw new Error(
        "The assistant updated the project, but local edits are pending. Save or reload before continuing.",
      );
    const id = current.current?.id;
    if (!id) return;
    const saved = await api<Project>(`/projects/${id}`);
    if (current.current?.id !== id) return;
    if (Object.keys(pending.current).length || saving.current)
      throw new Error(
        "Local edits started during refresh. Reload to review the assistant's changes.",
      );
    flushSync(() => {
      remember(saved);
      setToolEpoch((value) => value + 1);
    });
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await flush();
      await action();
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function refreshList() {
    setProjects(await api<Project[]>("/projects"));
  }
  async function load() {
    setBusy(true);
    setError("");
    try {
      const list = await api<Project[]>("/projects");
      setProjects(list);
      const id = routeId ?? localStorage.getItem(key);
      const chosen =
        list.find((p) => p.id === id) ?? (routeId ? undefined : list[0]);
      if (routeId && !chosen)
        throw new Error("Project not found or access denied.");
      if (!chosen) {
        current.current = null;
        setProject(null);
        return;
      }
      const legacy = localStorage.getItem("checkpoint.pallet.v3:" + user!.id),
        marker = "checkpoint.pallet.migrated:" + user!.id;
      if (
        chosen.owner_id === user!.id &&
        !chosen.tool_settings.pallet &&
        legacy &&
        !localStorage.getItem(marker)
      ) {
        const target = `checkpoint.pallet.v4:${user!.id}:${chosen.id}`;
        if (!localStorage.getItem(target)) localStorage.setItem(target, legacy);
        localStorage.setItem(marker, chosen.id);
      }
      remember(chosen);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      void load();
    }
    const before = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("beforeunload", before);
    };
  }, []);
  useEffect(() => {
    const tool = location.pathname.match(
      /(?:^|\/)(configurator|system-configurator|pallet-calculator|data-analysis)$/,
    )?.[1];
    if (!tool || !project) return;
    if (selectingRoute.current) {
      if (
        routeId !== selectingRoute.current ||
        project.id !== selectingRoute.current
      )
        return;
      selectingRoute.current = null;
    }
    if (!routeId)
      navigate(`/workspaces/${project.id}/${tool}`, { replace: true });
    else if (routeId === project.id) routeAttempt.current = null;
    else if (!busy && routeAttempt.current !== routeId) {
      routeAttempt.current = routeId;
      void select(routeId, false).catch(() => {});
    }
  }, [location.pathname, project?.id, busy]);
  async function select(id: string, updateRoute = true) {
    const tool = location.pathname.match(
      /(?:^|\/)(configurator|system-configurator|pallet-calculator|data-analysis)$/,
    )?.[1];
    // Ignore the previous route until both the URL and workspace have switched.
    if (updateRoute && tool) selectingRoute.current = id;
    try {
      await run(async () => {
        remember(await api<Project>("/projects/" + id));
        if (updateRoute && tool) await navigate(`/workspaces/${id}/${tool}`);
      });
    } catch (e) {
      if (updateRoute) selectingRoute.current = null;
      throw e;
    }
  }
  async function create(name = "Untitled project", zoho?: ZohoSelection) {
    let created: Project | undefined;
    await run(async () => {
      created = await api<Project>(
        "/projects",
        json({ name, ...(zoho ? { zoho } : {}) }),
      );
      remember(created);
    });
    return created!;
  }
  async function renameWorkspace(id: string, name: string) {
    await run(async () => {
      const updated = await api<Project>(
        "/projects/" + id,
        json({ name }, "PATCH"),
      );
      if (current.current?.id === id) remember(updated);
      else setProjects((list) => list.map((p) => (p.id === id ? updated : p)));
    });
  }
  async function deleteWorkspace(id: string) {
    await run(async () => {
      await api<void>("/projects/" + id, { method: "DELETE" });
      const list = await api<Project[]>("/projects");
      setProjects(list);
      if (current.current?.id === id) {
        if (list.length) remember(list[0]);
        else {
          current.current = null;
          setProject(null);
          localStorage.removeItem(key);
        }
      }
    });
  }
  async function save(name: string) {
    await run(async () =>
      remember(
        await api<Project>(
          "/projects/" + current.current!.id,
          json({ name }, "PATCH"),
        ),
      ),
    );
  }
  async function upload(files: File[]) {
    await run(async () => {
      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        remember(
          await api<Project>(`/projects/${current.current!.id}/documents`, {
            method: "POST",
            body: form,
          }),
        );
      }
    });
  }
  async function remove(id: string) {
    await run(async () =>
      remember(
        await api<Project>(`/projects/${current.current!.id}/documents/${id}`, {
          method: "DELETE",
        }),
      ),
    );
  }
  async function share(email: string) {
    await run(async () =>
      remember(
        await api<Project>(
          `/projects/${current.current!.id}/members`,
          json({ email }),
        ),
      ),
    );
  }
  async function unshare(id: string) {
    await run(async () =>
      remember(
        await api<Project>(`/projects/${current.current!.id}/members/${id}`, {
          method: "DELETE",
        }),
      ),
    );
  }
  return (
    <Context.Provider
      value={{
        project,
        projects,
        busy,
        error,
        saveStatus,
        load,
        refreshList,
        select,
        save,
        renameWorkspace,
        deleteWorkspace,
        create,
        upload,
        remove,
        updateTool,
        flush,
        toolEpoch,
        refreshActiveTool,
        share,
        unshare,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useProject() {
  const value = useContext(Context);
  if (!value) throw new Error("ProjectProvider is missing");
  return value;
}
