import { CircleCheck, History, SquareLibrary } from "lucide-react";
import { Link } from "react-router-dom";

import { repositoryPath } from "../../../../helper";

import { RECENT_REPOSITORIES } from "../../../../constants";

import styles from "./RecentlyExplored.module.scss";

export function RecentlyExplored() {
  return (
    <section aria-labelledby="rm-recent-title" className={styles.recent}>
      <h2 id="rm-recent-title">
        <History aria-hidden="true" size={21} />
        Recently explored
      </h2>
      {RECENT_REPOSITORIES.map((repository) => (
        <article
          className={styles.item}
          key={`${repository.owner}/${repository.name}`}
        >
          <h3>
            <SquareLibrary aria-hidden="true" size={18} />
            <span>{repository.owner}/<strong>{repository.name}</strong></span>
          </h3>
          <span className={styles.language}>{repository.language}</span>
          <span className={styles.lastExplored}>{repository.lastExplored}</span>
          <span className={styles.status}>
            <CircleCheck aria-hidden="true" size={16} />
            {repository.status}
          </span>
          <Link
            aria-label={`Reopen ${repository.owner}/${repository.name}`}
            to={repositoryPath(repository)}
          >
            Reopen
          </Link>
        </article>
      ))}
    </section>
  );
}
