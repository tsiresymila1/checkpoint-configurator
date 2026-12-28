import { api } from "@/api";

const PIECE = 8 * 1024 * 1024; // the servers refuse a larger request

/** A file already on the server, waiting to be used. */
export type Upload = { name: string; upload_id: string };

/** Sends a file in pieces to this address, and answers what names it afterwards. `onProgress` receives a percentage. */
export async function sendPieces(address: string, file: File, onProgress?: (percent: number) => void): Promise<Upload> {
  const uploadId = crypto.randomUUID().replaceAll("-", "");
  for (let offset = 0; offset < file.size; offset += PIECE) {
    onProgress?.(Math.round((100 * offset) / file.size));
    await api(`${address}/${uploadId}?offset=${offset}`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: file.slice(offset, offset + PIECE),
    });
  }
  return { name: file.name, upload_id: uploadId };
}
