import type { RepositoryTreeNode } from "../../types";

export interface RepositoryFileIcon {
  label: string;
  tone: "typescript" | "javascript" | "markup" | "style" | "data" | "default";
}

export function countRepositoryFiles(tree: RepositoryTreeNode[]): number {
  return tree.reduce(
    (count, node) =>
      count + (node.type === "file" ? 1 : countRepositoryFiles(node.children)),
    0,
  );
}

export function filterRepositoryTree(
  tree: RepositoryTreeNode[],
  query: string,
): RepositoryTreeNode[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return tree;
  }

  const filteredTree: RepositoryTreeNode[] = [];
  for (const node of tree) {
    const matchesNode =
      node.name.toLocaleLowerCase().includes(normalizedQuery) ||
      node.path.toLocaleLowerCase().includes(normalizedQuery);

    if (node.type === "file") {
      if (matchesNode) {
        filteredTree.push(node);
      }
      continue;
    }

    if (matchesNode) {
      filteredTree.push(node);
      continue;
    }

    const children = filterRepositoryTree(node.children, normalizedQuery);
    if (children.length > 0) {
      filteredTree.push({ ...node, children });
    }
  }

  return filteredTree;
}

export function getRepositoryFileIcon(fileName: string): RepositoryFileIcon {
  const extension = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();

  switch (extension) {
    case "ts":
    case "tsx":
      return { label: "TS", tone: "typescript" };
    case "js":
    case "jsx":
      return { label: "JS", tone: "javascript" };
    case "html":
    case "md":
    case "mdx":
      return { label: extension === "html" ? "HT" : "MD", tone: "markup" };
    case "css":
    case "scss":
      return { label: "CS", tone: "style" };
    case "json":
    case "yaml":
    case "yml":
      return { label: extension === "json" ? "{}" : "Y", tone: "data" };
    default:
      return { label: "·", tone: "default" };
  }
}
