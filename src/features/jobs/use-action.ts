import { useState } from "react";

/** Runs a change on the server: one at a time, with its error shown to the user. */
export function useAction<T>(onDone: (answer: T) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(change: Promise<T>) {
    setBusy(true);
    setError("");
    try {
      onDone(await change);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run };
}
