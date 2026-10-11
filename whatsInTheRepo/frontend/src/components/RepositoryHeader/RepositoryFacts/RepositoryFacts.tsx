import { useRepositoryHeaderData } from '../RepositoryHeaderContext'

import styles from "./RepositoryFacts.module.scss"

export function RepositoryFacts() {
  const repository = useRepositoryHeaderData()
  const metadata = [
    { label: 'Primary language', value: repository.primaryLanguage },
    { label: 'Default branch', value: repository.defaultBranch },
    { label: 'File count', value: repository.fileCount.toLocaleString() },
  ]

  return (
    <dl className={styles.repositoryMetadata}>
      {metadata.map(({ label, value }) => (
        <div className={styles.repositoryMetadataItem} key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
