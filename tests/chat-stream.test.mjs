import assert from "node:assert/strict";
import {test} from "node:test";
import {readChatStream} from "../src/features/chat/stream.ts";

function response(text) {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({
    start(controller) {
      // Byte boundaries deliberately split UTF-8 characters and CRLF delimiters.
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }));
}

test("stream preserves split UTF-8 and multiple SSE data lines", async () => {
  const events = [];
  await readChatStream(response('data: {"type":"delta",\r\ndata: "text":"été 🚚"}\r\n\r\ndata: {"type":"done"}\r\n\r\n'), e => events.push(e));
  assert.deepEqual(events, [{type:"delta", text:"été 🚚"}, {type:"done"}]);
});

test("interrupted streams fail while an approval is a complete handoff", async () => {
  await assert.rejects(readChatStream(response('data: {"type":"delta","text":"partial"}\n\n'), () => {}), /before the response finished/);
  await readChatStream(response('data: {"type":"approval"}\n\n'), () => {});
});

test("HTTP error detail reaches the user", async () => {
  await assert.rejects(readChatStream(new Response(JSON.stringify({detail:"Model unavailable"}), {status:503}), () => {}), /Model unavailable/);
});
