import { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Check,
  Copy,
  File,
  Image as ImageIcon,
  Wrench,
  ShieldCheck,
  Clock3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import Artifact from "./artifact";
import ChartView from "./chart";
import type { Message as ChatMessage, ToolCall } from "./types";

function Call({
  call,
  disabled,
  onDecision,
}: {
  call: ToolCall;
  disabled: boolean;
  onDecision: (id: string, approved: boolean) => void;
}) {
  return (
    <section
      className={`chat-tool-call ${call.status === "pending" ? "needs-approval" : ""}`}
    >
      <div>
        <Wrench size={15} />
        <strong>{call.tool.replace(/^ZohoCRM_/, "")}</strong>
        <span>
          {call.status === "pending" ? "Approval needed" : call.status}
          {call.cached ? " · cached <15s" : ""}
        </span>
      </div>
      <details open={call.status === "pending"}>
        <summary>
          {call.status === "pending"
            ? "Review exact action"
            : "Arguments and result"}
        </summary>
        <pre>{JSON.stringify(call.arguments, null, 2)}</pre>
        {call.result && <pre>{call.result}</pre>}
      </details>
      {call.status === "pending" && (
        <>
          <p>
            <ShieldCheck size={15} /> This call may change data in {call.server}
            . Confirm only the action shown above.
          </p>
          <div className="chat-approval-actions">
            <Button
              disabled={disabled}
              onClick={() => onDecision(call.id, true)}
            >
              Approve action
            </Button>
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => onDecision(call.id, false)}
            >
              Decline
            </Button>
          </div>
        </>
      )}
      {call.status === "unknown" && (
        <p>
          Execution was interrupted. Check Zoho before retrying this action.
        </p>
      )}
    </section>
  );
}
export default memo(function Message({
  message,
  disabled,
  onDecision,
}: {
  message: ChatMessage;
  disabled: boolean;
  onDecision: (id: string, approved: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  const streaming = message.status === "streaming";
  // Run previews only once a closing fence has arrived; never execute partial streamed code.
  return (
    <article
      className={`chat-message ${message.role}`}
      aria-label={
        message.role === "user" ? "Your message" : "Assistant message"
      }
    >
      {message.role !== "user" && (
        <span className="chat-assistant-label">
          CPG <span>Assistant</span>
        </span>
      )}
      {!!message.attachments.length && (
        <div className="chat-message-files">
          {message.attachments.map((file) => (
            <a
              href={`/api/chat/attachments/${file.id}`}
              key={file.id}
              title={
                file.readable
                  ? file.name
                  : "Stored file; this format is not readable by the model"
              }
            >
              {file.mime.startsWith("image/") ? (
                <>
                  <img
                    src={`/api/chat/attachments/${file.id}?inline=true`}
                    alt={file.name}
                  />
                  <ImageIcon size={15} />
                </>
              ) : (
                <File size={17} />
              )}
              <span>{file.name}</span>
            </a>
          ))}
        </div>
      )}
      <div className="chat-markdown">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            pre: ({ children }) => (
              <div className="chat-code-block">{children}</div>
            ),
            code: ({ className, children, node }) => {
              const language = className?.replace("language-", ""),
                source = String(children).replace(/\n$/, "");
              const raw = message.content.slice(
                node?.position?.start.offset ?? 0,
                node?.position?.end.offset ?? 0,
              );
              const closed = /\n(?:`{3,}|~{3,})[ \t]*$/.test(raw);
              if (language === "html" && closed)
                return <Artifact html={source} />;
              if (language === "chart" && closed)
                return <ChartView source={source} />;
              return language ? (
                <pre className="chat-code">
                  <span>{language}</span>
                  <code>{source}</code>
                </pre>
              ) : (
                <code>{children}</code>
              );
            },
            a: ({ href, children }) => (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ),
            img: ({ src, alt }) => (
              <a href={src} target="_blank" rel="noopener noreferrer">
                {alt || "Open image"} (external image)
              </a>
            ),
            table: ({ children }) => (
              <div className="chat-table">
                <table>{children}</table>
              </div>
            ),
          }}
        >
          {message.content}
        </ReactMarkdown>
      </div>
      {streaming && !message.content && (
        <span className="chat-working" role="status">
          <i /> Thinking…
        </span>
      )}
      {message.calls?.map((call) => (
        <Call
          key={call.id}
          call={call}
          disabled={disabled}
          onDecision={onDecision}
        />
      ))}
      {message.events
        .filter((e) => e.type === "memory")
        .map((e, i) => (
          <p key={"memory-" + i} className="chat-muted">
            {e.message}
          </p>
        ))}
      {message.events
        .filter((e) => e.type === "error")
        .map((event, i) => (
          <p key={i} className="chat-inline-error" role="alert">
            {event.message}
          </p>
        ))}
      {message.status === "interrupted" && (
        <small>
          <Clock3 size={13} /> Response stopped
        </small>
      )}
      {message.role !== "user" && !!message.content && (
        <footer>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Copy response"
            onClick={() =>
              void navigator.clipboard.writeText(message.content).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
            }
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </Button>
          {!!message.usage.input_tokens && (
            <small>
              {message.usage.input_tokens.toLocaleString()} input ·{" "}
              {(message.usage.cached_tokens || 0).toLocaleString()} cached ·{" "}
              {(message.usage.output_tokens || 0).toLocaleString()} output
              tokens
            </small>
          )}
        </footer>
      )}
    </article>
  );
});
