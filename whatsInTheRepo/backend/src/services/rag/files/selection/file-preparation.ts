import { filterRepositoryFiles } from "../filtering";
import { prioritizeRepositoryFiles } from "./file-prioritization";
import { selectFilesForIndexing } from "./file-selection";

import { DEFAULT_INDEXING_BUDGET } from "./constants";

import type { RepositoryTreeEntry } from "../../../github";
import type { FilePreparationResult, IndexingBudget } from "./types";

export function prepareRepositoryFiles(
  entries: RepositoryTreeEntry[],
  budget: IndexingBudget = DEFAULT_INDEXING_BUDGET,
): FilePreparationResult {
  const { eligibleFiles, excludedFiles } = filterRepositoryFiles(entries);
  const prioritizedFiles = prioritizeRepositoryFiles(eligibleFiles);
  const selection = selectFilesForIndexing(prioritizedFiles, budget);

  return { ...selection, excludedFiles };
}
