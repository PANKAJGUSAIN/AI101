import { useState, type ReactNode } from "react";

import { RepositoryContext } from "./RepositoryContext";

import type { RepositoryStatusMetadata } from "../types";

export function RepositoryContextProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [repositoryUrl, setRepositoryUrl] = useState<string | null>(null);
  const [repositoryId, setRepositoryId] = useState<string | null>(null);
  const [repository, setRepository] = useState<RepositoryStatusMetadata | null>(
    null,
  );

  return (
    <RepositoryContext.Provider
      value={{
        repositoryUrl,
        setRepositoryUrl,
        repositoryId,
        setRepositoryId,
        repository,
        setRepository,
      }}
    >
      {children}
    </RepositoryContext.Provider>
  );
}
