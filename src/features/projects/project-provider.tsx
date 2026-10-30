import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, json } from "@/api";
import type { Project } from "@/types";
import { useAuth } from "@/features/auth/auth-provider";
type Projects = {
  project: Project | null;
  busy: boolean;
  error: string;
  load: () => Promise<void>;
  save: (name: string) => Promise<void>;
  upload: (files: File[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
  create: () => Promise<void>;
};
const Context = createContext<Projects | null>(null);
export function ProjectProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth(),
    [project, setProject] = useState<Project | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    operation = useRef(false);
  const key = "checkpoint.project.v2:" + user!.id;
  const initial = useRef<Promise<Project> | null>(null);
  function remember(p: Project) {
    localStorage.setItem(key, p.id);
    setProject(p);
  }
  async function run(action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      operation.current = false;
    }
  }
  async function load() {
    await run(async () => {
      if (!initial.current)
        initial.current = (async () => {
          const id = localStorage.getItem(key);
          if (id) {
            try {
              return await api<Project>("/projects/" + id);
            } catch (e) {
              if (!(e instanceof ApiError) || e.status !== 404) throw e;
            }
          }
          const projects = await api<Project[]>("/projects");
          return projects[0] ?? (await api<Project>("/projects", json({})));
        })().catch((e) => {
          initial.current = null;
          throw e;
        });
      remember(await initial.current);
    });
  }
  useEffect(() => {
    void load();
  }, []);
  async function save(name: string) {
    if (!project) return;
    await run(async () =>
      remember(
        await api<Project>(
          "/projects/" + project.id,
          json(
            { name, brief: project.brief, requirements: project.requirements },
            "PUT",
          ),
        ),
      ),
    );
  }
  async function create() {
    await run(async () => {
      const p = await api<Project>("/projects", json({}));
      initial.current = Promise.resolve(p);
      remember(p);
    });
  }
  async function upload(files: File[]) {
    if (!project) return;
    await run(async () => {
      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        remember(
          await api<Project>(`/projects/${project.id}/documents`, {
            method: "POST",
            body: form,
          }),
        );
      }
    });
  }
  async function remove(id: string) {
    if (!project) return;
    await run(async () =>
      remember(
        await api<Project>(`/projects/${project.id}/documents/${id}`, {
          method: "DELETE",
        }),
      ),
    );
  }
  return (
    <Context.Provider
      value={{ project, busy, error, load, save, upload, remove, create }}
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
