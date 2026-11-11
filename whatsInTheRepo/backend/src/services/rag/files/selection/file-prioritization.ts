import {
  ARCHITECTURAL_DIRECTORIES,
  DEPENDENCY_MANIFEST_FILENAMES,
  DEPENDENCY_MANIFEST_PATTERNS,
  DOCUMENTATION_DIRECTORIES,
  DOCUMENTATION_EXTENSIONS,
  ENTRY_POINT_EXTENSIONS,
  ENTRY_POINT_FILENAMES,
  ENTRY_POINT_ROOT_DIRECTORIES,
  PRIORITY_REASONS,
  PRIORITY_SCORES,
  README_FILENAME_PATTERN,
  SOURCE_CODE_EXTENSIONS,
  STYLESHEET_EXTENSIONS,
  TEST_DIRECTORIES,
  TEST_FILENAME_PATTERNS,
  TEST_FILENAME_PREFIX_PATTERN,
  TEST_FILENAME_SUFFIX_PATTERN,
} from "./constants";

import type { RepositoryTreeEntry } from "../../../github";
import type { PrioritizedRepositoryFile } from "../types";

export function prioritizeRepositoryFiles(
  eligibleFiles: RepositoryTreeEntry[],
): PrioritizedRepositoryFile[] {
  return eligibleFiles.map(prioritizeFile).sort(compareFiles);
}

function prioritizeFile(entry: RepositoryTreeEntry): PrioritizedRepositoryFile {
  const segments = entry.path.split("/");
  const filename = segments.pop() ?? "";
  const normalizedFilename = filename.toLowerCase();
  const directories = segments.map((segment) => segment.toLowerCase());
  const extensionIndex = normalizedFilename.lastIndexOf(".");
  const extension = extensionIndex > 0 ? normalizedFilename.slice(extensionIndex) : "";
  const stem = extensionIndex > 0 ? filename.slice(0, extensionIndex) : filename;
  const result: PrioritizedRepositoryFile = { entry, score: 0, reasons: [] };

  function add(category: keyof typeof PRIORITY_SCORES): void {
    result.score += PRIORITY_SCORES[category];
    result.reasons.push(PRIORITY_REASONS[category]);
  }

  if (
    README_FILENAME_PATTERN.test(filename) ||
    (DOCUMENTATION_EXTENSIONS.has(extension) &&
      directories.some((directory) => DOCUMENTATION_DIRECTORIES.has(directory)))
  ) {
    add("projectDocumentation");
  }

  if (
    DEPENDENCY_MANIFEST_FILENAMES.has(normalizedFilename) ||
    DEPENDENCY_MANIFEST_PATTERNS.some((pattern) => pattern.test(filename))
  ) {
    add("dependencyManifest");
  }

  if (
    ENTRY_POINT_EXTENSIONS.has(extension) &&
    ENTRY_POINT_FILENAMES.has(stem.toLowerCase()) &&
    isEntryPointLocation(directories)
  ) {
    add("applicationEntryPoint");
  }

  if (SOURCE_CODE_EXTENSIONS.has(extension)) {
    add("sourceCode");
  }

  if (directories.some((directory) => ARCHITECTURAL_DIRECTORIES.has(directory))) {
    add("architecturalDirectory");
  }

  if (directories.some((directory) => TEST_DIRECTORIES.has(directory)) || isTestFilename(stem)) {
    add("testFile");
  }

  if (STYLESHEET_EXTENSIONS.has(extension)) {
    add("stylesheet");
  }

  return result;
}

function isTestFilename(stem: string): boolean {
  if (TEST_FILENAME_PATTERNS.some((pattern) => pattern.test(stem))) {
    return true;
  }

  const suffix = stem.match(TEST_FILENAME_SUFFIX_PATTERN)?.[0];
  const prefix = stem.match(TEST_FILENAME_PREFIX_PATTERN)?.[0];

  // Undelimited conventions such as AuthServiceTest or TestAuth retain a capitalization boundary.
  return (
    Boolean(suffix && /[A-Z]/.test(suffix)) ||
    Boolean(prefix && /[A-Z]/.test(stem.charAt(prefix.length)))
  );
}

function isEntryPointLocation(directories: string[]): boolean {
  if (directories.length === 0) {
    return true;
  }

  if (directories.length === 1) {
    return ENTRY_POINT_ROOT_DIRECTORIES.has(directories[0]);
  }

  if (directories.length === 2) {
    return (
      directories[0] !== "src" &&
      ENTRY_POINT_ROOT_DIRECTORIES.has(directories[0]) &&
      directories[1] === "src"
    );
  }

  return (
    directories.length === 3 &&
    directories[0] === "apps" &&
    directories[1].length > 0 &&
    directories[2] === "src"
  );
}

function compareFiles(left: PrioritizedRepositoryFile, right: PrioritizedRepositoryFile): number {
  if (left.score !== right.score) {
    return right.score - left.score;
  }

  const leftSize = getSize(left.entry);
  const rightSize = getSize(right.entry);

  if (leftSize !== rightSize) {
    if (leftSize === undefined) {
      return 1;
    }

    if (rightSize === undefined) {
      return -1;
    }

    return leftSize - rightSize;
  }

  const leftPath = left.entry.path;
  const rightPath = right.entry.path;
  const normalizedLeft = leftPath.toLowerCase();
  const normalizedRight = rightPath.toLowerCase();

  if (normalizedLeft !== normalizedRight) {
    return normalizedLeft < normalizedRight ? -1 : 1;
  }

  if (leftPath === rightPath) {
    return 0;
  }

  return leftPath < rightPath ? -1 : 1;
}

function getSize(entry: RepositoryTreeEntry): number | undefined {
  return typeof entry.size === "number" && Number.isFinite(entry.size) ? entry.size : undefined;
}
