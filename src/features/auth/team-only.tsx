import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";

/** What a client or a supplier sees in CPG Studio, until the client area is here. */
export default function TeamOnly() {
  const { signOut } = useAuth();
  return (
    <div className="status-page" role="alert">
      <h1>This page is for the Checkpoint team</h1>
      <p>Your account opens the client portal, not CPG Studio.</p>
      <Button onClick={() => void signOut()}>Sign out</Button>
    </div>
  );
}
