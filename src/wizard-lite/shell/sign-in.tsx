import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import Door from "./door";

/** The entrance of Wizard Lite. The address is kept, so that a shared link still opens after the sign-in. */
export default function SignIn() {
  const { signIn, setupRequired, mailEnabled } = useAuth(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  if (setupRequired) return <Navigate to="/setup" replace />;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await signIn(String(form.get("email")), String(form.get("password")));
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }
  return (
    <Door>
      <form onSubmit={submit}>
        <h1>Sign in</h1>
        <p>Use the account Checkpoint opened for you.</p>
        <label>Email<Input required name="email" type="email" autoComplete="username" autoFocus /></label>
        <label>Password<Input required name="password" type="password" maxLength={128} autoComplete="current-password" /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
        {mailEnabled
          ? <small><Link to="/forgotten">Forgotten password?</Link> No account yet: ask your Checkpoint contact.</small>
          : <small>No account, or a forgotten password? Ask your Checkpoint contact.</small>}
      </form>
    </Door>
  );
}
