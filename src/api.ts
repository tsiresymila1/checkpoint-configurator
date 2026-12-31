export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  const headers = new Headers(init.headers);
  if (init.method && !["GET", "HEAD"].includes(init.method.toUpperCase()))
    headers.set("X-Requested-With", "checkpoint");
  try {
    response = await fetch("/api" + path, {
      ...init,
      headers,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError("Cannot reach the server. Please try again.", 0);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (
      response.status === 401 &&
      !["/auth/login", "/auth/setup", "/auth/me"].includes(path)
    )
      window.dispatchEvent(new Event("auth:expired"));
    throw new ApiError(
      typeof data?.detail === "string"
        ? data.detail
        : `Request failed (${response.status}).`,
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  // A long answer that failed after its reply had started: see backend/core/patience.py.
  if (typeof data?.failed?.detail === "string") throw new ApiError(data.failed.detail, data.failed.status);
  return data;
}
export const json = (body: unknown, method = "POST"): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
