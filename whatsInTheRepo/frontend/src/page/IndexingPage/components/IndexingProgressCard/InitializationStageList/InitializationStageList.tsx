import { Check, X } from "lucide-react";

import { getStagePresentation, stages } from "../helper";

import type { RepositoryInitializationStatusResponse } from "../../../../../types";

import styles from "./InitializationStageList.module.scss";

interface InitializationStageListProps {
  error: string | null;
  status: RepositoryInitializationStatusResponse | null;
}

export function InitializationStageList({
  error,
  status,
}: InitializationStageListProps) {
  return (
    <ol aria-label="Repository initialization stages" className={styles.rmStageList}>
      {stages.map(({ stage, title, description, waitingLabel }) => {
        const presentation = getStagePresentation(
          stage,
          status,
          error,
          waitingLabel,
        );
        const repository =
          stage === "fetching_metadata" && presentation.completed
            ? status?.repository
            : undefined;

        return (
          <li
            aria-current={presentation.current ? "step" : undefined}
            className={`${styles.rmStage} ${styles[presentation.className]}`}
            key={title}
          >
            <span aria-hidden="true" className={styles.rmStageIndicator}>
              {presentation.completed && <Check size={16} strokeWidth={2.5} />}
              {presentation.className === "isFailed" && <X size={16} />}
              {presentation.current && <span className={styles.rmStageSpinner} />}
            </span>
            <span className={styles.rmStageCopy}>
              <span>{title}</span>
              <span className={styles.rmStageDescription}>
                {repository ? "Repository metadata received." : description}
              </span>
              {repository && (
                <dl className={styles.rmStageMetadata}>
                  <div>
                    <dt>Repository</dt>
                    <dd>{repository.fullName}</dd>
                  </div>
                  <div className={styles.rmStageMetadataDescription}>
                    <dt>Description</dt>
                    <dd>
                      {repository.description ?? "No description provided"}
                    </dd>
                  </div>
                  <div>
                    <dt>Default branch</dt>
                    <dd>{repository.defaultBranch}</dd>
                  </div>
                  <div>
                    <dt>Language</dt>
                    <dd>{repository.language ?? "Not specified"}</dd>
                  </div>
                  {repository.visibility && (
                    <div>
                      <dt>Visibility</dt>
                      <dd>{repository.visibility}</dd>
                    </div>
                  )}
                  {repository.stargazersCount !== undefined && (
                    <div>
                      <dt>Stars</dt>
                      <dd>{repository.stargazersCount}</dd>
                    </div>
                  )}
                  {repository.forksCount !== undefined && (
                    <div>
                      <dt>Forks</dt>
                      <dd>{repository.forksCount}</dd>
                    </div>
                  )}
                  <div>
                    <dt>GitHub</dt>
                    <dd>
                      <a
                        href={repository.htmlUrl}
                        rel="noreferrer"
                        target="_blank"
                      >
                        Open repository
                      </a>
                    </dd>
                  </div>
                </dl>
              )}
            </span>
            <span className={styles.rmStageStatus}>{presentation.statusLabel}</span>
          </li>
        );
      })}
    </ol>
  );
}
