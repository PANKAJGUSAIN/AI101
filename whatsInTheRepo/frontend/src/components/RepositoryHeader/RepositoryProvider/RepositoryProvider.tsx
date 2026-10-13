import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  RepositoryHeaderContext,
  type SelectedFile,
} from "../RepositoryHeaderContext";

import type {
  RepositoryMetadata,
  RepositoryTreeNode,
} from "../../../types";

interface RepositoryProviderProps {
  children: ReactNode;
  repository: RepositoryMetadata;
  repositoryId: string;
  tree: RepositoryTreeNode[];
}

export function RepositoryProvider({
  children,
  repository,
  repositoryId,
  tree,
}: RepositoryProviderProps) {
  const [selectedFiles, setSelectedFiles] = useState<SelectedFile[]>([]);

  const onSelectFile = useCallback(
    (path: string) => {
      setSelectedFiles((files) => {
        const isSelected = files.some(
          (file) => file.repositoryId === repositoryId && file.path === path,
        );

        return isSelected
          ? files.filter(
              (file) =>
                file.repositoryId !== repositoryId || file.path !== path,
            )
          : [...files, { repositoryId, path }];
      });
    },
    [repositoryId],
  );

  const value = useMemo(
    () => ({
      repository,
      repositoryId,
      tree,
      selectedFiles,
      onSelectFile,
    }),
    [repository, repositoryId, tree, selectedFiles, onSelectFile],
  );

  return (
    <RepositoryHeaderContext.Provider value={value}>
      {children}
    </RepositoryHeaderContext.Provider>
  );
}
