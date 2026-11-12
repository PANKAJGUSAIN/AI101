import { useState, type FormEvent } from "react";

import { BranchGraph, GitHubIcon } from "../../../../icons";

import { useRepositoryContext } from "../../../../context/RepositoryContext";
import { useThemeNavigation } from "../../../../hooks/useThemeNavigation";

import { parseGitHubRepositoryUrl } from "../../../../helper";

import { SAMPLE_REPOSITORIES } from "../../../../constants";

import styles from "./LandingHero.module.scss";

export function LandingHero() {
  const { navigateWithTheme } = useThemeNavigation();
  const { repositoryUrl, setRepositoryUrl, setRepositoryId, setRepository } =
    useRepositoryContext();
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );

  function navigateToIndexing() {
    navigateWithTheme("/indexing");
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
      <h1 id="rm-hero-title">Explore a GitHub repository</h1>
      <p className={styles.rmHeroDescription}>
        Browse files, trace how they connect, and read the code in context.
      </p>

      <form className={styles.rmRepositoryForm} noValidate onSubmit={handleSubmit}>
        <BranchGraph className={styles.branchLeft} />
        <BranchGraph className={styles.branchRight} />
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
          placeholder="Paste a GitHub repository URL"
          type="url"
          value={repositoryUrl ?? ""}
        />
        <button className={styles.rmSubmitButton} type="submit">
          Analyze repository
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
        <span>Try a sample</span>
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
