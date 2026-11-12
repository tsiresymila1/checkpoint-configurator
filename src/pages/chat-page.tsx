import ToolsDialog from "@/features/chat/tools-dialog";
import WorkspaceLoader from "@/components/workspace-loader";
import type { ToolUiAction } from "@/features/chat/tool-interaction";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
  ArrowUp,
  Square,
  Plus,
  Search,
  MessageSquare,
  Pencil,
  Trash2,
  Paperclip,
  X,
  History,
  Plug,
  Download,
  File,
  ArrowDown,
  ShieldCheck,
} from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAuth } from "@/features/auth/auth-provider";
import MessageView from "@/features/chat/message";
import {
  ModelConnectionSelect,
  ComposerModelSelect,
} from "@/features/chat/model-selectors";
import { saveText } from "@/features/chat/artifact";
import { UsageLimits } from "@/features/chat/usage-limits";
import { readChatStream } from "@/features/chat/stream";
import type {
  Attachment,
  ChatConfig,
  Connection,
  Detail,
  Message,
  Thread,
  ToolCall,
} from "@/features/chat/types";
import "@/features/chat/chat.css";

function normalize(detail: Detail) {
  return {
    ...detail,
    messages: detail.messages.map((m) => ({
      ...m,
      calls: detail.calls.filter((c) => c.message_id === m.id),
    })),
  };
}
export type ToolChatScope = {
  workspace_id: string;
  workspace_tool: "pallet" | "warehouse" | "configurator" | "analysis";
};
export default function ChatPage({
  scope,
  beforeSend,
  onToolApplied,
  onUiAction,
}: {
  scope?: ToolChatScope;
  beforeSend?: () => Promise<void>;
  onToolApplied?: () => Promise<void>;
  onUiAction?: (
    action: ToolUiAction,
  ) => Record<string, unknown> | Promise<Record<string, unknown>>;
} = {}) {
  const [toolConversation, setToolConversation] = useState<string | null>(null);
  const { user } = useAuth(),
    [params, updateParams] = useSearchParams(),
    selected = scope ? toolConversation : params.get("conversation");
  const setParams = (values: { conversation?: string }) =>
    scope
      ? setToolConversation(values.conversation ?? null)
      : updateParams(values);
  const [config, setConfig] = useState<ChatConfig | null>(null),
    [threads, setThreads] = useState<Thread[]>([]),
    [next, setNext] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const [draft, setDraft] = useState(""),
    [files, setFiles] = useState<Attachment[]>([]),
    [uploading, setUploading] = useState(false),
    [streaming, setStreaming] = useState(false),
    [model, setModel] = useState("");
  const [query, setQuery] = useState(""),
    [historyOpen, setHistoryOpen] = useState(false),
    [toolsOpen, setToolsOpen] = useState(false),
    [connections, setConnections] = useState<Connection[] | null>(null),
    [toolQuery, setToolQuery] = useState(""),
    [toolsBusy, setToolsBusy] = useState(false);
  const [editing, setEditing] = useState<Thread | null>(null),
    [title, setTitle] = useState(""),
    [deleting, setDeleting] = useState<Thread | null>(null),
    [actionBusy, setActionBusy] = useState(false),
    [fresh, setFresh] = useState(false),
    [atBottom, setAtBottom] = useState(true),
    [dragging, setDragging] = useState(false);
  const cache = useRef(new Map<string, Detail>()),
    abort = useRef<AbortController | null>(null),
    generation = useRef<string | null>(null),
    active = useRef(selected),
    composer = useRef<HTMLTextAreaElement>(null),
    fileInput = useRef<HTMLInputElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    stick = useRef(true);
  active.current = selected;
  const modelReady = config?.model_options
    ? config.model_options.some((value) => value.value === model && value.ready)
    : config?.ai_ready;
  const latestDetail = useRef(detail);
  const toolRefresh = useRef<Promise<void>>(Promise.resolve());
  latestDetail.current = detail;
  const loadThreads = useCallback(
    async (older?: number) => {
      const result = await api<{ items: Thread[]; next: number | null }>(
        `/chat/threads?${new URLSearchParams({ ...scope, ...(query ? { q: query } : {}), ...(older ? { before: String(older) } : {}) })}`,
      );
      setThreads((v) => (older ? [...v, ...result.items] : result.items));
      setNext(result.next);
    },
    [query, scope?.workspace_id, scope?.workspace_tool],
  );
  useEffect(() => {
    void api<ChatConfig>("/chat/config")
      .then((c) => {
        setConfig(c);
        setModel((current) =>
          c.models.includes(current) ? current : c.default_model,
        );
      })
      .catch((e) => setError(e.message));
    return () => abort.current?.abort();
  }, []);
  useEffect(() => {
    const timer = setTimeout(
      () => void loadThreads().catch((e) => setError(e.message)),
      200,
    );
    return () => clearTimeout(timer);
  }, [loadThreads]);
  useEffect(() => {
    setHistoryOpen(false);
    setError("");
    if (generation.current === selected) return;
    if (!selected) {
      setDetail(null);
      setModel((current) => current || config?.default_model || "");
      return;
    }
    const id = selected,
      controller = new AbortController();
    if (cache.current.has(id)) setDetail(cache.current.get(id)!);
    else {
      setDetail(null);
      setLoading(true);
    }
    void api<Detail>(`/chat/threads/${id}`, { signal: controller.signal })
      .then((d) => {
        const value = normalize(d);
        cache.current.set(id, value);
        setDetail(value);
        setModel(d.thread.model);
        stick.current = true;
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [selected]);
  useEffect(() => {
    if (stick.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [detail?.messages]);
  useEffect(() => {
    const node = composer.current;
    if (node) {
      node.style.height = "auto";
      node.style.height = Math.min(node.scrollHeight, 180) + "px";
    }
  }, [draft]);
  const change = useCallback(
    (update: (value: Detail) => Detail) =>
      setDetail((d) => (d ? update(d) : d)),
    [],
  );
  function newChat() {
    if (streaming) return;
    setParams({});
    setDetail(null);
    setDraft("");
    setError("");
    composer.current?.focus();
  }
  async function refreshDetail(id: string) {
    const value = normalize(await api<Detail>(`/chat/threads/${id}`));
    cache.current.set(id, value);
    if (active.current === id) setDetail(value);
  }
  async function run(
    id: string,
    path: string,
    body: unknown,
    assistantId: string,
    initialText = "",
  ) {
    const controller = new AbortController();
    abort.current = controller;
    generation.current = id;
    setStreaming(true);
    setError("");
    stick.current = true;
    let content = initialText,
      lastFlush = 0,
      currentId = assistantId;
    const flush = () =>
      change((d) => ({
        ...d,
        messages: d.messages.map((m) =>
          m.id === currentId ? { ...m, content } : m,
        ),
      }));
    try {
      await beforeSend?.();
      const response = await fetch(`/api/chat/threads/${id}/${path}`, {
        ...json(body),
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "checkpoint",
        },
        credentials: "same-origin",
        signal: controller.signal,
      });
      if (response.ok && path === "messages") {
        setDraft("");
        setFiles([]);
      }
      await readChatStream(response, (event) => {
        if (active.current !== id) return;
        if (event.type === "start") {
          const old = currentId;
          currentId = event.message_id;
          change((d) => ({
            ...d,
            thread: { ...d.thread, state: "running" },
            messages: d.messages.map((m) =>
              m.id === old ? { ...m, id: currentId, status: "streaming" } : m,
            ),
          }));
        } else if (event.type === "delta") {
          content += event.text;
          if (performance.now() - lastFlush > 70) {
            flush();
            lastFlush = performance.now();
          }
        } else if (event.type === "ui_action") {
          void (async () => {
            let result;
            try {
              if (
                !onUiAction ||
                !scope ||
                event.workspace_id !== scope.workspace_id ||
                event.workspace_tool !== scope.workspace_tool
              )
                throw new Error(
                  "Open this project's floating tool chat to control its interface.",
                );
              await toolRefresh.current;
              const data = await onUiAction(event.arguments as ToolUiAction);
              result = { ok: true, data };
            } catch (e) {
              result = { ok: false, message: (e as Error).message };
            }
            await api(
              `/chat/threads/${id}/ui-actions/${event.call_id}`,
              json(result),
            );
          })().catch((e) => setError(e.message));
        } else if (event.type === "tool" || event.type === "approval") {
          flush();
          const call = { ...event.call, cached: event.cached } as ToolCall;
          if (
            call.server === "workspace" &&
            call.tool === "update_active_tool" &&
            call.status === "complete"
          ) {
            toolRefresh.current = onToolApplied?.() ?? Promise.resolve();
            void toolRefresh.current.catch((e) => setError(e.message));
          }
          change((d) => ({
            ...d,
            thread: {
              ...d.thread,
              state: event.type === "approval" ? "approval" : "running",
            },
            messages: d.messages.map((m) =>
              m.id === call.message_id
                ? {
                    ...m,
                    status: event.type === "approval" ? "approval" : m.status,
                    calls: [
                      ...(m.calls || []).filter((c) => c.id !== call.id),
                      call,
                    ],
                  }
                : m,
            ),
          }));
        } else if (event.type === "done") {
          flush();
          change((d) => ({
            ...d,
            thread: { ...d.thread, state: "idle" },
            messages: d.messages.map((m) =>
              m.id === currentId
                ? { ...m, status: "complete", usage: event.usage }
                : m,
            ),
          }));
        } else if (event.type === "memory") {
          change((d) => ({
            ...d,
            messages: d.messages.map((m) =>
              m.id === currentId
                ? {
                    ...m,
                    events: [
                      ...m.events,
                      { type: "memory", message: event.message },
                    ],
                  }
                : m,
            ),
          }));
        } else if (event.type === "error") {
          flush();
          setError(event.message);
        }
      });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      flush();
      abort.current = null;
      generation.current = null;
      setStreaming(false);
      await Promise.allSettled([refreshDetail(id), loadThreads()]);
    }
  }
  async function send() {
    if (
      streaming ||
      uploading ||
      !modelReady ||
      (!draft.trim() && !files.length)
    )
      return;
    try {
      await beforeSend?.();
      let current = detail;
      if (!current) {
        const thread = await api<Thread>(
          "/chat/threads",
          json({ model, ...scope }),
        );
        current = { thread, messages: [], calls: [] };
        cache.current.set(thread.id, current);
        generation.current = thread.id;
        active.current = thread.id;
        setParams({ conversation: thread.id });
      }
      const now = Date.now() / 1000,
        incoming: Message = {
          id: crypto.randomUUID(),
          role: "user",
          content: draft,
          status: "complete",
          attachments: files,
          calls: [],
          events: [],
          usage: {},
          created_at: now,
        };
      const assistant: Message = {
        ...incoming,
        id: crypto.randomUUID(),
        role: "assistant",
        content: "",
        attachments: [],
        status: "streaming",
      };
      setDetail({
        ...current,
        messages: [...current.messages, incoming, assistant],
      });
      await run(
        current.thread.id,
        "messages",
        { text: draft, attachments: files.map((f) => f.id), model, fresh },
        assistant.id,
      );
    } catch (e) {
      generation.current = null;
      setError((e as Error).message);
    }
  }
  const decide = useCallback(
    (id: string, approved: boolean) => {
      const current = latestDetail.current;
      if (!current || streaming) return;
      const message = current.messages.find((m) =>
        m.calls.some((c) => c.id === id),
      );
      if (!message) return;
      void run(
        current.thread.id,
        "approval",
        { call_id: id, approved },
        message.id,
        message.content,
      );
    },
    [streaming, query],
  );
  async function stop() {
    const id = active.current;
    abort.current?.abort();
    if (id) {
      try {
        await api(`/chat/threads/${id}/stop`, json({}));
        await refreshDetail(id);
      } catch (e) {
        setError((e as Error).message);
      }
    }
  }
  async function upload(input: FileList | globalThis.File[]) {
    if (uploading || streaming) return;
    const incoming = Array.from(input);
    if (
      incoming.length + files.length > 6 ||
      incoming.some((f) => f.size > (config?.max_file_bytes || 10485760)) ||
      incoming.reduce((n, f) => n + f.size, 0) +
        files.reduce((n, f) => n + f.size, 0) >
        20971520
    ) {
      setError("Attach up to six files, 10 MB each and 20 MB per message.");
      return;
    }
    setUploading(true);
    setError("");
    try {
      for (const file of incoming) {
        const body = new FormData();
        body.append("file", file);
        const stored = await api<Attachment>("/chat/attachments", {
          method: "POST",
          body,
        });
        setFiles((v) => [...v, stored]);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function inspectTools(refresh = false) {
    setToolsOpen(true);
    if (connections && !refresh) return;
    setToolsBusy(true);
    try {
      setConnections(
        await api<Connection[]>(`/chat/tools${refresh ? "?refresh=true" : ""}`),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setToolsBusy(false);
    }
  }
  async function rename() {
    if (!editing || !title.trim()) return;
    setActionBusy(true);
    try {
      await api(
        `/chat/threads/${editing.id}`,
        json({ title: title.trim() }, "PATCH"),
      );
      if (detail?.thread.id === editing.id)
        change((d) => ({ ...d, thread: { ...d.thread, title: title.trim() } }));
      setEditing(null);
      await loadThreads();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    setActionBusy(true);
    try {
      await api(`/chat/threads/${deleting.id}`, { method: "DELETE" });
      cache.current.delete(deleting.id);
      if (selected === deleting.id) newChat();
      setDeleting(null);
      await loadThreads();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }
  const history = (
    <div className="chat-history-content">
      <Button
        className="chat-new"
        variant="ghost"
        disabled={streaming}
        onClick={newChat}
      >
        <Plus size={17} /> New chat
      </Button>
      <label className="chat-history-search">
        <Search size={15} />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search conversations"
          placeholder="Search chats"
        />
      </label>
      <span className="chat-history-heading">Your conversations</span>
      <nav aria-label="Conversation history">
        {threads.map((thread) => (
          <div
            className={`chat-history-row ${selected === thread.id ? "selected" : ""}`}
            key={thread.id}
          >
            <button
              disabled={streaming}
              onClick={() => {
                setParams({ conversation: thread.id });
                setHistoryOpen(false);
              }}
            >
              <MessageSquare size={15} />
              <span>{thread.title}</span>
            </button>
            <div className="chat-history-actions">
              <button
                aria-label={`Rename ${thread.title}`}
                disabled={streaming}
                onClick={() => {
                  setEditing(thread);
                  setTitle(thread.title);
                }}
              >
                <Pencil size={13} />
              </button>
              <button
                aria-label={`Delete ${thread.title}`}
                disabled={streaming}
                onClick={() => setDeleting(thread)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}
        {!threads.length && (
          <p className="chat-muted">
            {query
              ? "No matching conversations."
              : "Your chats will appear here."}
          </p>
        )}
        {next && (
          <Button
            variant="ghost"
            onClick={() =>
              void loadThreads(next).catch((e) => setError(e.message))
            }
          >
            Load older chats
          </Button>
        )}
      </nav>
      <footer>
        <ShieldCheck size={15} />
        <span>
          Private to your account
          <br />
          Zoho uses the shared connection.
        </span>
      </footer>
    </div>
  );
  const picked = config?.model_options?.find((m) => m.value === model);
  const cliConnection = picked?.kind.startsWith("cli_") ? picked.connection_id : "";
  const locked =
    streaming ||
    detail?.thread.state === "approval" ||
    detail?.thread.state === "running";
  return (
    <section
      className={`chat-page ${scope ? "chat-embedded" : ""} ${dragging ? "is-dragging" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void upload(e.dataTransfer.files);
      }}
    >
      <aside className="chat-history">{history}</aside>
      <div className="chat-main">
        <header className="chat-header">
          <div>
            <Button
              className="chat-history-toggle"
              variant="ghost"
              size="icon"
              aria-label="Open chat history"
              onClick={() => setHistoryOpen(true)}
            >
              <History size={19} />
            </Button>
            <h1>CPG Chat</h1>
          </div>
          <div>
            <ModelConnectionSelect
              config={config}
              model={model}
              disabled={locked}
              onChange={setModel}
            />
            <Button
              variant="ghost"
              aria-label="MCP connections"
              onClick={() => void inspectTools()}
            >
              <Plug size={16} />
              <span>Connections</span>
            </Button>
            {detail && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Export conversation"
                onClick={() =>
                  saveText(
                    JSON.stringify(detail, null, 2),
                    "conversation.json",
                    "application/json",
                  )
                }
              >
                <Download size={16} />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="New conversation"
              disabled={streaming}
              onClick={newChat}
            >
              <Plus size={19} />
            </Button>
          </div>
        </header>
        <div
          className="chat-scroll"
          ref={scroll}
          onScroll={() => {
            const node = scroll.current;
            if (node) {
              stick.current =
                node.scrollHeight - node.scrollTop - node.clientHeight < 100;
              setAtBottom(stick.current);
            }
          }}
        >
          {loading ? (
            <WorkspaceLoader
              fullScreen={false}
              label="Opening conversation…"
              className="chat-loading"
            />
          ) : !detail?.messages.length ? (
            <div className="chat-welcome">
              <span className="chat-welcome-mark">
                CPG <span>Assistant</span>
              </span>
              <h2>
                {scope
                  ? "How can I help with this tool?"
                  : "What can we work on?"}
              </h2>
              <p>
                {scope
                  ? "Review settings, propose changes,"
                  : "Explore Zoho, work with your files,"}
                <br />
                {scope
                  ? "and bring in data from Zoho."
                  : "and turn data into something clear."}
              </p>
              <div className="chat-starters">
                {[
                  {
                    title: "Explore Zoho",
                    text: "What can you help me do with the connected Zoho tools?",
                  },
                  {
                    title: scope ? "Review this tool" : "Find a CRM record",
                    text: scope
                      ? "Read this project's active tool settings, explain the current configuration and suggest improvements."
                      : "Help me find a record in Zoho CRM.",
                  },
                  {
                    title: scope ? "Change settings" : "Analyze a file",
                    text: scope
                      ? "Help me change the active tool settings. Read the current values first, then ask what I want to change."
                      : "I'd like to analyze a file. Tell me which formats you can read.",
                  },
                  {
                    title: "Build a chart",
                    text: "Help me create a chart from my Zoho data. Ask me which data to use first.",
                  },
                ].map((item) => (
                  <button
                    key={item.title}
                    onClick={() => {
                      setDraft(item.text);
                      composer.current?.focus();
                    }}
                  >
                    {item.title}
                    <ArrowUp size={14} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="chat-messages">
              {detail.messages.map((message) => (
                <MessageView
                  key={message.id}
                  message={message}
                  disabled={streaming}
                  onDecision={decide}
                />
              ))}
            </div>
          )}
        </div>
        <div className="chat-compose-region">
          {!atBottom && (
            <Button
              className="chat-jump"
              variant="outline"
              size="icon"
              aria-label="Jump to latest message"
              onClick={() => {
                stick.current = true;
                if (scroll.current)
                  scroll.current.scrollTop = scroll.current.scrollHeight;
              }}
            >
              <ArrowDown size={17} />
            </Button>
          )}
          {error && (
            <div className="chat-error" role="alert">
              <span>{error}</span>
              <button aria-label="Dismiss error" onClick={() => setError("")}>
                <X size={15} />
              </button>
            </div>
          )}
          {config && !modelReady && (
            <p className="chat-setup-note">
              {user?.role === "admin"
                ? "Choose an available model or configure an API in Administration / Connections to start chatting."
                : "The assistant is awaiting activation by an administrator."}
            </p>
          )}
          {detail?.thread.state === "approval" && (
            <p className="chat-setup-note">
              Review the proposed action above to continue.
            </p>
          )}
          {detail?.thread.state === "running" && !streaming && (
            <p className="chat-setup-note">
              A response is running or was interrupted elsewhere.{" "}
              <button onClick={() => void stop()}>Stop response</button>
            </p>
          )}
          <div className="chat-composer">
            {!!files.length && (
              <div className="chat-pending-files">
                {files.map((file) => (
                  <div key={file.id}>
                    <File size={16} />
                    <span>
                      {file.name}
                      <small>
                        {file.readable
                          ? `${Math.ceil(file.size / 1024)} KB`
                          : "Stored only · unreadable format"}
                      </small>
                    </span>
                    <button
                      aria-label={`Remove ${file.name}`}
                      disabled={locked}
                      onClick={() =>
                        void api(`/chat/attachments/${file.id}`, {
                          method: "DELETE",
                        })
                          .then(() =>
                            setFiles((v) => v.filter((f) => f.id !== file.id)),
                          )
                          .catch((e) => setError(e.message))
                      }
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              ref={composer}
              aria-label="Message CPG Chat"
              placeholder={dragging ? "Drop files here" : "Message CPG Chat"}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={32000}
              rows={1}
              disabled={uploading}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void send();
                }
              }}
              onPaste={(e) => {
                const images = Array.from(e.clipboardData.files);
                if (images.length) {
                  e.preventDefault();
                  void upload(images);
                }
              }}
            />
            <div className="chat-composer-model-row">
              <ComposerModelSelect
                config={config}
                model={model}
                disabled={locked}
                onChange={setModel}
              />
            </div>
            <div className="chat-composer-controls">
              <div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Attach files or images"
                  disabled={locked || uploading}
                  onClick={() => fileInput.current?.click()}
                >
                  <Paperclip size={19} />
                </Button>
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  className="sr-only"
                  tabIndex={-1}
                  onChange={(e) =>
                    e.target.files && void upload(e.target.files)
                  }
                />
                <label className="chat-fresh">
                  <input
                    type="checkbox"
                    checked={fresh}
                    disabled={locked}
                    onChange={(e) => setFresh(e.target.checked)}
                  />{" "}
                  Fresh Zoho data
                </label>
              </div>
              <div>
                {uploading && <small role="status">Uploading…</small>}
                {cliConnection && (
                  <UsageLimits connectionId={cliConnection} variant="menu" />
                )}
                {streaming ? (
                  <Button
                    className="chat-send"
                    size="icon"
                    aria-label="Stop response"
                    onClick={() => void stop()}
                  >
                    <Square size={15} fill="currentColor" />
                  </Button>
                ) : (
                  <Button
                    className="chat-send"
                    size="icon"
                    aria-label="Send message"
                    title={
                      !modelReady
                        ? "Assistant is awaiting server configuration"
                        : "Send message"
                    }
                    disabled={
                      locked ||
                      uploading ||
                      !modelReady ||
                      (!draft.trim() && !files.length)
                    }
                    onClick={() => void send()}
                  >
                    <ArrowUp size={20} />
                  </Button>
                )}
              </div>
            </div>
          </div>
          <p className="chat-disclaimer">
            Check important information. Tool and Zoho changes require your
            confirmation.
          </p>
        </div>
      </div>
      {scope ? (
        historyOpen && (
          // Inside the floating assistant a modal would cover the whole page: the history opens in the panel.
          <div
            className="chat-history-sheet"
            role="dialog"
            aria-label="Chat history"
            onKeyDown={(e) => e.key === "Escape" && setHistoryOpen(false)}
          >
            <header>
              <strong>Chat history</strong>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close chat history"
                onClick={() => setHistoryOpen(false)}
              >
                <X size={17} />
              </Button>
            </header>
            {history}
          </div>
        )
      ) : (
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent
          className="chat-history-modal"
          aria-describedby={undefined}
        >
          <DialogHeader>
            <DialogTitle>Chat history</DialogTitle>
          </DialogHeader>
          <DialogBody>{history}</DialogBody>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>
      )}
      <ToolsDialog
        open={toolsOpen}
        onOpenChange={setToolsOpen}
        toolQuery={toolQuery}
        setToolQuery={setToolQuery}
        toolsBusy={toolsBusy}
        connections={connections}
        onRefresh={() => inspectTools(true)}
      />
      <Dialog
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Rename conversation</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Input
              aria-label="Conversation title"
              value={title}
              maxLength={100}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void rename()}
            />
          </DialogBody>
          <DialogFooter>
            <Button
              disabled={actionBusy || !title.trim()}
              onClick={() => void rename()}
            >
              Save title
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete conversation?</DialogTitle>
            <DialogDescription>
              This removes “{deleting?.title}” and files no longer used in your
              other conversations.
            </DialogDescription>
          </DialogHeader>
          <DialogBody></DialogBody>
          <DialogFooter>
            <div className="chat-dialog-actions">
              <Button
                variant="outline"
                disabled={actionBusy}
                onClick={() => setDeleting(null)}
              >
                Cancel
              </Button>
              <Button disabled={actionBusy} onClick={() => void remove()}>
                Delete conversation
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
