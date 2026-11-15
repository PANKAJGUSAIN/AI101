import { useEffect, useMemo, useRef, useState } from "react";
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
import { useWorkspaceLayout } from "./useWorkspaceLayout";

import type { RepositoryIndexingState } from "../../hooks/useRepositoryIndexing";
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
      <WorkspacePanels indexing={indexing} />
    </RepositoryProvider>
  );
}

function WorkspacePanels({ indexing }: { indexing: RepositoryIndexingState }) {
  const workspace = useRef<HTMLDivElement>(null);
  const explorer = useRef<HTMLElement>(null);
  const chat = useRef<HTMLElement>(null);
  const layout = useWorkspaceLayout({ workspace, explorer, chat });
  const focusAfterToggle = useRef(false);

  useEffect(() => {
    if (focusAfterToggle.current) {
      document.getElementById(layout.collapsed ? "show-repository-explorer" : "hide-repository-explorer")?.focus();
      focusAfterToggle.current = false;
    }
  }, [layout.collapsed]);

  function toggleExplorer() {
    focusAfterToggle.current = true;
    layout.toggleExplorer();
  }

  return (
    <div className="rmPage appShell">
      <RepositoryHeader />
      <div className={styles.workspace} data-resizing={layout.dragging !== null} ref={workspace} style={layout.style}>
        <RepositoryExplorer hidden={layout.collapsed} onCollapse={toggleExplorer} ref={explorer} />
        <div
          aria-controls="repository-explorer"
          aria-label="Resize explorer"
          aria-orientation="vertical"
          aria-valuemax={layout.explorerMax}
          aria-valuemin={0}
          aria-valuenow={layout.explorerValue}
          aria-valuetext={layout.collapsed ? "Explorer hidden" : `Explorer width: ${Math.round(layout.explorerValue)} pixels`}
          className={styles.separator}
          onKeyDown={(event) => layout.keyboard("explorer", event)}
          onPointerDown={(event) => layout.start("explorer", event)}
          role="separator"
          tabIndex={0}
        />
        <CodeViewer explorerCollapsed={layout.collapsed} onShowExplorer={toggleExplorer} />
        <div
          aria-controls="repository-chat"
          aria-label="Resize chat"
          aria-orientation="vertical"
          aria-valuemax={layout.chatMax}
          aria-valuemin={layout.chatMin}
          aria-valuenow={layout.chatValue}
          aria-valuetext={`Chat width: ${Math.round(layout.chatWidth)} pixels`}
          className={styles.separator}
          onKeyDown={(event) => layout.keyboard("chat", event)}
          onPointerDown={(event) => layout.start("chat", event)}
          role="separator"
          tabIndex={0}
        />
        <ChatWorkspace indexing={indexing} ref={chat} />
      </div>
    </div>
  );
}
