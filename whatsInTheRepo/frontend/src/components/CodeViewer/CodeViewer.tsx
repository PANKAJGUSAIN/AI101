import Editor from '@monaco-editor/react'
import { FileCode2, FolderTree, X } from 'lucide-react'

import { useRepositoryWorkspaceData } from '../RepositoryHeader/RepositoryHeaderContext'

import styles from './CodeViewer.module.scss'

const REPOSITORY_EDITOR_THEME = {
  base: 'vs-dark' as const,
  inherit: true,
  colors: {
    'editor.background': '#2C2E39',
    'editor.foreground': '#E7E6EF',
    'editorLineNumber.foreground': '#BCBBC8',
    'editorLineNumber.activeForeground': '#FF9FC4',
    'editor.lineHighlightBackground': '#482F40',
    'editor.selectionBackground': '#68435C',
    'editorCursor.foreground': '#FF9FC4',
  },
  rules: [
    { token: 'keyword', foreground: 'FF9FC4' },
    { token: 'string', foreground: 'B1E3CB' },
    { token: 'type.identifier', foreground: 'B1DAF3' },
    { token: 'comment', foreground: 'BCBBC8' },
  ],
}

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

export function CodeViewer({ explorerCollapsed = false, onShowExplorer }: { explorerCollapsed?: boolean; onShowExplorer?: () => void }) {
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
  const activeFileContent = activeFilePath
    ? fileContents[activeFilePath]
    : undefined

  return (
    <section aria-label="Code viewer" className={`${styles.codeViewer} ${styles.editorBackground}`} data-explorer-collapsed={explorerCollapsed}>
      {explorerCollapsed && (
        <header className={styles.codeViewerToolbar}>
          <button aria-label="Show explorer" className={styles.codeViewerExplorerToggle} id="show-repository-explorer" onClick={onShowExplorer} title="Show explorer" type="button">
            <FolderTree aria-hidden="true" size={18} />
          </button>
        </header>
      )}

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
                beforeMount={(monaco) => monaco.editor.defineTheme('repomind', REPOSITORY_EDITOR_THEME)}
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
                theme="repomind"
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
