import { useState } from "react";
import { UserPlus, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProject } from "@/features/projects/project-provider";
import { useAuth } from "@/features/auth/auth-provider";
export default function WorkspaceShare({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
}) {
  const { project, share, unshare, busy } = useProject(),
    { user } = useAuth();
  const [email, setEmail] = useState(""),
    [error, setError] = useState("");
  const owner = project?.owner_id === user!.id;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="workspace-share"
        aria-describedby="sharing-description"
      >
        <DialogHeader>
          <DialogTitle>Share workspace</DialogTitle>
          <DialogDescription id="sharing-description">
            {project?.name} - members can view documents and edit both tools.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {owner && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError("");
                try {
                  await share(email);
                  setEmail("");
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <label htmlFor="member-email">
                Add an existing CPG Studio user
              </label>
              <div className="share-email">
                <Input
                  id="member-email"
                  type="email"
                  required
                  placeholder="colleague@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button disabled={busy}>
                  <UserPlus size={16} />
                  Add
                </Button>
              </div>
            </form>
          )}
          <div className="share-members">
            <div className="share-member">
              <span className="person-avatar">
                {owner ? user!.name.charAt(0) : "O"}
              </span>
              <div>
                <strong>{owner ? user!.name : "Workspace owner"}</strong>
                <small>
                  {owner ? user!.email : "Manages access to this workspace"}
                </small>
              </div>
              <span>Owner</span>
            </div>
            {project?.members.map((m) => (
              <div className="share-member" key={m.id}>
                <span className="person-avatar">{m.name.charAt(0)}</span>
                <div>
                  <strong>{m.name}</strong>
                  <small>{m.email}</small>
                </div>
                {owner ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={`Remove ${m.name}`}
                    onClick={() =>
                      void unshare(m.id).catch((e) => setError(e.message))
                    }
                  >
                    <X size={16} />
                  </Button>
                ) : (
                  <span>Editor</span>
                )}
              </div>
            ))}
          </div>
          {error && (
            <p className="message error" role="alert">
              {error}
            </p>
          )}
          <p className="share-footnote">
            Access is restricted to signed-in members. Only the owner can add or
            remove people.
          </p>
        </DialogBody>
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
