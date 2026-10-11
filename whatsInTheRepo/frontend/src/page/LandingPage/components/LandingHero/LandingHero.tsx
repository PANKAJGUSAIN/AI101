import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { GitHubIcon } from "../../../../icons";

import { useRepositoryContext } from "../../../../context/RepositoryContext";

import { parseGitHubRepositoryUrl } from "../../../../helper";

import { SAMPLE_REPOSITORIES } from "../../../../constants";

import styles from "./LandingHero.module.scss";

export function LandingHero() {
  const navigate = useNavigate();
  const { repositoryUrl, setRepositoryUrl, setRepositoryId, setRepository } =
    useRepositoryContext();
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );

  function navigateToIndexing() {
    navigate("/indexing");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const repository = parseGitHubRepositoryUrl(repositoryUrl ?? "");

    if (!repository) {
      setValidationMessage(
        "Enter a GitHub repository URL like https://github.com/owner/repository.",
      );

      return;
    }

    setValidationMessage(null);
    setRepositoryUrl(
      `https://github.com/${repository.owner}/${repository.name}`,
    );
    setRepositoryId(null);
    setRepository(null);
    navigateToIndexing();
  }

  return (
    <section aria-labelledby="rm-hero-title" className={styles.rmHero}>
      <p className={styles.rmEyebrow}>
        <span aria-hidden="true" className={styles.rmEyebrowDot} />
        Your repository, understood
      </p>
      <h1 id="rm-hero-title">
        Your Codebase.
        <span>Smarter.</span>
      </h1>
      <p className={styles.rmHeroDescription}>
        Chat with your GitHub repository, explore files, and uncover insights —
        all in one place.
      </p>

      <form className={styles.rmRepositoryForm} noValidate onSubmit={handleSubmit}>
        <label className={styles.rmVisuallyHidden} htmlFor="rm-repository-url">
          GitHub repository URL
        </label>
        <GitHubIcon className={styles.rmInputIcon} />
        <input
          aria-describedby={
            validationMessage ? "rm-repository-error" : undefined
          }
          aria-invalid={Boolean(validationMessage)}
          autoComplete="url"
          id="rm-repository-url"
          name="repositoryUrl"
          onChange={(event) => {
            setRepositoryUrl(event.currentTarget.value);
            setValidationMessage(null);
          }}
          placeholder="Enter GitHub repository URL..."
          type="url"
          value={repositoryUrl ?? ""}
        />
        <button className={styles.rmSubmitButton} type="submit">
          Analyze repository
          <span aria-hidden="true">→</span>
        </button>
        {validationMessage && (
          <p
            className={styles.rmValidationMessage}
            id="rm-repository-error"
            role="alert"
          >
            {validationMessage}
          </p>
        )}
      </form>

      <div className={styles.rmSamples}>
        {SAMPLE_REPOSITORIES.map((repository) => (
          <button
            className={styles.rmSampleChip}
            key={`${repository.owner}/${repository.name}`}
            onClick={() => {
              setRepositoryUrl(
                `https://github.com/${repository.owner}/${repository.name}`,
              );
              setValidationMessage(null);
            }}
            type="button"
          >
            {repository.owner}/{repository.name}
          </button>
        ))}
      </div>
    </section>
  );
}
