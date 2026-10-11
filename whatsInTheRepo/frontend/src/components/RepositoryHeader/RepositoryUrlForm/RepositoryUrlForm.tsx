import { useState, type FormEvent } from 'react'

import { useRepositoryHeaderData } from '../RepositoryHeaderContext'

import styles from "./RepositoryUrlForm.module.scss"

export function RepositoryUrlForm() {
  const repository = useRepositoryHeaderData()
  const [repositoryUrl, setRepositoryUrl] = useState('')
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  )

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!repositoryUrl.trim()) {
      setValidationMessage('Enter a GitHub repository URL.')

      return
    }

    setValidationMessage(null)
  }

  return (
    <form className={styles.repositoryForm} noValidate onSubmit={handleSubmit}>
      <div className={styles.repositoryInputGroup}>
        <label className={styles.visuallyHidden} htmlFor="repositoryUrl">
          GitHub repository URL
        </label>
        <input
          aria-describedby={validationMessage ? 'repositoryUrlError' : undefined}
          aria-invalid={Boolean(validationMessage)}
          autoComplete="url"
          className={styles.repositoryInput}
          id="repositoryUrl"
          name="repositoryUrl"
          onChange={(event) => {
            setRepositoryUrl(event.currentTarget.value)
            setValidationMessage(null)
          }}
          placeholder={`https://github.com/${repository.repositoryName}`}
          type="url"
          value={repositoryUrl}
        />
        {validationMessage && (
          <p className={styles.repositoryError} id="repositoryUrlError" role="alert">
            {validationMessage}
          </p>
        )}
        <button className={styles.repositorySubmitButton} type="submit">
          Load Repository
        </button>
      </div>
    </form>
  )
}
