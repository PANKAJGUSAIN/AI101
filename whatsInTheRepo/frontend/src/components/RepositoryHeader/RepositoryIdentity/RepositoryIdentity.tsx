import { useRepositoryHeaderData } from '../RepositoryHeaderContext'

import styles from "./RepositoryIdentity.module.scss"

export function RepositoryIdentity() {
  const repository = useRepositoryHeaderData()

  return (
    <div className={styles.repositoryIdentity}>
      <p className={styles.repositoryDescription}>{repository.description}</p>
    </div>
  )
}
