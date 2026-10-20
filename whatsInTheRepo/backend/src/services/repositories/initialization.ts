import {
  fetchGitHubRepositoryMetadata,
  fetchGitHubRepositoryTree,
  fetchGitHubRepositoryTreeSha,
} from "../github";
import { insertRepositoryFiles, updateRepository } from "./store";
import { buildRepositoryTree } from "./tree";

import type { RepositoryRecord } from "./types";

const persistenceFailureMessage =
  "Unable to persist repository initialization. Please try again.";

export async function initializeRepository(record: RepositoryRecord): Promise<void> {
  const { owner, name, repositoryId } = record;
  let current = record;

  async function fail(error: string, treeTruncated = current.treeTruncated) {
    const saved = await updateRepository({
      ...current,
      status: "failed",
      currentStage: "failed",
      treeTruncated,
      error,
    });
    if (!saved) {
      console.error("Failed to persist repository initialization failure.", {
        repositoryId,
        currentStage: "failed",
      });
    }
  }

  async function advance(changes: Partial<RepositoryRecord>): Promise<boolean> {
    const next = { ...current, ...changes };
    if (!(await updateRepository(next))) {
      console.error("Failed to persist repository initialization update.", {
        repositoryId,
        currentStage: next.currentStage,
      });
      await fail(persistenceFailureMessage);
      return false;
    }
    current = next;
    return true;
  }

  try {
    const metadata = await fetchGitHubRepositoryMetadata(owner, name);
    if (!metadata.ok) return await fail(metadata.message);
    if (!(await advance({
      currentStage: "fetching_tree_sha",
      progress: 70,
      repository: metadata.data,
    }))) return;

    const commit = await fetchGitHubRepositoryTreeSha(owner, name, metadata.data.defaultBranch);
    if (!commit.ok) return await fail(commit.message);
    const { treeSha } = commit.data;
    if (!(await advance({ currentStage: "fetching_file_tree", progress: 80, treeSha }))) return;

    const result = await fetchGitHubRepositoryTree(owner, name, treeSha);
    if (!result.ok) return await fail(result.message);
    if (result.data.truncated) {
      return await fail(
        "GitHub returned an incomplete repository tree because the recursive tree response was truncated.",
        true,
      );
    }

    const flatTree = result.data.tree;
    if (!(await advance({
      currentStage: "building_file_tree",
      progress: 90,
      flatTree,
      treeTruncated: false,
    }))) return;

    let tree;
    try {
      tree = buildRepositoryTree(flatTree);
    } catch {
      return await fail("Unable to build the nested repository structure from GitHub's file tree.");
    }

    if (!(await advance({ currentStage: "storing_repository", progress: 95, tree }))) return;
    if (!(await insertRepositoryFiles(repositoryId, flatTree))) {
      return await fail("Unable to store repository files. Please try again.");
    }
    await advance({ status: "completed", currentStage: "completed", progress: 100 });
  } catch {
    await fail("Repository initialization failed unexpectedly. Please try again.");
  }
}
