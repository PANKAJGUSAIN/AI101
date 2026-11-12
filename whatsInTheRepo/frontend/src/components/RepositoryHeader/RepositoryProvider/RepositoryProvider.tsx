import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  RepositoryHeaderContext,
  type SelectedFile,
} from "../RepositoryHeaderContext";

import type { RepositoryMetadata, RepositoryTreeNode } from "../../../types";
import type { RepositoryFileContentResult } from "../../../types";
import { fetchRepositoryFileContents } from "../../../services/repositories";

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
  const [fileContents, setFileContents] = useState<
    Record<string, RepositoryFileContentResult>
  >({});
  const [fileContentsError, setFileContentsError] = useState<string | null>(
    null,
  );
  const [isLoadingFileContents, setIsLoadingFileContents] = useState(false);

  const onSelectFile = useCallback(
    (path: string) => {
      const isSelected = selectedFiles.some(
        (file) => file.repositoryId === repositoryId && file.path === path,
      );

      if (isSelected) {
        setActiveFilePath(path);

        return;
      }

      setSelectedFiles([...selectedFiles, { repositoryId, path }]);
      setFileContentsError(null);
      setIsLoadingFileContents(fileContents[path] === undefined);
      setActiveFilePath(path);
    },
    [fileContents, repositoryId, selectedFiles],
  );

  const onActivateFile = useCallback((path: string) => {
    setActiveFilePath(path);
  }, []);

  const onCloseFile = useCallback(
    (path: string) => {
      const remainingFiles = selectedFiles.filter(
        (file) => file.repositoryId !== repositoryId || file.path !== path,
      );

      if (remainingFiles.length === selectedFiles.length) {
        return;
      }

      setSelectedFiles(remainingFiles);

      if (activeFilePath === path) {
        const nextPath = remainingFiles[remainingFiles.length - 1]?.path ?? null;

        setActiveFilePath(nextPath);
        setFileContentsError(null);
        setIsLoadingFileContents(nextPath !== null && fileContents[nextPath] === undefined);
      }
    },
    [activeFilePath, fileContents, repositoryId, selectedFiles],
  );

  useEffect(() => {
    if (selectedFiles.length === 0) {
      return;
    }

    const missingFiles = selectedFiles.filter(
      (file) => fileContents[file.path] === undefined,
    );
    if (missingFiles.length === 0) {
      return;
    }

    const request = new AbortController();

    fetchRepositoryFileContents(repositoryId, missingFiles, request.signal)
      .then((result) => {
        if (request.signal.aborted) {
          return;
        }

        setFileContents((contents) => ({
          ...contents,
          ...Object.fromEntries(
            result.files.map((file) => [file.path, file]),
          ),
        }));
        setIsLoadingFileContents(false);
      })
      .catch((error: unknown) => {
        if (request.signal.aborted) {
          return;
        }

        setFileContentsError(
          error instanceof Error
            ? error.message
            : "Unable to retrieve repository file contents.",
        );
        setIsLoadingFileContents(false);
      });

    return () => request.abort();
  }, [fileContents, repositoryId, selectedFiles]);

  const value = useMemo(
    () => ({
      repository,
      repositoryId,
      tree,
      selectedFiles,
      fileContents,
      fileContentsError,
      isLoadingFileContents,
      activeFilePath,
      onSelectFile,
      onActivateFile,
      onCloseFile,
    }),
    [
      repository,
      repositoryId,
      tree,
      selectedFiles,
      fileContents,
      fileContentsError,
      isLoadingFileContents,
      activeFilePath,
      onSelectFile,
      onActivateFile,
      onCloseFile,
    ],
  );

  return (
    <RepositoryHeaderContext.Provider value={value}>
      {children}
    </RepositoryHeaderContext.Provider>
  );
}
