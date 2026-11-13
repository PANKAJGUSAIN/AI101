import Editor from '@monaco-editor/react'
import { CodeXml, FileCode2, X } from 'lucide-react'

import { useRepositoryWorkspaceData } from '../RepositoryHeader/RepositoryHeaderContext'

import { useTheme } from '../../context/ThemeContext'

import { MARS_REPOSITORY_EDITOR_THEME, REPOSITORY_EDITOR_THEME } from '../../constants'

import styles from './CodeViewer.module.scss'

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
  const { currentTheme } = useTheme()
  const {
    activeFilePath,
    fileContents,
    fileContentsError,
    isLoadingFileContents,
    selectedFiles,
    onActivateFile,
    onCloseFile,
  } = useRepositoryWorkspaceData()
  const activeFile =
    selectedFiles.find((file) => file.path === activeFilePath) ??
    selectedFiles[selectedFiles.length - 1]
  const fileName = activeFile?.path.split('/').pop()
  const activeFileContent = activeFilePath
    ? fileContents[activeFilePath]
    : undefined
  const editorTheme = currentTheme === 'mars' ? 'repomind-mars' : 'repomind'

  return (
    <section aria-label="Code viewer" className={styles.codeViewer}>
      <header className={styles.codeViewerToolbar}>
        <div className={styles.codeViewerTitle}>
          <CodeXml aria-hidden="true" size={19} />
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
                  onClick={() => onCloseFile(file.path)}
                  type="button"
                >
                  <X aria-hidden="true" size={15} />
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
                beforeMount={(monaco) => {
                  monaco.editor.defineTheme('repomind', REPOSITORY_EDITOR_THEME)
                  monaco.editor.defineTheme('repomind-mars', MARS_REPOSITORY_EDITOR_THEME)
                }}
                height="100%"
                language={getLanguage(activeFile?.path ?? '')}
                loading="Loading code editor..."
                options={{
                  fontFamily: '"IBM Plex Mono", monospace',
                  fontSize: 14,
                  lineHeight: 23,
                  padding: { top: 14, bottom: 14 },
                  minimap: { enabled: false },
                  readOnly: true,
                  scrollBeyondLastLine: false,
                }}
                path={activeFile?.path}
                theme={editorTheme}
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
          <FileCode2 aria-hidden="true" size={44} strokeWidth={1.4} />
          <h3>Open a file</h3>
          <p>Select a file in the explorer to read its source code here.</p>
        </div>
      )}
    </section>
  )
}
