import "server-only";

import { serverEnv } from "@/lib/env";
import { LocalDiskStorage } from "@/server/storage/local";
import type { StorageDriver } from "@/server/storage/types";

/**
 * Active storage driver. To move to cloud storage, implement StorageDriver
 * (e.g. S3StorageDriver) and select it here via an environment variable.
 */
export const storage: StorageDriver = new LocalDiskStorage(serverEnv.UPLOAD_DIR);
