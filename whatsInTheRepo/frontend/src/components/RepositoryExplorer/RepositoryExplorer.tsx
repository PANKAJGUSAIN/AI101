import { useState } from 'react'

import { RepositoryTreeItem } from './RepositoryTreeItem'

import {
  countRepositoryFiles,
  filterRepositoryTree,
} from './helper'

import type { RepositoryTreeNode } from '../../types'

import styles from "./RepositoryExplorer.module.scss"

interface RepositoryExplorerProps {
  repositoryName: string
  tree: RepositoryTreeNode[]
  selectedFilePath: string | null
  onSelectFile: (path: string) => void
}

export function RepositoryExplorer({
  repositoryName,
  tree,
  selectedFilePath,
  onSelectFile,
}: RepositoryExplorerProps) {
  const [query, setQuery] = useState('')
  const visibleTree = filterRepositoryTree(tree, query)
  const fileCount = countRepositoryFiles(tree)

  return (
    <aside aria-label="Repository explorer" className={styles.repositoryExplorer}>
      <header className={styles.repositoryExplorerHeader}>
        <p className={styles.repositoryExplorerKicker}>Explorer</p>
        <div className={styles.repositoryExplorerHeading}>
          <h2>{repositoryName}</h2>
          <span>{fileCount.toLocaleString()} files</span>
        </div>
      </header>

      <label className={styles.repositoryExplorerSearch}>
        <span aria-hidden="true">⌕</span>
        <span className={styles.visuallyHidden}>Filter repository files</span>
        <input
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a file..."
          type="search"
          value={query}
        />
      </label>

      <nav aria-label="Repository files" className={styles.repositoryExplorerTree}>
        {visibleTree.length > 0 ? (
          <ul className={styles.repositoryTreeList}>
            {visibleTree.map((node) => (
              <RepositoryTreeItem
                depth={0}
                expandAll={query.trim().length > 0}
                key={node.path}
                node={node}
                onSelectFile={onSelectFile}
                selectedFilePath={selectedFilePath}
              />
            ))}
          </ul>
        ) : (
          <p className={styles.repositoryExplorerEmpty}>
            {query.trim() ? 'No matching files.' : 'No files found.'}
          </p>
        )}
      </nav>

      <footer className={styles.repositoryExplorerFooter}>
        <span aria-hidden="true">⑂</span>
        <span>Repository files</span>
      </footer>
    </aside>
  )
}
