import { useEffect, useMemo, useState } from "react";
import { Navigate, useParams } from "react-router-dom";

import { ChatWorkspace } from "../Chat";
import { CodeViewer } from "../CodeViewer";
import { RepositoryExplorer } from "../RepositoryExplorer";
import { RepositoryHeader } from "../RepositoryHeader";
import { RepositoryProvider } from "../RepositoryHeader/RepositoryProvider";
import { useRepositoryIndexing } from "../../hooks/useRepositoryIndexing";
import { useThemeNavigation } from "../../hooks/useThemeNavigation";
import { fetchRepositoryInitializationStatus } from "../../services/repositories";
import { createWorkspaceRepositoryMetadata } from "./helper";

import type { RepositoryInitializationStatusResponse } from "../../types";

import styles from "./RepositoryWorkspace.module.scss";

export function RepositoryWorkspace() {
  const { repoHash } = useParams<{ repoHash: string }>();
  const { withTheme } = useThemeNavigation();

  const [repositoryData, setRepositoryData] = useState<{
    repositoryId: string;
    status: RepositoryInitializationStatusResponse;
  } | null>(null);
  const [loadFailure, setLoadFailure] = useState<{
    repositoryId: string;
    message: string;
  } | null>(null);
  const indexing = useRepositoryIndexing(repoHash);
  const status =
    repositoryData?.repositoryId === repoHash
      ? (repositoryData?.status ?? null)
      : null;
  const error =
    status === null && loadFailure?.repositoryId === repoHash
      ? (loadFailure?.message ?? null)
      : null;
  const repository = useMemo(
    () => status?.repository && status.tree
      ? createWorkspaceRepositoryMetadata(status.repository, status.tree)
      : null,
    [status],
  );

  useEffect(() => {
    if (!repoHash) {
      return;
    }

    const request = new AbortController();

    fetchRepositoryInitializationStatus(repoHash, request.signal)
      .then((result) => {
        if (result.status === "failed") {
          throw new Error(result.error ?? "Repository initialization failed.");
        }

        if (result.status !== "completed") {
          throw new Error(
            "Repository initialization is still in progress. Wait for indexing to complete before opening the workspace.",
          );
        }

        if (request.signal.aborted) {
          return;
        }

        setRepositoryData({ repositoryId: repoHash, status: result });
      })
      .catch((requestError: unknown) => {
        if (request.signal.aborted) {
          return;
        }

        setLoadFailure({
          repositoryId: repoHash,
          message:
            requestError instanceof Error
              ? requestError.message
              : "Unable to load repository information.",
        });
      });

    return () => request.abort();
  }, [repoHash]);

  if (!repoHash) {
    return <Navigate replace to={withTheme("/")} />;
  }

  if (error) {
    return (
      <main className={`rmPage ${styles.repositoryWorkspaceState}`}>
        <p role="alert">{error}</p>
      </main>
    );
  }

  if (!status) {
    return (
      <main className={`rmPage ${styles.repositoryWorkspaceState}`}>
        <p role="status">Loading repository workspace...</p>
      </main>
    );
  }

  if (!status.repository || !status.tree || !repository) {
    return (
      <main className={`rmPage ${styles.repositoryWorkspaceState}`}>
        <p role="alert">
          The completed repository response is missing repository metadata or
          its file tree.
        </p>
      </main>
    );
  }

  return (
    <RepositoryProvider
      key={repoHash}
      repository={repository}
      repositoryId={repoHash}
      tree={status.tree}
    >
      <div className="rmPage appShell">
        <RepositoryHeader indexing={indexing} />
        <RepositoryExplorer />
        <CodeViewer />
        <ChatWorkspace indexing={indexing} />
      </div>
    </RepositoryProvider>
  );
}
