import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { IndexingProgressCard } from "./components/IndexingProgressCard";

import { useRepositoryContext } from "../../context/RepositoryContext";

import {
  isRepositoryApiErrorResponse,
  isRepositoryInitializationAcceptedResponse,
  isRepositoryInitializationStatusResponse,
} from "../../helper";

import type { RepositoryInitializationStatusResponse } from "../../types";

import "./IndexingPage.scss";

const apiUrl = "http://localhost:5000/api/repositories";
const pollIntervalMs = 1500;

export function IndexingPage() {
  const navigate = useNavigate();
  const { repositoryUrl, repositoryId, setRepositoryId, setRepository } =
    useRepositoryContext();

  const [status, setStatus] =
    useState<RepositoryInitializationStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const initializationRequest = useRef<Promise<string> | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolveTimeout = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!repositoryUrl || repositoryId) {
      return;
    }

    let active = true;

    if (!initializationRequest.current) {
      initializationRequest.current = fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryUrl }),
      }).then(async (response) => {
        const result: unknown = await response.json();

        if (!response.ok) {
          throw new Error(
            isRepositoryApiErrorResponse(result)
              ? result.message
              : "Repository initialization could not be started.",
          );
        }

        if (!isRepositoryInitializationAcceptedResponse(result)) {
          throw new Error("The RepoMind API returned an invalid response.");
        }

        return result.repositoryId;
      });
    }

    initializationRequest.current
      .then((id) => {
        if (active) {
          setRepositoryId(id);
        }
      })
      .catch((requestError: unknown) => {
        if (!active) {
          return;
        }

        setError(
          requestError instanceof Error
            ? requestError.message
            : "Repository initialization failed. Please try again.",
        );
      });

    return () => {
      active = false;
    };
  }, [repositoryId, repositoryUrl, setRepositoryId]);

  useEffect(() => {
    if (!repositoryId) {
      return;
    }

    const id = repositoryId;
    let active = true;
    let statusRequest: AbortController | null = null;

    async function pollRepositoryStatus(): Promise<void> {
      while (active) {
        statusRequest = new AbortController();
        const response = await fetch(
          `${apiUrl}/${encodeURIComponent(id)}/status`,
          { signal: statusRequest.signal },
        );
        const result: unknown = await response.json();

        if (!response.ok) {
          throw new Error(
            isRepositoryApiErrorResponse(result)
              ? result.message
              : "Unable to retrieve repository initialization status.",
          );
        }

        if (!isRepositoryInitializationStatusResponse(result)) {
          throw new Error(
            "The RepoMind API returned an invalid status response.",
          );
        }

        if (!active) {
          return;
        }

        setStatus(result);

        if (result.status === "failed") {
          setError(result.error ?? "Repository initialization failed.");

          return;
        }

        if (result.status === "completed") {
          setRepository(result.repository ?? null);
          // TODO: uncomment redirect once indexing logic is complete
          // navigate(`/repo/${encodeURIComponent(id)}`, { replace: true });

          return;
        }

        await new Promise<void>((resolve) => {
          resolveTimeout.current = resolve;
          timeout.current = setTimeout(() => {
            timeout.current = null;
            resolveTimeout.current = null;
            resolve();
          }, pollIntervalMs);
        });
      }
    }

    pollRepositoryStatus().catch((requestError: unknown) => {
      if (!active || isAbortError(requestError)) {
        return;
      }

      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to retrieve repository initialization status.",
      );
    });

    return () => {
      active = false;
      if (timeout.current !== null) {
        clearTimeout(timeout.current);
        timeout.current = null;
      }
      resolveTimeout.current?.();
      resolveTimeout.current = null;
      statusRequest?.abort();
    };
  }, [navigate, repositoryId, setRepository]);

  if (!repositoryUrl) {
    return <Navigate replace to="/" />;
  }

  return (
    <main className="rmPage rmIndexing">
      <SiteHeader>
        <span className="rmIndexingBadge">
          <span aria-hidden="true" />
          Repository initialization
        </span>
      </SiteHeader>
      <IndexingProgressCard error={error} status={status} />
      <SiteFooter />
    </main>
  );
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
