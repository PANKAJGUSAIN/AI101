import { useRepositoryHeaderData } from '../RepositoryHeaderContext'

import './RepositoryIdentity.scss'

export function RepositoryIdentity() {
  const repository = useRepositoryHeaderData()

  return (
    <div className="repositoryIdentity">
      <div>
        <p className="repositoryHeaderEyebrow">Static sample data</p>
        <h3 className="repositoryName">{repository.repositoryName}</h3>
      </div>
      <p className="repositoryDescription">{repository.description}</p>
    </div>
  )
}
