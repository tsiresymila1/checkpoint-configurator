export type Attachment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  readable: boolean;
  note?: string | null;
};
export type ToolCall = {
  id: string;
  thread_id: string;
  message_id: string;
  server: string;
  tool: string;
  arguments: Record<string, unknown>;
  status: string;
  result: string;
  created_at: number;
  cached?: boolean;
};
export type Message = {
  id: string;
  role: string;
  content: string;
  status: string;
  attachments: Attachment[];
  calls: ToolCall[];
  events: { type: string; message?: string }[];
  usage: {
    input_tokens?: number;
    output_tokens?: number;
    cached_tokens?: number;
  };
  created_at: number;
};
export type Thread = {
  id: string;
  title: string;
  model: string;
  state: string;
  created_at: number;
  updated_at: number;
};
export type Detail = { thread: Thread; messages: Message[]; calls: ToolCall[] };
export type ChatConfig = {
  default_model: string;
  models: string[];
  model_options?: {
    value: string;
    label: string;
    ready: boolean;
    default: boolean;
    connection_id: string;
    connection_name: string;
    model_name: string;
    kind: string;
    connection_default: boolean;
  }[];
  ai_ready: boolean;
  connections: { id: string; label: string }[];
  max_file_bytes: number;
  read_cache_seconds: number;
  catalog_cache_seconds: number;
};
export type Connection = {
  id: string;
  label: string;
  connected: boolean;
  count: number;
  error?: string;
  tools: {
    name: string;
    description: string;
    readOnly: boolean;
    inputSchema: unknown;
  }[];
};
