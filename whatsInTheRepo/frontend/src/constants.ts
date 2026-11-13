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

export const MARS_REPOSITORY_EDITOR_THEME = {
  base: 'vs-dark' as const,
  inherit: true,
  colors: {
    'editor.background': '#1B1313',
    'editor.foreground': '#F7E8DF',
    'editorLineNumber.foreground': '#C7A99D',
    'editorLineNumber.activeForeground': '#FFAD85',
    'editor.lineHighlightBackground': '#4A2821',
    'editor.selectionBackground': '#6B382B',
    'editorCursor.foreground': '#FFAD85',
  },
  rules: [
    { token: 'keyword', foreground: 'FFAD85' },
    { token: 'string', foreground: 'A5D9B0' },
    { token: 'type.identifier', foreground: '8EBDFF' },
    { token: 'comment', foreground: 'C7A99D' },
  ],
}
