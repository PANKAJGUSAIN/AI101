import type { PrioritizedRepositoryFile } from "../types";
import type { FileSelectionResult, IndexingBudget } from "./types";

export function selectFilesForIndexing(
  prioritizedFiles: PrioritizedRepositoryFile[],
  budget: IndexingBudget,
): FileSelectionResult {
  if (budget === null || typeof budget !== "object") {
    throw new Error("Indexing budget must be an object.");
  }

  for (const field of ["maxFiles", "maxFileSizeBytes", "maxTotalSizeBytes"] as const) {
    if (!isNonnegativeSafeInteger(budget[field])) {
      throw new Error(`Indexing budget ${field} must be a nonnegative safe integer (>= 0).`);
    }
  }

  const result: FileSelectionResult = {
    selectedFiles: [],
    deferredFiles: [],
    totalSelectedBytes: 0,
  };

  for (const file of prioritizedFiles) {
    if (result.selectedFiles.length >= budget.maxFiles) {
      result.deferredFiles.push({ file, reason: "file_count_limit" });
      continue;
    }

    const size = file.entry.size;

    if (!isNonnegativeSafeInteger(size)) {
      result.deferredFiles.push({ file, reason: "unknown_size" });
      continue;
    }

    if (size > budget.maxFileSizeBytes) {
      result.deferredFiles.push({ file, reason: "file_size_limit" });
      continue;
    }

    if (size > budget.maxTotalSizeBytes - result.totalSelectedBytes) {
      result.deferredFiles.push({ file, reason: "total_size_limit" });
      continue;
    }

    result.selectedFiles.push(file);
    result.totalSelectedBytes += size;
  }

  return result;
}

function isNonnegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
