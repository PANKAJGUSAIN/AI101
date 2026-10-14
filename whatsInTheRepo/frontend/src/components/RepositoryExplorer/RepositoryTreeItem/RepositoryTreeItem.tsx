import { useState } from "react";

import { getRepositoryFileIcon } from "../helper";
import { useRepositoryWorkspaceData } from "../../RepositoryHeader/RepositoryHeaderContext";

import type { RepositoryTreeNode } from "../../../types";

import styles from "./RepositoryTreeItem.module.scss";

interface RepositoryTreeItemProps {
  node: RepositoryTreeNode;
  depth: number;
  expandAll: boolean;
}

export function RepositoryTreeItem({
  node,
  depth,
  expandAll,
}: RepositoryTreeItemProps) {
  const { repositoryId, selectedFiles, onSelectFile } =
    useRepositoryWorkspaceData();

  const [isManuallyExpanded, setIsManuallyExpanded] = useState(depth < 2);

  const isExpanded = expandAll || isManuallyExpanded;

  if (node.type === "directory") {
    return (
      <li className={styles.repositoryTreeNode}>
        <button
          aria-expanded={isExpanded}
          className={`${styles.repositoryTreeButton} repositoryTreeDirectory`}
          onClick={() => setIsManuallyExpanded((expanded) => !expanded)}
          type="button"
        >
          <span aria-hidden="true" className={styles.repositoryTreeChevron}>
            {isExpanded ? "⌄" : "›"}
          </span>
          <span aria-hidden="true" className={styles.repositoryTreeFolderIcon}>
            ▰
          </span>
          <span className={styles.repositoryTreeName}>{node.name}</span>
        </button>
        {isExpanded && node.children.length > 0 && (
          <ul className={styles.repositoryTreeChildren}>
            {node.children.map((child) => (
              <RepositoryTreeItem
                depth={depth + 1}
                expandAll={expandAll}
                key={child.path}
                node={child}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  const isSelected = selectedFiles.some(
    (file) => file.repositoryId === repositoryId && file.path === node.path,
  );
  const icon = getRepositoryFileIcon(node.name);

  return (
    <li className={styles.repositoryTreeNode}>
      <button
        aria-pressed={isSelected}
        className={`${styles.repositoryTreeButton} ${styles.repositoryTreeFile}${isSelected ? ` ${styles.isSelected}` : ""}`}
        onClick={() => onSelectFile(node.path)}
        type="button"
      >
        <span
          aria-hidden="true"
          className={`${styles.repositoryTreeFileIcon} ${styles[`repositoryTreeFileIcon--${icon.tone}`]}`}
        >
          {icon.label}
        </span>
        <span className={styles.repositoryTreeName}>{node.name}</span>
      </button>
    </li>
  );
}
