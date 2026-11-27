/**
 * Storage abstraction for uploaded files. The local driver is used in
 * development; a cloud driver (S3, R2, Azure Blob…) can implement the same
 * interface later without touching callers.
 *
 * Keys are opaque, server-generated identifiers and are never sent to clients.
 */
export interface StorageDriver {
  put(key: string, data: Uint8Array, contentType: string): Promise<void>;
  /** Returns null when the object does not exist. */
  get(key: string): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null>;
  delete(key: string): Promise<void>;
}
