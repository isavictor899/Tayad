// Small page pictures for the "Continue" row, kept on this device.
import { get, set } from 'idb-keyval';

export const thumbKey = (fileId: string) => `thumb:${fileId}`;

export async function saveThumb(fileId: string, canvas: HTMLCanvasElement) {
  try {
    const w = 360;
    const h = Math.round((canvas.height / canvas.width) * w);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = Math.min(h, 480);
    c.getContext('2d')!.drawImage(canvas, 0, 0, w, h);
    await set(thumbKey(fileId), c.toDataURL('image/jpeg', 0.7));
  } catch {
    /* not important */
  }
}

export async function loadThumb(fileId: string): Promise<string | undefined> {
  try {
    return (await get(thumbKey(fileId))) as string | undefined;
  } catch {
    return undefined;
  }
}
