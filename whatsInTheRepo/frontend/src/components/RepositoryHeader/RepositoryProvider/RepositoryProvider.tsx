import type { ReactNode } from "react";

import { RepositoryHeaderContext } from "../RepositoryHeaderContext";

import { SAMPLE_REPOSITORY } from "../../../constants";

import type { RepositoryMetadata } from "../../../types";

interface RepositoryProviderProps {
  children: ReactNode;
  repository?: RepositoryMetadata;
}

export function RepositoryProvider({
  children,
  repository = SAMPLE_REPOSITORY,
}: RepositoryProviderProps) {
  return (
    <RepositoryHeaderContext.Provider value={repository}>
      {children}
    </RepositoryHeaderContext.Provider>
  );
}
