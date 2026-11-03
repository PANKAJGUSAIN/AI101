import {
  ALLOWED_EXTENSIONS,
  ALLOWED_FILENAMES,
  EXCLUDED_DIRECTORIES,
  EXCLUDED_FILE_PATTERNS,
  EXCLUDED_FILENAMES,
} from "./constants";

import type { RepositoryTreeEntry } from "../../../github";
import type { FileFilteringResult } from "./types";

export function filterRepositoryFiles(
  entries: RepositoryTreeEntry[],
): FileFilteringResult {
  const result: FileFilteringResult = { eligibleFiles: [], excludedFiles: [] };

  for (const entry of entries) {
    if (entry.type !== "blob") {
      result.excludedFiles.push({ entry, reason: "not_a_file" });
      continue;
    }

    const segments = entry.path.split("/");
    const filename = segments.pop() ?? "";
    const normalizedFilename = filename.toLowerCase();

    if (segments.some((segment) => EXCLUDED_DIRECTORIES.has(segment.toLowerCase()))) {
      result.excludedFiles.push({ entry, reason: "excluded_directory" });
      continue;
    }

    if (EXCLUDED_FILENAMES.has(normalizedFilename)) {
      result.excludedFiles.push({ entry, reason: "excluded_filename" });
      continue;
    }

    if (EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(filename))) {
      result.excludedFiles.push({ entry, reason: "excluded_pattern" });
      continue;
    }

    if (ALLOWED_FILENAMES.has(normalizedFilename)) {
      result.eligibleFiles.push(entry);
      continue;
    }

    const extensionIndex = normalizedFilename.lastIndexOf(".");
    const extension = extensionIndex > 0 ? normalizedFilename.slice(extensionIndex) : "";
    if (ALLOWED_EXTENSIONS.has(extension)) {
      result.eligibleFiles.push(entry);
      continue;
    }

    result.excludedFiles.push({ entry, reason: "unsupported_extension" });
  }

  return result;
}
