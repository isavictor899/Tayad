import type { FileReader } from './types';

const EDGE = 256 * 1024;

/**
 * Recognises a file by its contents, cheaply: its size plus a hash of its first and last 256 KB.
 * The same textbook on the laptop and the phone gets the same fingerprint, whatever it's called.
 */
export async function fingerprint(r: FileReader): Promise<string> {
  const head = await r.read(0, Math.min(EDGE, r.size));
  const tail = r.size > EDGE * 2 ? await r.read(r.size - EDGE, r.size) : new Uint8Array(0);
  const sizeBytes = new TextEncoder().encode(`${r.size}:`);
  const all = new Uint8Array(sizeBytes.length + head.length + tail.length);
  all.set(sizeBytes, 0);
  all.set(head, sizeBytes.length);
  all.set(tail, sizeBytes.length + head.length);
  const digest = await crypto.subtle.digest('SHA-256', all);
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}
