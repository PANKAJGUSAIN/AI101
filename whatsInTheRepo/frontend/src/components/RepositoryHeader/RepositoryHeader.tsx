import { SiteHeader } from "../SiteHeader";
import { RepositoryFacts } from "./RepositoryFacts";
import { RepositoryIdentity } from "./RepositoryIdentity";
import { indexingStageLabels, indexingStatusLabels } from "../RepositoryWorkspace/indexingPresentation";

import type { RepositoryIndexingState } from "../../hooks/useRepositoryIndexing";

import styles from "./RepositoryHeader.module.scss";

interface RepositoryHeaderProps {
  indexing: RepositoryIndexingState;
}

export function RepositoryHeader({ indexing }: RepositoryHeaderProps) {
  const isIndexing = indexing.indexingStatus === 'indexing';
  const statusLabel = indexingStatusLabels[indexing.indexingStatus];
  const connectionMessage = indexing.connection === 'reconnecting'
    ? 'Connection interrupted. Reconnecting to indexing updates...'
    : indexing.connection === 'disconnected'
      ? 'Connection to indexing updates lost. Browsing remains available.'
      : null;

  return (
    <div className={styles.repositoryHeader}>
      <SiteHeader>
        <span className={styles.repositoryWorkspaceLabel}>Repository workspace</span>
      </SiteHeader>
      <section
        aria-label="Repository information"
        className={styles.repositoryInfoBar}
      >
        <RepositoryIdentity />
        <RepositoryFacts />
        <div
          aria-label="Repository indexing status"
          className={`${styles.indexingStatus} ${styles[indexing.indexingStatus]}`}
        >
          <div className={styles.indexingSummary} role="status">
            <span aria-hidden="true" className={styles.statusDot} />
            <span>{statusLabel}</span>
            {isIndexing && <strong>{indexing.indexingProgress}%</strong>}
          </div>
          {isIndexing && (
            <div className={styles.indexingProgress}>
              <div
                aria-label="Repository indexing progress (stage estimate)"
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={indexing.indexingProgress}
                className={styles.progressTrack}
                role="progressbar"
              >
                <span style={{ width: `${indexing.indexingProgress}%` }} />
              </div>
              <span>{indexingStageLabels[indexing.indexingStage]} (estimate)</span>
            </div>
          )}
          {(indexing.indexingStatus === 'partial' || indexing.indexingStatus === 'failed') &&
            indexing.indexingError && <span className={styles.indexingNotice}>{indexing.indexingError}</span>}
          {connectionMessage && <span className={styles.indexingNotice}>{connectionMessage}</span>}
          {indexing.eventError && <span className={styles.indexingNotice}>{indexing.eventError}</span>}
        </div>
      </section>
    </div>
  );
}
