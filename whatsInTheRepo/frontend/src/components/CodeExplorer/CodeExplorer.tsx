import './CodeExplorer.scss'

export function CodeExplorer() {
  return (
    <aside className="codeExplorer panel" aria-label="Code explorer">
      <p className="panelKicker">Repository</p>
      <h2 className="panelTitle">Code explorer</h2>
      <p className="placeholderCopy">
        Repository files and code context will appear here.
      </p>
    </aside>
  )
}
