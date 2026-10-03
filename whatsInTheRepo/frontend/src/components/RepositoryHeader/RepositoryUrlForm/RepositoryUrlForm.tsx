import { useState, type FormEvent } from 'react'

import { useRepositoryHeaderData } from '../RepositoryHeaderContext'

import './RepositoryUrlForm.scss'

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
    <form className="repositoryForm" noValidate onSubmit={handleSubmit}>
      <div className="repositoryInputGroup">
        <label className="repositoryInputLabel" htmlFor="repositoryUrl">
          GitHub repository URL
        </label>
        <input
          aria-describedby={
            validationMessage ? 'repositoryUrlError' : 'repositoryUrlHelper'
          }
          aria-invalid={Boolean(validationMessage)}
          autoComplete="url"
          className="repositoryInput"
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
        {validationMessage ? (
          <p className="repositoryError" id="repositoryUrlError" role="alert">
            {validationMessage}
          </p>
        ) : (
          <p className="repositoryHelper" id="repositoryUrlHelper">
            Loading repositories is not connected yet.
          </p>
        )}
        <button className="repositorySubmitButton" type="submit">
          Load Repository
        </button>
      </div>
    </form>
  )
}
