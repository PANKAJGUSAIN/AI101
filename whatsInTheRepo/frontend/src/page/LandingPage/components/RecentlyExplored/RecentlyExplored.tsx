import { Link } from 'react-router-dom'

import { RECENT_REPOSITORIES } from '../../../../constants'
import { repositoryPath } from '../../../../helper'

import styles from "./RecentlyExplored.module.scss"

export function RecentlyExplored() {
  return (
    <section aria-labelledby="rm-recent-title" className={styles.rmRecentSection}>
      <div className={styles.rmRecentHeading}>
        <div>
          <p className={styles.rmSectionEyebrow}>Pick up where you left off</p>
          <h2 id="rm-recent-title">Recently explored</h2>
        </div>
        <span className={styles.rmRecentCount}>03 repositories</span>
      </div>
      <div className={styles.rmRecentList}>
        {RECENT_REPOSITORIES.map((repository) => (
          <article
            className={styles.rmRecentItem}
            key={`${repository.owner}/${repository.name}`}
          >
            <div className={styles.rmRecentIdentity}>
              <span className={styles.rmRecentAvatar}>
                {repository.owner.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <h3>{repository.name}</h3>
                <p>{repository.owner}</p>
              </div>
            </div>
            <div className={styles.rmRecentMeta}>
              <span>{repository.lastExplored}</span>
              <span className={styles.rmIndexedStatus}>
                <span aria-hidden="true" />
                {repository.status}
              </span>
            </div>
            <Link
              aria-label={`Reopen ${repository.owner}/${repository.name}`}
              className={styles.rmReopenButton}
              to={repositoryPath(repository)}
            >
              Reopen
              <span aria-hidden="true">→</span>
            </Link>
          </article>
        ))}
      </div>
    </section>
  )
}
