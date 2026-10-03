import { useRepositoryHeaderData } from '../RepositoryHeader/RepositoryHeaderContext'

import './ChatWorkspace.scss'

const suggestedQuestions = [
  { icon: '▣', text: 'What does this project do?' },
  { icon: '▱', text: 'Explain the folder structure.' },
  { icon: '⌑', text: 'How does authentication work?' },
  { icon: '⌘', text: 'How does the frontend communicate with the backend?' },
  { icon: '☷', text: 'Where is the API configuration defined?' },
]

export function ChatWorkspace() {
  const repository = useRepositoryHeaderData()

  return (
    <main className="chatWorkspace">
      <header className="chatToolbar">
        <div className="chatBreadcrumb">
          <span aria-hidden="true" className="chatIcon">
            ◉
          </span>
          <strong>Chat</strong>
          <span className="breadcrumbDivider">/</span>
          <span>New conversation</span>
        </div>
        <span className="explorerToolbarTag">
          <span aria-hidden="true">◫</span>
          Code Explorer
        </span>
      </header>
      <section className="chatBody" aria-label="Chat workspace">
        <div className="emptyState">
          <span aria-hidden="true" className="emptyStateIcon">
            ✧
          </span>
          <p className="emptyStateEyebrow">Repository ready</p>
          <h1>Ask me anything about this codebase.</h1>
          <p className="emptyStateDescription">
            Get to know {repository.repositoryName} with answers grounded in
            source code.
          </p>
          <div className="suggestionList">
            <p className="suggestionLabel">Suggested questions</p>
            {suggestedQuestions.map(({ icon, text }) => (
              <div className="suggestionItem" key={text}>
                <span aria-hidden="true">{icon}</span>
                <span>{text}</span>
                <span aria-hidden="true" className="suggestionArrow">
                  →
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <footer className="chatComposer">
        <div className="composerInputRow">
          <input
            aria-label="Ask a question about this repository"
            className="composerInput"
            placeholder="Ask a question about this repository..."
            type="text"
          />
          <button className="composerSendButton" type="button">
            <span aria-hidden="true">↑</span>
            Send
          </button>
        </div>
        <p className="composerHint">
          Answers are grounded in indexed source files.
        </p>
      </footer>
    </main>
  )
}
