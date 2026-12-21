import type { FileType } from '../types';

export function detectType(name: string): FileType | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'pptx') return 'pptx';
  if (['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(ext)) return 'image';
  if (['txt', 'md', 'markdown'].includes(ext)) return 'text';
  return null;
}

/** Files we can't read yet, with a reason the import screen can show. */
export function unsupportedReason(name: string): string | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'doc') return 'Old Word format (.doc). Save it as .docx in Word or Google Docs first.';
  if (ext === 'ppt') return 'Old PowerPoint format (.ppt). Save it as .pptx first.';
  if (detectType(name)) return null;
  return 'This file type is not supported.';
}

export function titleFromFileName(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function sha256(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
