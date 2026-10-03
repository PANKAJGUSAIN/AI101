import { useRepositoryHeaderData } from '../RepositoryHeader/RepositoryHeaderContext'

import './CodeExplorer.scss'

export function CodeExplorer() {
  const repository = useRepositoryHeaderData()

  return (
    <aside className="codeExplorer" aria-label="Code explorer">
      <header className="codeExplorerHeader">
        <div className="codeExplorerTitle">
          <span aria-hidden="true">‹›</span>
          <h2>Code Explorer</h2>
        </div>
        <button aria-label="Expand code explorer" className="explorerExpand" type="button">
          ⛶
        </button>
      </header>

      <div className="fileBrowserHeading">
        <span>Files</span>
        <span>{repository.fileCount.toLocaleString()} indexed</span>
      </div>

      <label className="fileSearch">
        <span aria-hidden="true">⌕</span>
        <span className="visuallyHidden">Find a repository file</span>
        <input placeholder="Find file..." type="search" />
      </label>

      <nav aria-label="Repository files" className="fileTree">
        <details className="fileTreeFolder" open>
          <summary>
            <span className="treeChevron">⌄</span>
            <span className="folderIcon">▰</span>
            <span>react</span>
          </summary>
          <details className="fileTreeFolder nestedFolder" open>
            <summary>
              <span className="treeChevron">⌄</span>
              <span className="folderIcon">▰</span>
              <span>packages</span>
            </summary>
            <details className="fileTreeFolder nestedFolder" open>
              <summary>
                <span className="treeChevron">⌄</span>
                <span className="folderIcon">▰</span>
                <span>react</span>
              </summary>
              <div className="fileTreeItem">
                <span className="fileIcon">JS</span>
                <span>index.js</span>
              </div>
              <div className="fileTreeItem">
                <span className="fileIcon">JS</span>
                <span>ReactClient.js</span>
              </div>
            </details>
            <details className="fileTreeFolder nestedFolder">
              <summary>
                <span className="treeChevron">›</span>
                <span className="folderIcon">▰</span>
                <span>react-dom</span>
              </summary>
            </details>
          </details>
          <details className="fileTreeFolder nestedFolder">
            <summary>
              <span className="treeChevron">›</span>
              <span className="folderIcon">▰</span>
              <span>scripts</span>
            </summary>
          </details>
          <div className="fileTreeItem">
            <span className="fileIcon neutralFileIcon">◻</span>
            <span>package.json</span>
          </div>
          <div className="fileTreeItem">
            <span className="fileIcon neutralFileIcon">◻</span>
            <span>README.md</span>
          </div>
        </details>
      </nav>

      <footer className="codeExplorerFooter">
        <span aria-hidden="true">⑂</span>
        <span>main</span>
      </footer>
    </aside>
  )
}
