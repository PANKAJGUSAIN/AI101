import { GitBranch } from "lucide-react";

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
    <header className={styles.overview}>
      <GitHubIcon className={styles.icon} />
      <h1 id="rm-indexing-title">{repositoryName}</h1>
      <p>
        <GitBranch aria-hidden="true" size={16} />
        Default branch <strong>{defaultBranch}</strong>
      </p>
    </header>
  );
}
