import { InitializationStageList } from "./InitializationStageList";
import { RepositoryOverview } from "./RepositoryOverview";
import { RepositoryProgress } from "./RepositoryProgress";

import { useRepositoryContext } from "../../../../context/RepositoryContext";

import { getProgressMessage } from "./helper";

import type { RepositoryInitializationStatusResponse } from "../../../../types";

import styles from "./IndexingProgressCard.module.scss";

interface IndexingProgressCardProps {
  error: string | null;
  status: RepositoryInitializationStatusResponse | null;
}

export function IndexingProgressCard({
  error,
  status,
}: IndexingProgressCardProps) {
  const { repositoryUrl } = useRepositoryContext();

  const repositoryName =
    status?.repository?.fullName ??
    repositoryUrl?.replace(/^https:\/\/github\.com\//, "") ??
    "Connecting to GitHub";

  const progressMessage = getProgressMessage(status, error);
  const progress = status?.progress ?? 0;

  return (
    <section aria-labelledby="rm-indexing-title" className={styles.rmIndexingCard}>
      <RepositoryOverview
        defaultBranch={status?.repository?.defaultBranch ?? "—"}
        repositoryName={repositoryName}
      />
      <RepositoryProgress message={progressMessage} progress={progress} />
      <InitializationStageList error={error} status={status} />

      {error && (
        <div className={styles.rmIndexingError} role="alert">
          {error}
        </div>
      )}
    </section>
  );
}
