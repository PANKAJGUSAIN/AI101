import {
  ArrowUp,
  BookOpen,
  Cable,
  FolderTree,
  LockKeyhole,
  MessageSquareText,
  Settings2,
} from "lucide-react";

import { useRepositoryHeaderData } from "../RepositoryHeader/RepositoryHeaderContext";

import { getIndexingChatMessage } from "../RepositoryWorkspace/indexingPresentation";

import type { RepositoryIndexingState } from "../../hooks/useRepositoryIndexing";

import styles from "./ChatWorkspace.module.scss";

const suggestedQuestions = [
  { icon: BookOpen, text: "What does this project do?" },
  { icon: FolderTree, text: "Explain the folder structure." },
  { icon: LockKeyhole, text: "How does authentication work?" },
  { icon: Cable, text: "How does the frontend communicate with the backend?" },
  { icon: Settings2, text: "Where is the API configuration defined?" },
];

export function ChatWorkspace({ indexing }: { indexing: RepositoryIndexingState }) {
  const repository = useRepositoryHeaderData();

  return (
    <main className={styles.chatWorkspace}>
      <header className={styles.chatToolbar}>
        <MessageSquareText aria-hidden="true" size={18} />
        <strong>Chat</strong>
        <span>
          {indexing.indexingStatus === "completed" ? "Repository ready" : "Repository workspace"}
        </span>
      </header>
      <section className={styles.chatBody} aria-label="Chat workspace">
        <h1>Ask about the code</h1>
        <p>Explore how {repository.repositoryName} works.</p>
        <p className={styles.indexingMessage} role="status">
          {getIndexingChatMessage(indexing.indexingStatus)}
        </p>
        <h2>Suggested questions</h2>
        <ul className={styles.suggestionList}>
          {suggestedQuestions.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon aria-hidden="true" size={17} />
              {text}
            </li>
          ))}
        </ul>
      </section>
      <footer className={styles.chatComposer}>
        <div className={styles.composerInputRow}>
          <input
            aria-label="Ask a question about this repository"
            className={styles.composerInput}
            placeholder="Ask about this repository"
            type="text"
          />
          <button className={styles.composerSendButton} type="button">
            <ArrowUp aria-hidden="true" size={16} />
            Send
          </button>
        </div>
        <p className={styles.composerHint}>
          Answers are grounded in indexed source files.
        </p>
      </footer>
    </main>
  );
}
