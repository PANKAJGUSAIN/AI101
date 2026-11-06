import { useRepositoryHeaderData } from '../RepositoryHeader/RepositoryHeaderContext'
import { getIndexingChatMessage } from '../RepositoryWorkspace/indexingPresentation'

import type { RepositoryIndexingState } from '../../hooks/useRepositoryIndexing'

import styles from "./ChatWorkspace.module.scss"

const suggestedQuestions = [
  { icon: '▣', text: 'What does this project do?' },
  { icon: '▱', text: 'Explain the folder structure.' },
  { icon: '⌑', text: 'How does authentication work?' },
  { icon: '⌘', text: 'How does the frontend communicate with the backend?' },
  { icon: '☷', text: 'Where is the API configuration defined?' },
]

export function ChatWorkspace({ indexing }: { indexing: RepositoryIndexingState }) {
  const repository = useRepositoryHeaderData()

  return (
    <main className={styles.chatWorkspace}>
      <header className={styles.chatToolbar}>
        <div className={styles.chatBreadcrumb}>
          <span aria-hidden="true" className={styles.chatIcon}>
            ◉
          </span>
          <strong>Chat</strong>
          <span className={styles.breadcrumbDivider}>/</span>
          <span>New conversation</span>
        </div>
        <span className={styles.explorerToolbarTag}>
          <span aria-hidden="true">◫</span>
          Code Explorer
        </span>
      </header>
      <section className={styles.chatBody} aria-label="Chat workspace">
        <div className={styles.emptyState}>
          <span aria-hidden="true" className={styles.emptyStateIcon}>
            ✧
          </span>
          <p className={styles.emptyStateEyebrow}>
            {indexing.indexingStatus === 'completed' ? 'Repository ready' : 'Repository workspace'}
          </p>
          <h1>Ask me anything about this codebase.</h1>
          <p className={styles.emptyStateDescription}>
            Get to know {repository.repositoryName} with answers grounded in
            source code.
          </p>
          <p className={styles.indexingMessage} role="status">
            {getIndexingChatMessage(indexing.indexingStatus)}
          </p>
          <div className={styles.suggestionList}>
            <p className={styles.suggestionLabel}>Suggested questions</p>
            {suggestedQuestions.map(({ icon, text }) => (
              <div className={styles.suggestionItem} key={text}>
                <span aria-hidden="true">{icon}</span>
                <span>{text}</span>
                <span aria-hidden="true" className={styles.suggestionArrow}>
                  →
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <footer className={styles.chatComposer}>
        <div className={styles.composerInputRow}>
          <input
            aria-label="Ask a question about this repository"
            className={styles.composerInput}
            placeholder="Ask a question about this repository..."
            type="text"
          />
          <button className={styles.composerSendButton} type="button">
            <span aria-hidden="true">↑</span>
            Send
          </button>
        </div>
        <p className={styles.composerHint}>
          Answers are grounded in indexed source files.
        </p>
      </footer>
    </main>
  )
}
