import type { RepositoryTreeEntry } from "../github";

export interface RepositoryTreeFileNode {
  name: string;
  path: string;
  type: "file";
  sha: string;
  size?: number;
}

export interface RepositoryTreeDirectoryNode {
  name: string;
  path: string;
  type: "directory";
  sha: string;
  size?: number;
  children: RepositoryTreeNode[];
}

export type RepositoryTreeNode =
  | RepositoryTreeFileNode
  | RepositoryTreeDirectoryNode;

export function buildRepositoryTree(
  entries: RepositoryTreeEntry[],
): RepositoryTreeNode[] {
  for (const entry of entries) {
    if (!isValidRepositoryTreeEntryPath(entry.path)) {
      throw new Error(`Invalid repository tree entry path "${entry.path}".`);
    }
  }

  const root: RepositoryTreeNode[] = [];
  const directories = new Map<string, RepositoryTreeDirectoryNode>();
  const directoryEntries = entries.filter((entry) => entry.type === "tree");

  for (const entry of directoryEntries) {
    if (directories.has(entry.path)) {
      continue;
    }

    directories.set(entry.path, {
      name: getNodeName(entry.path),
      path: entry.path,
      type: "directory",
      sha: entry.sha,
      ...(entry.size === undefined ? {} : { size: entry.size }),
      children: [],
    });
  }

  const attachedDirectories = new Set<string>();
  const directoriesByDepth = [...directoryEntries].sort(
    (first, second) => getPathDepth(first.path) - getPathDepth(second.path),
  );

  for (const entry of directoriesByDepth) {
    if (attachedDirectories.has(entry.path)) {
      continue;
    }

    const node = directories.get(entry.path);
    if (!node) {
      throw new Error(`Missing directory node for path "${entry.path}".`);
    }

    const parentPath = getParentPath(entry.path);
    if (parentPath === null) {
      root.push(node);
    } else {
      const parent = directories.get(parentPath);
      if (!parent) {
        throw new Error(
          `Repository tree is missing parent directory "${parentPath}".`,
        );
      }

      parent.children.push(node);
    }

    attachedDirectories.add(entry.path);
  }

  for (const entry of entries) {
    if (entry.type !== "blob") {
      continue;
    }

    const node: RepositoryTreeFileNode = {
      name: getNodeName(entry.path),
      path: entry.path,
      type: "file",
      sha: entry.sha,
      ...(entry.size === undefined ? {} : { size: entry.size }),
    };
    const parentPath = getParentPath(entry.path);

    if (parentPath === null) {
      root.push(node);
      continue;
    }

    const parent = directories.get(parentPath);
    if (!parent) {
      throw new Error(
        `Repository tree is missing parent directory "${parentPath}".`,
      );
    }

    parent.children.push(node);
  }

  return root;
}

function getNodeName(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (!name) {
    throw new Error("Repository tree entry path must not be empty.");
  }

  return name;
}

function isValidRepositoryTreeEntryPath(path: string): boolean {
  return (
    path.length > 0 &&
    !path.startsWith("/") &&
    !path.endsWith("/") &&
    !path.split("/").some((segment) => segment.length === 0)
  );
}

function getParentPath(path: string): string | null {
  const separatorIndex = path.lastIndexOf("/");
  return separatorIndex === -1 ? null : path.slice(0, separatorIndex);
}

function getPathDepth(path: string): number {
  return path.split("/").length;
}
