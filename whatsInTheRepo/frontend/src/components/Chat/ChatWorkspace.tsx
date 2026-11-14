import {
  ArrowUp,
  AudioLines,
  BookOpen,
  Cable,
  FolderTree,
  LockKeyhole,
  MessageSquareText,
  Mic,
  Settings2,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { useRepositoryHeaderData } from "../RepositoryHeader/RepositoryHeaderContext";

import { useSpeechRecognition } from "../../hooks/useSpeechRecognition";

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

function resizeComposer(input: HTMLTextAreaElement) {
  const row = input.parentElement;
  const style = getComputedStyle(input);
  const singleLineHeight = Math.max(
    parseFloat(style.minHeight) || 0,
    (parseFloat(style.lineHeight) || 0) +
      (parseFloat(style.paddingTop) || 0) +
      (parseFloat(style.paddingBottom) || 0),
  );

  input.style.height = "auto";
  if (row) {
    row.dataset.multiline = "false";
  }

  const isMultiline = input.value.includes("\n") || input.scrollHeight > singleLineHeight;

  if (row) {
    row.dataset.multiline = String(isMultiline);
  }

  if (input.scrollHeight > 0) {
    input.style.height = `${input.scrollHeight}px`;
  }
}

export function ChatWorkspace({ indexing }: { indexing: RepositoryIndexingState }) {
  const repository = useRepositoryHeaderData();

  const [message, setMessage] = useState("");

  const composerInput = useRef<HTMLTextAreaElement>(null);
  const voiceBase = useRef("");

  const speech = useSpeechRecognition((transcript) => {
    setMessage(voiceBase.current ? `${voiceBase.current} ${transcript}` : transcript);
  });

  function toggleVoice() {
    if (speech.isListening) {
      speech.stop();

      return;
    }

    voiceBase.current = message.trimEnd();
    speech.start();
  }

  useLayoutEffect(() => {
    if (composerInput.current) {
      resizeComposer(composerInput.current);
    }
  }, [message]);

  useLayoutEffect(() => {
    const row = composerInput.current?.parentElement;

    if (!row || typeof ResizeObserver === "undefined") {
      return;
    }

    let width = row.getBoundingClientRect().width;
    const observer = new ResizeObserver(() => {
      const nextWidth = row.getBoundingClientRect().width;

      if (nextWidth !== width) {
        width = nextWidth;
        if (composerInput.current) {
          resizeComposer(composerInput.current);
        }
      }
    });

    observer.observe(row);

    return () => observer.disconnect();
  }, []);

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
          <textarea
            aria-label="Ask a question about this repository"
            className={styles.composerInput}
            onChange={(event) => {
              speech.cancel();
              setMessage(event.target.value);
            }}
            placeholder="Ask a question"
            ref={composerInput}
            rows={1}
            value={message}
          />
          <button
            aria-label={speech.isListening ? "Stop voice input" : "Start voice input"}
            aria-pressed={speech.isListening}
            className={styles.composerMicButton}
            onClick={toggleVoice}
            title={speech.isListening ? "Stop voice input" : "Start voice input"}
            type="button"
          >
            {speech.isListening ? <AudioLines aria-hidden="true" size={18} /> : <Mic aria-hidden="true" size={18} />}
          </button>
          <button className={styles.composerSendButton} type="button">
            <ArrowUp aria-hidden="true" size={16} />
            Send
          </button>
        </div>
        {speech.isListening && <p className={styles.composerHint} role="status">Listening… speak now.</p>}
        {speech.error && <p className={styles.composerError} role="alert">{speech.error}</p>}
        <p className={styles.composerHint}>
          Answers are grounded in indexed source files.
        </p>
      </footer>
    </main>
  );
}
