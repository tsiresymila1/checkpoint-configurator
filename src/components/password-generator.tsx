import { useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { generatePassword } from "@/lib/password-generator";

export default function PasswordGenerator({
  value,
  onGenerate,
  disabled = false,
}: {
  value: string;
  onGenerate: (value: string) => void;
  disabled?: boolean;
}) {
  const [generated, setGenerated] = useState(""),
    [copied, setCopied] = useState(false),
    [message, setMessage] = useState("");
  return (
    <div className="password-generator">
      <Button
        type="button"
        variant="ghost"
        disabled={disabled}
        onClick={() => {
          try {
            const password = generatePassword();
            setGenerated(password);
            setCopied(false);
            setMessage("");
            onGenerate(password);
          } catch {
            setMessage("Generation is unavailable in this browser.");
          }
        }}
      >
        <RefreshCw size={14} /> Generate password
      </Button>
      {generated && value === generated && (
        <div className="generated-password">
          <code>{generated}</code>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={copied ? "Password copied" : "Copy generated password"}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(generated);
                setCopied(true);
                setMessage("Password copied.");
              } catch {
                setMessage(
                  "Copy unavailable. Select the generated password to copy it.",
                );
              }
            }}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </Button>
        </div>
      )}
      {message && (
        <span className="generator-status" role="status">
          {message}
        </span>
      )}
    </div>
  );
}
