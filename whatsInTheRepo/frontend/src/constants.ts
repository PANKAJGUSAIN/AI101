import type {
  GitHubRepository,
  RecentRepository,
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

export const RECENT_REPOSITORIES: RecentRepository[] = [
  {
    owner: 'vercel',
    name: 'next.js',
    lastExplored: 'Today, 10:42 AM',
    language: 'TypeScript',
    status: 'Indexed',
  },
  {
    owner: 'facebook',
    name: 'react',
    lastExplored: 'Yesterday',
    language: 'JavaScript',
    status: 'Indexed',
  },
  {
    owner: 'expressjs',
    name: 'express',
    lastExplored: 'Nov 24',
    language: 'JavaScript',
    status: 'Indexed',
  },
]

export const REPOSITORY_EDITOR_THEME = {
  base: 'vs-dark' as const,
  inherit: true,
  colors: {
    'editor.background': '#2C2E39',
    'editor.foreground': '#E7E6EF',
    'editorLineNumber.foreground': '#BCBBC8',
    'editorLineNumber.activeForeground': '#FF9FC4',
    'editor.lineHighlightBackground': '#482F40',
    'editor.selectionBackground': '#68435C',
    'editorCursor.foreground': '#FF9FC4',
  },
  rules: [
    { token: 'keyword', foreground: 'FF9FC4' },
    { token: 'string', foreground: 'B1E3CB' },
    { token: 'type.identifier', foreground: 'B1DAF3' },
    { token: 'comment', foreground: 'BCBBC8' },
  ],
}
