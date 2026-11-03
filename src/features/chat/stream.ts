export async function readChatStream(
  response: Response,
  onEvent: (event: Record<string, any>) => void,
) {
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : `Chat request failed (${response.status}).`,
    );
  }
  if (!response.body)
    throw new Error("Streaming is unavailable in this browser.");
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "",
    ended = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.replace(/\r\n/g, "\n");
      let index: number;
      while ((index = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const data = block
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (data) {
          const event = JSON.parse(data);
          onEvent(event);
          if (["done", "approval", "error"].includes(event.type)) ended = true;
        }
      }
      if (done) break;
    }
    if (!ended)
      throw new Error(
        "The connection ended before the response finished. Your conversation has been kept.",
      );
  } finally {
    reader.releaseLock();
  }
}
