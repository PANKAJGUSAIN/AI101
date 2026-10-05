import { GitHubIcon } from '../../../../icons'
import type { GitHubRepository } from '../../../../types'

import './IndexingProgressCard.scss'

interface IndexingProgressCardProps {
  repository: GitHubRepository
}

const stages = [
  { title: 'Connecting to GitHub', status: 'Complete' },
  { title: 'Fetching repository metadata', status: 'Complete' },
  { title: 'Building file structure', status: 'Complete' },
  { title: 'Processing source files', status: 'In progress' },
  { title: 'Generating AI context', status: 'Waiting' },
]

export function IndexingProgressCard({
  repository,
}: IndexingProgressCardProps) {
  return (
    <section
      aria-labelledby="rm-indexing-title"
      className="rmIndexingCard"
    >
      <div className="rmIndexingIcon">
        <GitHubIcon />
      </div>
      <p className="rmIndexingOverline">Repository overview</p>
      <h1 id="rm-indexing-title">
        <span>{repository.owner}</span>
        <span className="rmIndexingSlash">/</span>
        {repository.name}
      </h1>
      <p className="rmIndexingBranch">
        <span className="rmBranchGlyph" aria-hidden="true">
          ⑂
        </span>
        Default branch <strong>main</strong>
      </p>

      <div
        aria-label="Demo indexing progress: 65 percent"
        className="rmProgressTrack"
        role="img"
      >
        <span />
      </div>
      <div className="rmProgressSummary">
        <strong>65%</strong>
        <span>Building your repository context...</span>
        <span className="rmDemoTag">STATIC PREVIEW</span>
      </div>

      <ol aria-label="Repository indexing stages" className="rmStageList">
        {stages.map(({ title, status }) => {
          const stageClass =
            status === 'Complete'
              ? 'isComplete'
              : status === 'In progress'
                ? 'isCurrent'
                : 'isWaiting'

          return (
            <li className={`rmStage ${stageClass}`} key={title}>
              <span aria-hidden="true" className="rmStageIndicator">
                {status === 'Complete' ? '✓' : ''}
              </span>
              <span className="rmStageTitle">{title}</span>
              <span className="rmStageStatus">{status}</span>
            </li>
          )
        })}
      </ol>

      <div className="rmIndexingNote">
        <span aria-hidden="true">i</span>
        <p>
          This is a static UI preview. RepoMind has not fetched or processed
          this repository.
        </p>
      </div>
    </section>
  )
}
