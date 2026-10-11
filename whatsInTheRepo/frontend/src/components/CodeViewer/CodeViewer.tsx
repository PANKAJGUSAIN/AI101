import styles from "./CodeViewer.module.scss"

interface CodeViewerProps {
  selectedFilePath: string | null
}

export function CodeViewer({ selectedFilePath }: CodeViewerProps) {
  const fileName = selectedFilePath?.split('/').pop()

  return (
    <section aria-label="Code viewer" className={styles.codeViewer}>
      <header className={styles.codeViewerToolbar}>
        <div className={styles.codeViewerTitle}>
          <span aria-hidden="true">‹›</span>
          <h2>Code</h2>
        </div>
        <span className={styles.codeViewerLanguage}>
          {selectedFilePath ? fileName : 'No file selected'}
        </span>
      </header>

      {selectedFilePath ? (
        <div className={styles.codeViewerContent}>
          <nav aria-label="File location" className={styles.codeViewerBreadcrumb}>
            {selectedFilePath.split('/').map((segment, index, segments) => (
              <span key={`${segment}-${index}`}>
                {segment}
                {index < segments.length - 1 && (
                  <span aria-hidden="true" className={styles.codeViewerSeparator}>
                    /
                  </span>
                )}
              </span>
            ))}
          </nav>
          <div className={styles.codeViewerPlaceholder}>
            <span aria-hidden="true">⌘</span>
            <p>File content preview is not available yet.</p>
          </div>
        </div>
      ) : (
        <div className={styles.codeViewerEmpty}>
          <span aria-hidden="true">‹›</span>
          <p>Select a file from the repository explorer to view it here.</p>
        </div>
      )}
    </section>
  )
}
