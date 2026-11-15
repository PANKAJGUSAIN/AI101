import { ChevronsLeft, FolderTree, GitBranch, Search } from "lucide-react";
import { useState, type Ref } from "react";

import { RepositoryTreeItem } from "./RepositoryTreeItem";

import { useRepositoryWorkspaceData } from "../RepositoryHeader/RepositoryHeaderContext";

import { filterRepositoryTree } from "./helper";

import styles from "./RepositoryExplorer.module.scss";

export function RepositoryExplorer({ hidden, onCollapse, ref }: { hidden: boolean; onCollapse: () => void; ref: Ref<HTMLElement> }) {
  const { repository, tree } = useRepositoryWorkspaceData();

  const [query, setQuery] = useState("");

  const visibleTree = filterRepositoryTree(tree, query);

  return (
    <aside
      aria-label="Repository explorer"
      className={styles.repositoryExplorer}
      hidden={hidden}
      id="repository-explorer"
      ref={ref}
    >
      <header className={styles.repositoryExplorerHeader}>
        <FolderTree aria-hidden="true" size={18} />
        <h2 title={repository.repositoryName}>{repository.repositoryName}</h2>
        <button aria-label="Hide explorer" className={styles.repositoryExplorerToggle} id="hide-repository-explorer" onClick={onCollapse} title="Hide explorer" type="button">
          <ChevronsLeft aria-hidden="true" size={16} />
        </button>
      </header>

      <label className={styles.repositoryExplorerSearch}>
        <Search aria-hidden="true" size={17} />
        <input
          aria-label="Filter repository files"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a file"
          type="search"
          value={query}
        />
      </label>

      <nav
        aria-label="Repository files"
        className={styles.repositoryExplorerTree}
      >
        {visibleTree.length > 0 ? (
          <ul className={styles.repositoryTreeList}>
            {visibleTree.map((node) => (
              <RepositoryTreeItem
                depth={0}
                expandAll={query.trim().length > 0}
                key={node.path}
                node={node}
              />
            ))}
          </ul>
        ) : (
          <p className={styles.repositoryExplorerEmpty}>
            {query.trim() ? "No matching files." : "No files found."}
          </p>
        )}
      </nav>

      <footer className={styles.repositoryExplorerFooter}>
        <GitBranch aria-hidden="true" size={16} />
        <span>{repository.defaultBranch}</span>
      </footer>
    </aside>
  );
}
