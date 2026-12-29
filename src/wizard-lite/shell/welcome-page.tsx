import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Door from "./door";

type Person = { name: string; email: string };

/** Where the private link of a Wizard Lite account arrives: the person chooses a password, once. */
export default function WelcomePage() {
  const [token] = useState(() => location.hash.slice(1)),
    [person, setPerson] = useState<Person | null>(),
    [done, setDone] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => { api<Person>("/invitations/open", json({ token })).then(setPerson, () => setPerson(null)); }, [token]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget), password = String(form.get("password"));
    if (password !== form.get("repeated")) return setError("The two passwords are different.");
    setBusy(true);
    setError("");
    try {
      await api("/invitations/password", json({ token, password }));
      setDone(true);
    } catch (reason) { setError((reason as Error).message); }
    setBusy(false);
  }
  if (person === undefined) return <Door><p role="status">Loading…</p></Door>;
  if (!person || done)
    return (
      <Door>
        <div className="wl-door-note">
          <h1>{done ? "Your access is ready" : "This link is no longer valid"}</h1>
          <p>{done ? "Sign in with your email and the password you have just chosen." : "It was already used or has expired. Ask your Checkpoint contact for a new one."}</p>
          <Button asChild><Link to="/wizard-lite">Go to sign in</Link></Button>
        </div>
      </Door>
    );
  return (
    <Door>
      <form onSubmit={submit}>
        <h1>Welcome, {person.name.split(" ")[0]}</h1>
        <p>Choose a password for {person.email}.</p>
        <label>New password (12 characters at least)<Input required name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} autoFocus /></label>
        <label>Repeat password<Input required name="repeated" type="password" autoComplete="new-password" minLength={12} maxLength={128} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Create my access"}</Button>
      </form>
    </Door>
  );
}
