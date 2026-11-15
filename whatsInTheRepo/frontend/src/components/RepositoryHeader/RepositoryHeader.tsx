import { SiteHeader } from "../SiteHeader";

import styles from "./RepositoryHeader.module.scss";

export function RepositoryHeader() {
  return (
    <div className={styles.repositoryHeader}>
      <SiteHeader>
        <span className={styles.repositoryWorkspaceLabel}>Repository workspace</span>
      </SiteHeader>
    </div>
  );
}
