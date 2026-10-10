import { SiteHeader } from "../SiteHeader";
import { RepositoryFacts } from "./RepositoryFacts";
import { RepositoryIdentity } from "./RepositoryIdentity";

import "./RepositoryHeader.scss";

export function RepositoryHeader() {
  return (
    <div className="repositoryHeader">
      <SiteHeader>
        <span className="repositoryWorkspaceLabel">Repository workspace</span>
      </SiteHeader>
      <section
        aria-label="Repository information"
        className="repositoryInfoBar"
      >
        <RepositoryIdentity />
        <RepositoryFacts />
        <span className="repositoryStatus">
          <span aria-hidden="true" />
          Indexed
        </span>
      </section>
    </div>
  );
}
