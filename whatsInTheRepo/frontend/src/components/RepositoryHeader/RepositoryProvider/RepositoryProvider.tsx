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
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);

  const onSelectFile = useCallback(
    (path: string) => {
      const isSelected = selectedFiles.some(
        (file) => file.repositoryId === repositoryId && file.path === path,
      );

      if (isSelected) {
        const remainingFiles = selectedFiles.filter(
          (file) =>
            file.repositoryId !== repositoryId || file.path !== path,
        );

        setSelectedFiles(remainingFiles);
        setActiveFilePath((activePath) =>
          activePath === path
            ? (remainingFiles[remainingFiles.length - 1]?.path ?? null)
            : activePath,
        );

        return;
      }

      setSelectedFiles([...selectedFiles, { repositoryId, path }]);
      setActiveFilePath(path);
    },
    [repositoryId, selectedFiles],
  );

  const onActivateFile = useCallback((path: string) => {
    setActiveFilePath(path);
  }, []);

  const value = useMemo(
    () => ({
      repository,
      repositoryId,
      tree,
      selectedFiles,
      activeFilePath,
      onSelectFile,
      onActivateFile,
    }),
    [
      repository,
      repositoryId,
      tree,
      selectedFiles,
      activeFilePath,
      onSelectFile,
      onActivateFile,
    ],
  );

  return (
    <RepositoryHeaderContext.Provider value={value}>
      {children}
    </RepositoryHeaderContext.Provider>
  );
}
