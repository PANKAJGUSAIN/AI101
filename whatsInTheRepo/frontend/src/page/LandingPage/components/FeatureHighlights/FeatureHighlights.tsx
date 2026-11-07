import { FileCode2, MessageSquareText } from "lucide-react";

import styles from "./FeatureHighlights.module.scss";

export function FeatureHighlights() {
  return (
    <section
      aria-labelledby="rm-example-title"
      className={styles.example}
      id="how-it-works"
    >
      <div className={styles.answer}>
        <div className={styles.caption}>
          <MessageSquareText aria-hidden="true" size={18} />
          Example from RepoMind
        </div>
        <h2 id="rm-example-title">What happens when I submit a repository?</h2>
        <p>
          The form checks your GitHub URL, then opens the indexing page to
          prepare the file tree.
        </p>
      </div>

      <figure className={styles.excerpt}>
        <figcaption>
          <FileCode2 aria-hidden="true" size={18} />
          LandingHero.tsx
        </figcaption>
        <pre>
          <code>
            <span data-line="22"><b>function</b> navigateToIndexing() {"{"}</span>
            <mark data-line="23">{"  "}navigate(<em>"/indexing"</em>);</mark>
            <span data-line="24">{"}"}</span>
          </code>
        </pre>
      </figure>
    </section>
  );
}
