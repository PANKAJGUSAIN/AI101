import { createContext, useContext } from "react";

import type { RepositoryStatusMetadata } from "../types";

interface RepositoryContextValue {
  repositoryUrl: string | null;
  setRepositoryUrl: (repositoryUrl: string) => void;
  repositoryId: string | null;
  setRepositoryId: (repositoryId: string | null) => void;
  repository: RepositoryStatusMetadata | null;
  setRepository: (repository: RepositoryStatusMetadata | null) => void;
}

export const RepositoryContext =
  createContext<RepositoryContextValue | null>(null);

export function useRepositoryContext(): RepositoryContextValue {
  const context = useContext(RepositoryContext);

  if (context === null) {
    throw new Error(
      "useRepositoryContext must be used within a RepositoryContextProvider.",
    );
  }

  return context;
}
