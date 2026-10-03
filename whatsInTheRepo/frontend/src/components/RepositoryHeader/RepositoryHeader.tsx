import { RepositoryFacts } from "./RepositoryFacts";
import { RepositoryIdentity } from "./RepositoryIdentity";
import { RepositoryUrlForm } from "./RepositoryUrlForm";

import "./RepositoryHeader.scss";

export function RepositoryHeader() {
  return (
    <header className="repositoryHeader">
      <div className="repositoryConnection">
        <div className="repositoryLabel">
          <span aria-hidden="true" className="repositoryLabelIcon">
            ◈
          </span>
          <span>Repository</span>
        </div>
        <RepositoryUrlForm />
      </div>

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
    </header>
  );
}
