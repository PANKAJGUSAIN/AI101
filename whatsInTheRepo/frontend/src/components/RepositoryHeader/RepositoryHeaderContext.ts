import { createContext, useContext } from "react";

import type { RepositoryMetadata } from "../../types";

export const RepositoryHeaderContext = createContext<RepositoryMetadata | null>(
  null,
);

export function useRepositoryHeaderData(): RepositoryMetadata {
  const repository = useContext(RepositoryHeaderContext);

  if (repository === null) {
    throw new Error(
      "useRepositoryHeaderData must be used within a RepositoryProvider.",
    );
  }

  return repository;
}
