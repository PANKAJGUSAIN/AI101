import { GitHubIcon } from "../../../../../icons";

import styles from "./RepositoryOverview.module.scss";

interface RepositoryOverviewProps {
  defaultBranch: string;
  repositoryName: string;
}

export function RepositoryOverview({
  defaultBranch,
  repositoryName,
}: RepositoryOverviewProps) {
  return (
    <>
      <div className={styles.rmIndexingIcon}>
        <GitHubIcon />
      </div>
      <p className={styles.rmIndexingOverline}>Repository overview</p>
      <h1 id="rm-indexing-title">{repositoryName}</h1>
      <p className={styles.rmIndexingBranch}>
        <span className={styles.rmBranchGlyph} aria-hidden="true">
          ⑂
        </span>
        Default branch <strong>{defaultBranch}</strong>
      </p>
    </>
  );
}
