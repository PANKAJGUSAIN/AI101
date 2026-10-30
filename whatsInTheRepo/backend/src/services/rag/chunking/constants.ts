import type { ChunkingConfig } from "./types";

export const DEFAULT_CHUNKING_CONFIG: Readonly<ChunkingConfig> = {
  targetChunkSizeBytes: 2048,
  maxChunkSizeBytes: 4096,
  overlapBytes: 256,
};
