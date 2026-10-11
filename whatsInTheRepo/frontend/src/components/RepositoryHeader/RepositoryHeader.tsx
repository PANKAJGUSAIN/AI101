import { SiteHeader } from "../SiteHeader";
import { RepositoryFacts } from "./RepositoryFacts";
import { RepositoryIdentity } from "./RepositoryIdentity";

import styles from "./RepositoryHeader.module.scss";

export function RepositoryHeader() {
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
        <span className={styles.repositoryStatus}>
          <span aria-hidden="true" />
          Indexed
        </span>
      </section>
    </div>
  );
}
