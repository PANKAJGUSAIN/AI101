import { createContext, useContext } from "react";

import type {
  RepositoryMetadata,
  RepositoryFileContentResult,
  RepositoryTreeNode,
} from "../../types";

export interface SelectedFile {
  repositoryId: string;
  path: string;
}

export interface RepositoryHeaderContextValue {
  repository: RepositoryMetadata;
  repositoryId: string;
  tree: RepositoryTreeNode[];
  selectedFiles: SelectedFile[];
  fileContents: Record<string, RepositoryFileContentResult>;
  fileContentsError: string | null;
  isLoadingFileContents: boolean;
  activeFilePath: string | null;
  onSelectFile: (path: string) => void;
  onActivateFile: (path: string) => void;
  onCloseFile: (path: string) => void;
}

export const RepositoryHeaderContext =
  createContext<RepositoryHeaderContextValue | null>(null);

function useRepositoryContext(): RepositoryHeaderContextValue {
  const context = useContext(RepositoryHeaderContext);

  if (context === null) {
    throw new Error(
      "Repository context hooks must be used within a RepositoryProvider.",
    );
  }

  return context;
}

export function useRepositoryHeaderData(): RepositoryMetadata {
  return useRepositoryContext().repository;
}

export function useRepositoryWorkspaceData(): RepositoryHeaderContextValue {
  return useRepositoryContext();
}
