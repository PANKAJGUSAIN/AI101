import { useState } from 'react'

import { RepositoryTreeItem } from './RepositoryTreeItem'

import {
  countRepositoryFiles,
  filterRepositoryTree,
} from './helper'

import type { RepositoryTreeNode } from '../../types'

import './RepositoryExplorer.scss'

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
    <aside aria-label="Repository explorer" className="repositoryExplorer">
      <header className="repositoryExplorerHeader">
        <p className="repositoryExplorerKicker">Explorer</p>
        <div className="repositoryExplorerHeading">
          <h2>{repositoryName}</h2>
          <span>{fileCount.toLocaleString()} files</span>
        </div>
      </header>

      <label className="repositoryExplorerSearch">
        <span aria-hidden="true">⌕</span>
        <span className="visuallyHidden">Filter repository files</span>
        <input
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a file..."
          type="search"
          value={query}
        />
      </label>

      <nav aria-label="Repository files" className="repositoryExplorerTree">
        {visibleTree.length > 0 ? (
          <ul className="repositoryTreeList">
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
          <p className="repositoryExplorerEmpty">
            {query.trim() ? 'No matching files.' : 'No files found.'}
          </p>
        )}
      </nav>

      <footer className="repositoryExplorerFooter">
        <span aria-hidden="true">⑂</span>
        <span>Repository files</span>
      </footer>
    </aside>
  )
}
