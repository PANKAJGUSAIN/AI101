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
    title: "Read repository details",
    description: "Get the project name, language and default branch from GitHub.",
    waitingLabel: "Getting details",
  },
  {
    stage: "fetching_tree_sha",
    title: "Find the latest commit",
    description: "Identify the version of the default branch to explore.",
    waitingLabel: "Checking branch",
  },
  {
    stage: "fetching_file_tree",
    title: "Read file paths",
    description: "Get the list of files and folders in this version.",
    waitingLabel: "Reading files",
  },
  {
    stage: "building_file_tree",
    title: "Build the file tree",
    description: "Organize the paths into folders for the explorer.",
    waitingLabel: "Organizing files",
  },
];

export function getProgressMessage(
  status: RepositoryInitializationStatusResponse | null,
  error: string | null,
): string {
  if (error) {
    return "Indexing stopped.";
  }

  if (status?.status === "completed") {
    return "Your workspace is ready.";
  }

  if (status?.currentStage === "fetching_tree_sha") {
    if (status.progress >= 80) {
      return "Branch found. Reading file paths next.";
    }

    return "Checking the default branch…";
  }

  if (status?.currentStage === "fetching_file_tree") {
    return "Reading the file list from GitHub…";
  }

  if (status?.currentStage === "building_file_tree") {
    return "Building your repository explorer…";
  }

  return "Connecting to GitHub…";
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
