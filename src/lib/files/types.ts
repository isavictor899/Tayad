/** Somewhere Tayad may look on this device: a folder, one file added by itself, or the phone's whole storage. */
export interface Folder {
  id: string; // stable on this device
  name: string;
  kind: 'fsa' | 'saf' | 'session' | 'file' | 'storage';
}

/** A file found inside a connected folder. */
export interface LocalFile {
  folderId: string;
  /** Path inside the folder, "/"-separated, starting with the folder's own name. */
  path: string;
  name: string;
  size: number;
  modified: number;
  /** How to get at the bytes: a file handle (laptop), a content URI (phone) or a File (this session only). */
  ref: FileSystemFileHandle | string | File;
}

export interface FileReader {
  size: number;
  /** Bytes [start, end). */
  read(start: number, end: number): Promise<Uint8Array>;
  /** The whole file (fine for slides and Word files; avoid for big PDFs). */
  blob(type?: string): Promise<Blob>;
}
