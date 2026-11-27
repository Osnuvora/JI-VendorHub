import "server-only";

import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import type { StorageDriver } from "@/server/storage/types";

const KEY_PATTERN = /^[a-z0-9][a-z0-9/_-]*(\.[a-z0-9]{1,8})?$/;

/**
 * Stores files on local disk under a root directory outside `public/`, so
 * nothing is ever served or executed directly by the web server. All access
 * goes through an authorised Route Handler.
 */
export class LocalDiskStorage implements StorageDriver {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    if (!KEY_PATTERN.test(key) || key.includes("..")) {
      throw new Error("Invalid storage key");
    }
    const full = path.resolve(this.root, key);
    // Defence in depth against path traversal.
    if (!full.startsWith(path.resolve(this.root) + path.sep)) {
      throw new Error("Invalid storage key");
    }
    return full;
  }

  async put(key: string, data: Uint8Array): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    // "wx" fails if the file already exists — keys are never overwritten.
    await fs.writeFile(full, data, { flag: "wx", mode: 0o640 });
  }

  async get(key: string) {
    const full = this.resolve(key);
    try {
      const stat = await fs.stat(full);
      if (!stat.isFile()) return null;
      const body = Readable.toWeb(createReadStream(full)) as ReadableStream<Uint8Array>;
      return { body, size: stat.size };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }
}
