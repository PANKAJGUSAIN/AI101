import type {
  GitHubRepository,
  RepositoryMetadata,
} from './types'

export const SAMPLE_REPOSITORY: RepositoryMetadata = {
  repositoryName: 'facebook/react',
  description: 'The library for web and native user interfaces.',
  primaryLanguage: 'JavaScript',
  defaultBranch: 'main',
  fileCount: 1248,
}

export const DEFAULT_DEMO_REPOSITORY: GitHubRepository = {
  owner: 'facebook',
  name: 'react',
}

export const SAMPLE_REPOSITORIES: GitHubRepository[] = [
  { owner: 'facebook', name: 'react' },
  { owner: 'vercel', name: 'next.js' },
]

export const EMAIL_RESEND_SECONDS = 60
