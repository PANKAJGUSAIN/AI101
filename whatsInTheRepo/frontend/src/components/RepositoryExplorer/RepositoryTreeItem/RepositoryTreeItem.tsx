import { useState } from 'react'

import { getRepositoryFileIcon } from '../helper'

import type { RepositoryTreeNode } from '../../../types'

import './RepositoryTreeItem.scss'

interface RepositoryTreeItemProps {
  node: RepositoryTreeNode
  depth: number
  expandAll: boolean
  selectedFilePath: string | null
  onSelectFile: (path: string) => void
}

export function RepositoryTreeItem({
  node,
  depth,
  expandAll,
  selectedFilePath,
  onSelectFile,
}: RepositoryTreeItemProps) {
  const [isManuallyExpanded, setIsManuallyExpanded] = useState(depth < 2)
  const isExpanded = expandAll || isManuallyExpanded

  if (node.type === 'directory') {
    return (
      <li className="repositoryTreeNode">
        <button
          aria-expanded={isExpanded}
          className="repositoryTreeButton repositoryTreeDirectory"
          onClick={() => setIsManuallyExpanded((expanded) => !expanded)}
          type="button"
        >
          <span aria-hidden="true" className="repositoryTreeChevron">
            {isExpanded ? '⌄' : '›'}
          </span>
          <span aria-hidden="true" className="repositoryTreeFolderIcon">
            ▰
          </span>
          <span className="repositoryTreeName">{node.name}</span>
        </button>
        {isExpanded && node.children.length > 0 && (
          <ul className="repositoryTreeChildren">
            {node.children.map((child) => (
              <RepositoryTreeItem
                depth={depth + 1}
                expandAll={expandAll}
                key={child.path}
                node={child}
                onSelectFile={onSelectFile}
                selectedFilePath={selectedFilePath}
              />
            ))}
          </ul>
        )}
      </li>
    )
  }

  const isSelected = node.path === selectedFilePath
  const icon = getRepositoryFileIcon(node.name)

  return (
    <li className="repositoryTreeNode">
      <button
        aria-pressed={isSelected}
        className={`repositoryTreeButton repositoryTreeFile${isSelected ? ' isSelected' : ''}`}
        onClick={() => onSelectFile(node.path)}
        type="button"
      >
        <span
          aria-hidden="true"
          className={`repositoryTreeFileIcon repositoryTreeFileIcon--${icon.tone}`}
        >
          {icon.label}
        </span>
        <span className="repositoryTreeName">{node.name}</span>
      </button>
    </li>
  )
}
