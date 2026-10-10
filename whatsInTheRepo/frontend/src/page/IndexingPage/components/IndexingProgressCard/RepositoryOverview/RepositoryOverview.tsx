import { GitHubIcon } from "../../../../../icons";

import "./RepositoryOverview.scss";

interface RepositoryOverviewProps {
  defaultBranch: string;
  repositoryName: string;
}

export function RepositoryOverview({
  defaultBranch,
  repositoryName,
}: RepositoryOverviewProps) {
  return (
    <>
      <div className="rmIndexingIcon">
        <GitHubIcon />
      </div>
      <p className="rmIndexingOverline">Repository overview</p>
      <h1 id="rm-indexing-title">{repositoryName}</h1>
      <p className="rmIndexingBranch">
        <span className="rmBranchGlyph" aria-hidden="true">
          ⑂
        </span>
        Default branch <strong>{defaultBranch}</strong>
      </p>
    </>
  );
}
