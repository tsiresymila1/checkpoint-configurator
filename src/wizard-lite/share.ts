/** Encrypted share links for Warehouse Wizard Lite.
 *  The whole study lives in the link's fragment (the part after #), which browsers never send to a server:
 *  it is compressed, then encrypted with AES-GCM. Without a password the random key travels in the link
 *  (anyone holding the link can open it); with a password the key is derived (PBKDF2) and is not in the link. */
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64 = (text: string) => {
  const p = text.replace(/-/g, "+").replace(/_/g, "/");
  const s = atob(p + "=".repeat((4 - (p.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
const aes = (raw: Uint8Array) => crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
async function passwordKey(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 200_000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** `v1.<key>.<data>` (key in the link) or `v1p.<data>` (password). The fragment without its #. */
export async function encodeShare(state: unknown, password = ""): Promise<string> {
  const packed = await pipe(enc.encode(JSON.stringify(state)), new CompressionStream("deflate-raw"));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  if (password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await passwordKey(password, salt);
    const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, packed as BufferSource));
    return `v1p.${b64(new Uint8Array([...salt, ...iv, ...body]))}`;
  }
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(raw), packed as BufferSource));
  return `v1.${b64(raw)}.${b64(new Uint8Array([...iv, ...body]))}`;
}

export const needsPassword = (token: string) => token.startsWith("v1p.");
export const isShareToken = (token: string) => /^v1p?\./.test(token);

/** Throws when the link is damaged or the password is wrong. */
export async function decodeShare<T = unknown>(token: string, password = ""): Promise<T> {
  const parts = token.split(".");
  let key: CryptoKey, iv: Uint8Array, body: Uint8Array;
  if (parts[0] === "v1p" && parts.length === 2) {
    const all = unb64(parts[1]);
    key = await passwordKey(password, all.slice(0, 16));
    iv = all.slice(16, 28);
    body = all.slice(28);
  } else if (parts[0] === "v1" && parts.length === 3) {
    key = await aes(unb64(parts[1]));
    const all = unb64(parts[2]);
    iv = all.slice(0, 12);
    body = all.slice(12);
  } else throw new Error("This link is not a Warehouse Wizard Lite link.");
  const packed = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, body as BufferSource));
  return JSON.parse(dec.decode(await pipe(packed, new DecompressionStream("deflate-raw")))) as T;
}
