import { RepositoryHeader } from '../RepositoryHeader'

import './ChatWorkspace.scss'

export function ChatWorkspace() {
  return (
    <main className="chatWorkspace panel">
      <RepositoryHeader />
      <header className="workspaceHeader">
        <p className="panelKicker">Repository assistant</p>
        <h1 className="panelTitle">Chat workspace</h1>
      </header>
      <section
        className="workspacePlaceholder"
        aria-label="Chat workspace placeholder"
      >
        <p className="placeholderCopy">
          The repository conversation workspace will appear here.
        </p>
      </section>
    </main>
  )
}
