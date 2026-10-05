import { Link } from 'react-router-dom'

import { RECENT_REPOSITORIES } from '../../../../constants'
import { repositoryPath } from '../../../../helper'

import './RecentlyExplored.scss'

export function RecentlyExplored() {
  return (
    <section aria-labelledby="rm-recent-title" className="rmRecentSection">
      <div className="rmRecentHeading">
        <div>
          <p className="rmSectionEyebrow">Pick up where you left off</p>
          <h2 id="rm-recent-title">Recently explored</h2>
        </div>
        <span className="rmRecentCount">03 repositories</span>
      </div>
      <div className="rmRecentList">
        {RECENT_REPOSITORIES.map((repository) => (
          <article
            className="rmRecentItem"
            key={`${repository.owner}/${repository.name}`}
          >
            <div className="rmRecentIdentity">
              <span className="rmRecentAvatar">
                {repository.owner.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <h3>{repository.name}</h3>
                <p>{repository.owner}</p>
              </div>
            </div>
            <div className="rmRecentMeta">
              <span>{repository.lastExplored}</span>
              <span className="rmIndexedStatus">
                <span aria-hidden="true" />
                {repository.status}
              </span>
            </div>
            <Link
              aria-label={`Reopen ${repository.owner}/${repository.name}`}
              className="rmReopenButton"
              to={repositoryPath(repository)}
            >
              Reopen
              <span aria-hidden="true">→</span>
            </Link>
          </article>
        ))}
      </div>
    </section>
  )
}
