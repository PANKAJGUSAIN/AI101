import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { GitHubIcon } from '../../../../icons'
import {
  DEFAULT_DEMO_REPOSITORY,
  SAMPLE_REPOSITORIES,
} from '../../../../constants'
import { parseGitHubRepositoryUrl } from '../../../../helper'

import './LandingHero.scss'

export function LandingHero() {
  const navigate = useNavigate()
  const [repositoryUrl, setRepositoryUrl] = useState('')
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  )

  function navigateToIndexing(owner: string, repo: string) {
    const search = new URLSearchParams({ owner, repo })
    navigate(`/indexing?${search.toString()}`)
  }

  function viewDemo() {
    navigateToIndexing(
      DEFAULT_DEMO_REPOSITORY.owner,
      DEFAULT_DEMO_REPOSITORY.name,
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const repository = parseGitHubRepositoryUrl(repositoryUrl)

    if (!repository) {
      setValidationMessage(
        'Enter a GitHub repository URL like https://github.com/owner/repository.',
      )

      return
    }

    setValidationMessage(null)
    navigateToIndexing(repository.owner, repository.name)
  }

  return (
    <section aria-labelledby="rm-hero-title" className="rmHero">
      <p className="rmEyebrow">
        <span aria-hidden="true" className="rmEyebrowDot" />
        Your repository, understood
      </p>
      <h1 id="rm-hero-title">
        Your Codebase.
        <span>Smarter.</span>
      </h1>
      <p className="rmHeroDescription">
        Chat with your GitHub repository, explore files, and uncover insights —
        all in one place.
      </p>

      <form className="rmRepositoryForm" noValidate onSubmit={handleSubmit}>
        <label className="rmVisuallyHidden" htmlFor="rm-repository-url">
          GitHub repository URL
        </label>
        <GitHubIcon className="rmInputIcon" />
        <input
          aria-describedby={
            validationMessage ? 'rm-repository-error' : undefined
          }
          aria-invalid={Boolean(validationMessage)}
          autoComplete="url"
          id="rm-repository-url"
          name="repositoryUrl"
          onChange={(event) => {
            setRepositoryUrl(event.currentTarget.value)
            setValidationMessage(null)
          }}
          placeholder="Enter GitHub repository URL..."
          type="url"
          value={repositoryUrl}
        />
        <button className="rmSubmitButton" type="submit">
          Analyze repository
          <span aria-hidden="true">→</span>
        </button>
        {validationMessage && (
          <p
            className="rmValidationMessage"
            id="rm-repository-error"
            role="alert"
          >
            {validationMessage}
          </p>
        )}
      </form>

      <div className="rmSecondaryActions">
        <div className="rmSamples">
          <span className="rmSamplesLabel">Try a sample repository</span>
          {SAMPLE_REPOSITORIES.map((repository) => (
            <button
              className="rmSampleChip"
              key={`${repository.owner}/${repository.name}`}
              onClick={() => {
                setRepositoryUrl(
                  `https://github.com/${repository.owner}/${repository.name}`,
                )
                setValidationMessage(null)
              }}
              type="button"
            >
              {repository.owner}/{repository.name}
            </button>
          ))}
        </div>
        <button className="rmDemoLink" onClick={viewDemo} type="button">
          View demo
          <span aria-hidden="true">↗</span>
        </button>
      </div>
    </section>
  )
}
