import type { RepositoryInitializationStatusResponse } from "../../../../types";

export type InitializationStage =
  | "fetching_metadata"
  | "fetching_tree_sha"
  | "fetching_file_tree"
  | "building_file_tree";

interface StageDefinition {
  stage: InitializationStage;
  title: string;
  description: string;
  waitingLabel: string;
}

interface StagePresentation {
  className: string;
  completed: boolean;
  current: boolean;
  statusLabel: string;
}

export const stages: readonly StageDefinition[] = [
  {
    stage: "fetching_metadata",
    title: "Fetching repository metadata",
    description:
      "Requesting the repository name, default branch, language, and other details from GitHub.",
    waitingLabel: "Waiting for repository details...",
  },
  {
    stage: "fetching_tree_sha",
    title: "Resolving the default branch tree SHA",
    description:
      "Looking up the default branch commit to get the tree SHA for the upcoming file-tree step.",
    waitingLabel: "Waiting for the commit response...",
  },
  {
    stage: "fetching_file_tree",
    title: "Fetching repository files",
    description:
      "Requesting the repository's recursive file tree from GitHub.",
    waitingLabel: "Waiting for the repository file tree...",
  },
  {
    stage: "building_file_tree",
    title: "Preparing repository structure",
    description:
      "The flat repository tree is ready for folder-structure processing.",
    waitingLabel: "Waiting for folder-structure processing...",
  },
];

export function getProgressMessage(
  status: RepositoryInitializationStatusResponse | null,
  error: string | null,
): string {
  if (error) {
    return "Repository initialization failed.";
  }

  if (status?.status === "completed") {
    return "Repository information is ready.";
  }

  if (status?.currentStage === "fetching_tree_sha") {
    if (status.progress >= 80) {
      return "Tree SHA received; file-tree processing is next.";
    }

    return "Waiting for the default branch commit...";
  }

  if (status?.currentStage === "fetching_file_tree") {
    return "Fetching the recursive repository file tree from GitHub...";
  }

  if (status?.currentStage === "building_file_tree") {
    return "Repository file tree received; folder-structure processing is next.";
  }

  return "Waiting for repository metadata from GitHub...";
}

export function getStagePresentation(
  stage: InitializationStage,
  status: RepositoryInitializationStatusResponse | null,
  error: string | null,
  waitingLabel: string,
): StagePresentation {
  const progress = status?.progress ?? 0;
  const completed =
    status?.status === "completed" ||
    (stage === "fetching_metadata" && progress >= 70) ||
    (stage === "fetching_tree_sha" && progress >= 80) ||
    (stage === "fetching_file_tree" && progress >= 90);
  const failed =
    status?.status === "failed" &&
    ((stage === "fetching_metadata" && progress < 70) ||
      (stage === "fetching_tree_sha" && progress >= 70 && progress < 80) ||
      (stage === "fetching_file_tree" && progress >= 80 && progress < 90) ||
      (stage === "building_file_tree" && progress >= 90));
  const current =
    !error &&
    !completed &&
    ((status === null && stage === "fetching_metadata") ||
      (status?.status === "initializing" && status.currentStage === stage));

  if (completed) {
    return {
      className: "isComplete",
      completed: true,
      current: false,
      statusLabel: "Complete",
    };
  }

  if (failed) {
    return {
      className: "isFailed",
      completed: false,
      current: false,
      statusLabel: "Failed",
    };
  }

  if (current) {
    return {
      className: "isCurrent",
      completed: false,
      current: true,
      statusLabel: waitingLabel,
    };
  }

  return {
    className: "isWaiting",
    completed: false,
    current: false,
    statusLabel: "Waiting",
  };
}
