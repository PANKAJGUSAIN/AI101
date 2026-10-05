import { useSearchParams } from 'react-router-dom'

import { SiteFooter } from '../../components/SiteFooter'
import { SiteHeader } from '../../components/SiteHeader'
import { DEFAULT_DEMO_REPOSITORY } from '../../constants'
import { parseGitHubRepositoryUrl } from '../../helper'
import { IndexingProgressCard } from './components/IndexingProgressCard'

import './IndexingPage.scss'

export function IndexingPage() {
  const [searchParams] = useSearchParams()
  const repository =
    parseGitHubRepositoryUrl(
      `https://github.com/${searchParams.get('owner') ?? ''}/${searchParams.get('repo') ?? ''}`,
    ) ?? DEFAULT_DEMO_REPOSITORY

  return (
    <main className="rmPage rmIndexing">
      <SiteHeader>
        <span className="rmIndexingBadge">
          <span aria-hidden="true" />
          Demo indexing preview
        </span>
      </SiteHeader>
      <IndexingProgressCard repository={repository} />
      <SiteFooter />
    </main>
  )
}
