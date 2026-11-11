import {
  fetchGitHubRepositoryMetadata,
  fetchGitHubRepositoryTree,
  fetchGitHubRepositoryTreeSha,
} from "../github";
import { initializationStage } from "./helper";
import { startRepositoryIndexing } from "./indexing";
import { insertRepositoryFiles, updateRepository } from "./store";
import { buildRepositoryTree } from "./tree";

import { messages } from "./constants";

import type { RepositoryRecord } from "./types";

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
      await fail(messages.persistence);

      return false;
    }

    current = next;

    return true;
  }

  try {
    const metadata = await fetchGitHubRepositoryMetadata(owner, name);

    if (!metadata.ok) {
      return await fail(metadata.message);
    }

    if (
      !(await advance({
        ...initializationStage("fetching_tree_sha"),
        repository: metadata.data,
      }))
    ) {
      return;
    }

    const commit = await fetchGitHubRepositoryTreeSha(owner, name, metadata.data.defaultBranch);

    if (!commit.ok) {
      return await fail(commit.message);
    }

    const { treeSha } = commit.data;

    if (!(await advance({ ...initializationStage("fetching_file_tree"), treeSha }))) {
      return;
    }

    const result = await fetchGitHubRepositoryTree(owner, name, treeSha);

    if (!result.ok) {
      return await fail(result.message);
    }

    if (result.data.truncated) {
      return await fail(
        "GitHub returned an incomplete repository tree because the recursive tree response was truncated.",
        true,
      );
    }

    const flatTree = result.data.tree;

    if (
      !(await advance({
        ...initializationStage("building_file_tree"),
        flatTree,
        treeTruncated: false,
      }))
    ) {
      return;
    }

    let tree;

    try {
      tree = buildRepositoryTree(flatTree);
    } catch {
      console.error("Failed to build repository tree.", { repositoryId });

      return await fail("Unable to build the nested repository structure from GitHub's file tree.");
    }

    if (!(await advance({ ...initializationStage("storing_repository"), tree }))) {
      return;
    }

    if (!(await insertRepositoryFiles(repositoryId, flatTree))) {
      return await fail("Unable to store repository files. Please try again.");
    }

    if (await advance({ status: "completed", ...initializationStage("completed") })) {
      setImmediate(() => {
        void startRepositoryIndexing(repositoryId, owner, name, flatTree).catch(() => {
          console.error("Repository indexing failed unexpectedly.", { repositoryId });
        });
      });
    }
  } catch {
    console.error("Repository initialization failed.", {
      repositoryId,
      currentStage: current.currentStage,
    });
    await fail("Repository initialization failed unexpectedly. Please try again.");
  }
}
