import './CodeViewer.scss'

interface CodeViewerProps {
  selectedFilePath: string | null
}

export function CodeViewer({ selectedFilePath }: CodeViewerProps) {
  const fileName = selectedFilePath?.split('/').pop()

  return (
    <section aria-label="Code viewer" className="codeViewer">
      <header className="codeViewerToolbar">
        <div className="codeViewerTitle">
          <span aria-hidden="true">‹›</span>
          <h2>Code</h2>
        </div>
        <span className="codeViewerLanguage">
          {selectedFilePath ? fileName : 'No file selected'}
        </span>
      </header>

      {selectedFilePath ? (
        <div className="codeViewerContent">
          <nav aria-label="File location" className="codeViewerBreadcrumb">
            {selectedFilePath.split('/').map((segment, index, segments) => (
              <span key={`${segment}-${index}`}>
                {segment}
                {index < segments.length - 1 && (
                  <span aria-hidden="true" className="codeViewerSeparator">
                    /
                  </span>
                )}
              </span>
            ))}
          </nav>
          <div className="codeViewerPlaceholder">
            <span aria-hidden="true">⌘</span>
            <p>File content preview is not available yet.</p>
          </div>
        </div>
      ) : (
        <div className="codeViewerEmpty">
          <span aria-hidden="true">‹›</span>
          <p>Select a file from the repository explorer to view it here.</p>
        </div>
      )}
    </section>
  )
}
