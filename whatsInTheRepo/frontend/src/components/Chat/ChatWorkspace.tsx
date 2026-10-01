export function ChatWorkspace() {
  return (
    <main className="chat-workspace panel">
      <header className="workspace-header">
        <p className="panel-kicker">Repository assistant</p>
        <h1 className="panel-title">Chat workspace</h1>
      </header>
      <section
        className="workspace-placeholder"
        aria-label="Chat workspace placeholder"
      >
        <p className="placeholder-copy">
          The repository conversation workspace will appear here.
        </p>
      </section>
    </main>
  )
}
