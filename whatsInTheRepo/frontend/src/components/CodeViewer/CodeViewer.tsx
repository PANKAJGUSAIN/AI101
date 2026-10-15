import Editor from "@monaco-editor/react"

import styles from "./CodeViewer.module.scss"

import { useRepositoryWorkspaceData } from '../RepositoryHeader/RepositoryHeaderContext'

function getLanguage(filePath: string): string {
  const extension = filePath.split('.').pop()?.toLowerCase()

  const languages: Record<string, string> = {
    css: 'css',
    html: 'html',
    java: 'java',
    js: 'javascript',
    json: 'json',
    jsx: 'javascript',
    md: 'markdown',
    py: 'python',
    scss: 'scss',
    ts: 'typescript',
    tsx: 'typescript',
  }

  return extension ? (languages[extension] ?? 'plaintext') : 'plaintext'
}

export function CodeViewer() {
  const {
    activeFilePath,
    fileContents,
    fileContentsError,
    isLoadingFileContents,
    selectedFiles,
    onActivateFile,
    onSelectFile,
  } = useRepositoryWorkspaceData()
  const activeFile =
    selectedFiles.find((file) => file.path === activeFilePath) ??
    selectedFiles[selectedFiles.length - 1]
  const fileName = activeFile?.path.split('/').pop()
  const activeFileContent = activeFilePath
    ? fileContents[activeFilePath]
    : undefined

  return (
    <section aria-label="Code viewer" className={styles.codeViewer}>
      <header className={styles.codeViewerToolbar}>
        <div className={styles.codeViewerTitle}>
          <span aria-hidden="true">‹›</span>
          <h2>Code</h2>
        </div>
        <span className={styles.codeViewerLanguage}>
          {selectedFiles.length === 0
            ? 'No file selected'
            : selectedFiles.length === 1
              ? fileName
              : `${selectedFiles.length} files selected`}
        </span>
      </header>

      {selectedFiles.length > 0 ? (
        <div className={styles.codeViewerContent}>
          <nav aria-label="File location" className={styles.codeViewerBreadcrumb}>
            {selectedFiles.map((file) => (
              <span
                className={`${styles.codeViewerFileTab}${file.path === activeFile?.path ? ` ${styles.codeViewerFileTabActive}` : ""}`}
                key={`${file.repositoryId}:${file.path}`}
              >
                <button
                  className={styles.codeViewerFileNameButton}
                  onClick={() => onActivateFile(file.path)}
                  type="button"
                >
                  {file.path.split('/').pop()}
                </button>
                <span
                  className={styles.codeViewerFileTooltip}
                  role="tooltip"
                >
                  {file.path}
                </span>
                <button
                  aria-label={`Close ${file.path.split('/').pop()}`}
                  onClick={() => onSelectFile(file.path)}
                  type="button"
                >
                  ×
                </button>
              </span>
            ))}
          </nav>
          {isLoadingFileContents && !activeFileContent ? (
            <div className={styles.codeViewerState}>
              <p>Loading file content...</p>
            </div>
          ) : fileContentsError ? (
            <div className={styles.codeViewerState} role="alert">
              <p>{fileContentsError}</p>
            </div>
          ) : activeFileContent?.success ? (
            <div className={styles.codeViewerEditor}>
              <Editor
                height="100%"
                language={getLanguage(activeFile?.path ?? '')}
                loading="Loading code editor..."
                options={{
                  minimap: { enabled: false },
                  readOnly: true,
                  scrollBeyondLastLine: false,
                }}
                path={activeFile?.path}
                theme="vs-dark"
                value={activeFileContent.content}
              />
            </div>
          ) : (
            <div className={styles.codeViewerState} role="alert">
              <p>
                {activeFileContent?.success === false
                  ? activeFileContent.error
                  : 'File content is unavailable.'}
              </p>
            </div>
          )}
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
