import { useRepositoryHeaderData } from '../RepositoryHeaderContext'

import './RepositoryIdentity.scss'

export function RepositoryIdentity() {
  const repository = useRepositoryHeaderData()

  return (
    <div className="repositoryIdentity">
      <h2 className="repositoryName">{repository.repositoryName}</h2>
      <p className="repositoryDescription">{repository.description}</p>
    </div>
  )
}
