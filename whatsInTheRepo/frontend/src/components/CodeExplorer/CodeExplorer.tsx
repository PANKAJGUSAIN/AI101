import { useRepositoryHeaderData } from '../RepositoryHeader/RepositoryHeaderContext'

import styles from "./CodeExplorer.module.scss"

export function CodeExplorer() {
  const repository = useRepositoryHeaderData()

  return (
    <aside className={styles.codeExplorer} aria-label="Code explorer">
      <header className={styles.codeExplorerHeader}>
        <div className={styles.codeExplorerTitle}>
          <span aria-hidden="true">‹›</span>
          <h2>Code Explorer</h2>
        </div>
        <button aria-label="Expand code explorer" className={styles.explorerExpand} type="button">
          ⛶
        </button>
      </header>

      <div className={styles.fileBrowserHeading}>
        <span>Files</span>
        <span>{repository.fileCount.toLocaleString()} indexed</span>
      </div>

      <label className={styles.fileSearch}>
        <span aria-hidden="true">⌕</span>
        <span className={styles.visuallyHidden}>Find a repository file</span>
        <input placeholder="Find file..." type="search" />
      </label>

      <nav aria-label="Repository files" className={styles.fileTree}>
        <details className={styles.fileTreeFolder} open>
          <summary>
            <span className={styles.treeChevron}>⌄</span>
            <span className={styles.folderIcon}>▰</span>
            <span>react</span>
          </summary>
          <details className={`${styles.fileTreeFolder} ${styles.nestedFolder}`} open>
            <summary>
              <span className={styles.treeChevron}>⌄</span>
              <span className={styles.folderIcon}>▰</span>
              <span>packages</span>
            </summary>
            <details className={`${styles.fileTreeFolder} ${styles.nestedFolder}`} open>
              <summary>
                <span className={styles.treeChevron}>⌄</span>
                <span className={styles.folderIcon}>▰</span>
                <span>react</span>
              </summary>
              <div className={styles.fileTreeItem}>
                <span className={styles.fileIcon}>JS</span>
                <span>index.js</span>
              </div>
              <div className={styles.fileTreeItem}>
                <span className={styles.fileIcon}>JS</span>
                <span>ReactClient.js</span>
              </div>
            </details>
            <details className={`${styles.fileTreeFolder} ${styles.nestedFolder}`}>
              <summary>
                <span className={styles.treeChevron}>›</span>
                <span className={styles.folderIcon}>▰</span>
                <span>react-dom</span>
              </summary>
            </details>
          </details>
          <details className={`${styles.fileTreeFolder} ${styles.nestedFolder}`}>
            <summary>
              <span className={styles.treeChevron}>›</span>
              <span className={styles.folderIcon}>▰</span>
              <span>scripts</span>
            </summary>
          </details>
          <div className={styles.fileTreeItem}>
            <span className={`${styles.fileIcon} ${styles.neutralFileIcon}`}>◻</span>
            <span>package.json</span>
          </div>
          <div className={styles.fileTreeItem}>
            <span className={`${styles.fileIcon} ${styles.neutralFileIcon}`}>◻</span>
            <span>README.md</span>
          </div>
        </details>
      </nav>

      <footer className={styles.codeExplorerFooter}>
        <span aria-hidden="true">⑂</span>
        <span>main</span>
      </footer>
    </aside>
  )
}
