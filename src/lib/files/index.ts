import { isApp } from '../native';
import { addAndroidFolder, androidFolders, androidReader, forgetAndroidFolder, listAndroidFiles } from './android';
import type { FileReader, Folder, LocalFile } from './types';
import { addWebFolder, forgetWebFolder, listWebFiles, webFolders, webReader } from './web';

export type { FileReader, Folder, LocalFile } from './types';
export { fingerprint } from './fingerprint';

export const listFolders = (): Promise<(Folder & { needsPermission: boolean })[]> => (isApp ? androidFolders() : webFolders());
export const addFolder = (): Promise<Folder> => (isApp ? addAndroidFolder() : addWebFolder());
export const forgetFolder = (f: Folder) => (isApp ? forgetAndroidFolder(f.id) : forgetWebFolder(f.id));

export function listFiles(f: Folder, onCount?: (n: number) => void): Promise<LocalFile[]> {
  return f.kind === 'saf' ? listAndroidFiles(f.id, f.name) : listWebFiles(f.id, onCount);
}

export function readerFor(ref: LocalFile['ref'], size?: number): Promise<FileReader> {
  return typeof ref === 'string' ? androidReader(ref, size) : webReader(ref);
}

export const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  txt: 'text/plain',
};
