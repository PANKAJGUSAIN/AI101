import { GitHubIcon } from '../../../../icons'

import { useRepositoryContext } from '../../../../context/RepositoryContext'

import type { RepositoryInitializationStatusResponse } from '../../../../types'

import './IndexingProgressCard.scss'

const stages = [
  { stage: 'fetching_metadata', title: 'Fetching repository metadata' },
  { stage: 'storing_repository', title: 'Storing repository information' },
] as const

interface IndexingProgressCardProps {
  error: string | null
  status: RepositoryInitializationStatusResponse | null
}

export function IndexingProgressCard({
  error,
  status,
}: IndexingProgressCardProps) {
  const { repositoryUrl } = useRepositoryContext()
  const repositoryName =
    status?.repository?.fullName ??
    repositoryUrl?.replace(/^https:\/\/github\.com\//, '') ??
    'Connecting to GitHub'

  return (
    <section aria-labelledby="rm-indexing-title" className="rmIndexingCard">
      <div className="rmIndexingIcon">
        <GitHubIcon />
      </div>
      <p className="rmIndexingOverline">Repository overview</p>
      <h1 id="rm-indexing-title">{repositoryName}</h1>
      <p className="rmIndexingBranch">
        <span className="rmBranchGlyph" aria-hidden="true">
          ⑂
        </span>
        Default branch{' '}
        <strong>{status?.repository?.defaultBranch ?? '—'}</strong>
      </p>

      <div
        aria-label={`Repository initialization progress: ${status?.progress ?? 0} percent`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={status?.progress ?? 0}
        className="rmProgressTrack"
        role="progressbar"
      >
        <span style={{ width: `${status?.progress ?? 0}%` }} />
      </div>
      <div className="rmProgressSummary">
        <strong>{status?.progress ?? 0}%</strong>
        <span>
          {error
            ? 'Repository initialization failed.'
            : status?.status === 'completed'
              ? 'Repository information is ready.'
              : status?.currentStage === 'storing_repository'
                ? 'Saving repository information...'
                : 'Fetching repository metadata...'}
        </span>
      </div>

      <ol aria-label="Repository initialization stages" className="rmStageList">
        {stages.map(({ stage, title }) => {
          const completed =
            status?.status === 'completed' ||
            (stage === 'fetching_metadata' &&
              status?.currentStage === 'storing_repository')
          const current =
            !error &&
            status?.status !== 'completed' &&
            status?.currentStage === stage
          const stageClass = completed
            ? 'isComplete'
            : current
              ? 'isCurrent'
              : 'isWaiting'
          const stageStatus = completed
            ? 'Complete'
            : current
              ? 'In progress'
              : 'Waiting'

          return (
            <li className={`rmStage ${stageClass}`} key={title}>
              <span aria-hidden="true" className="rmStageIndicator">
                {completed ? '✓' : ''}
              </span>
              <span className="rmStageTitle">{title}</span>
              <span className="rmStageStatus">{stageStatus}</span>
            </li>
          )
        })}
      </ol>

      {status?.status === 'completed' && status.repository && (
        <section
          aria-labelledby="rm-repository-result-title"
          className="rmRepositoryResult"
          aria-live="polite"
        >
          <p className="rmIndexingOverline">Initialization result</p>
          <h2 id="rm-repository-result-title">
            {status.repository.fullName}
          </h2>
          <dl>
            <div>
              <dt>Default branch</dt>
              <dd>{status.repository.defaultBranch}</dd>
            </div>
            <div>
              <dt>Language</dt>
              <dd>{status.repository.language ?? 'Not specified'}</dd>
            </div>
          </dl>
          <a href={status.repository.htmlUrl} rel="noreferrer" target="_blank">
            View repository on GitHub
          </a>
        </section>
      )}

      {error && (
        <div className="rmIndexingError" role="alert">
          {error}
        </div>
      )}
    </section>
  )
}
