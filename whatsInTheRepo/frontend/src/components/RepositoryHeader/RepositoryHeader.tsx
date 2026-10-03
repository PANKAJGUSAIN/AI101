import { RepositoryFacts } from "./RepositoryFacts";
import { RepositoryIdentity } from "./RepositoryIdentity";
import { RepositoryProvider } from "./RepositoryProvider";
import { RepositoryUrlForm } from "./RepositoryUrlForm";

import "./RepositoryHeader.scss";

export function RepositoryHeader() {
  return (
    <RepositoryProvider>
      <section
        className="repositoryHeader"
        aria-labelledby="repositoryHeaderTitle"
      >
        <div>
          <p className="repositoryHeaderEyebrow">Repository</p>
          <h2 className="repositoryHeaderTitle" id="repositoryHeaderTitle">
            Connect a GitHub repository
          </h2>
        </div>

        <RepositoryUrlForm />

        <section
          aria-label="Sample repository information"
          className="repositoryInfoBar"
        >
          <RepositoryIdentity />
          <RepositoryFacts />
        </section>
      </section>
    </RepositoryProvider>
  );
}
