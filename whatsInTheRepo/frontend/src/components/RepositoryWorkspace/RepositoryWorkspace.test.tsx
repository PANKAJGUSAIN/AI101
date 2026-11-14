// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RepositoryWorkspace } from './RepositoryWorkspace'
import { ThemeProvider } from '../../context/ThemeProvider'
import { fetchRepositoryFileContents, fetchRepositoryInitializationStatus } from '../../services/repositories'

import type { RepositoryIndexingEvent } from '../../types'

vi.mock('../../services/repositories', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../services/repositories')>(),
  fetchRepositoryInitializationStatus: vi.fn(),
  fetchRepositoryFileContents: vi.fn(),
}))

vi.mock('@monaco-editor/react', () => ({
  default: ({ theme, value }: { theme: string; value: string }) => <pre data-testid="editor" data-theme={theme}>{value}</pre>,
}))

class MockEventSource extends EventTarget {
  static readonly CLOSED = 2
  static instances: MockEventSource[] = []

  readyState = 0
  url: string
  close = vi.fn(() => { this.readyState = MockEventSource.CLOSED })

  constructor(url: string) {
    super()
    this.url = url
    MockEventSource.instances.push(this)
  }

  open() {
    this.readyState = 1
    this.dispatchEvent(new Event('open'))
  }

  error() {
    this.readyState = 0
    this.dispatchEvent(new Event('error'))
  }

  status(payload: Partial<RepositoryIndexingEvent> = {}, repositoryId = 'repo-a') {
    this.dispatchEvent(new MessageEvent('indexing-status', { data: JSON.stringify({
      repositoryId, indexingStatus: 'indexing', indexingStage: 'preparing_files',
      indexingProgress: 10, indexingError: null, ...payload,
    }) }))
  }
}

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = []

  continuous = false
  interimResults = false
  lang = ''
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onresult: ((event: { results: { transcript: string }[][] }) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  start = vi.fn()
  stop = vi.fn()
  abort = vi.fn()

  constructor() {
    MockSpeechRecognition.instances.push(this)
  }

  result(...texts: string[]) {
    this.onresult?.({ results: texts.map((transcript) => [{ transcript }]) })
  }
}

const repository = {
  name: 'repo', fullName: 'owner/repo', defaultBranch: 'main', language: 'TypeScript',
  htmlUrl: 'https://github.com/owner/repo',
}

const tree = [
  { name: 'index.ts', path: 'index.ts', type: 'file' as const, sha: 'abc' },
  { name: 'other.ts', path: 'other.ts', type: 'file' as const, sha: 'def' },
]

function renderWorkspace(path = '/repo/repo-a') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <Routes>
          <Route path="/repo/:repoHash" element={<RepositoryWorkspace />} />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  )
}

async function openWorkspace() {
  renderWorkspace()
  await screen.findByLabelText('Repository indexing status')

  return MockEventSource.instances[MockEventSource.instances.length - 1]
}

beforeEach(() => {
  MockEventSource.instances = []
  MockSpeechRecognition.instances = []
  vi.stubGlobal('EventSource', MockEventSource)
  vi.mocked(fetchRepositoryInitializationStatus).mockResolvedValue({
    repositoryId: 'repo-a', status: 'completed', currentStage: 'completed', progress: 100, repository, tree,
  })
  vi.mocked(fetchRepositoryFileContents).mockImplementation(async (_repositoryId, files) => ({
    files: files.map(({ path }) => ({
      path,
      content: path === 'index.ts' ? 'const answer = 42' : 'const other = 7',
      success: true,
    })),
  }))
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('workspace voice input', () => {
  it('records speech into the existing message and lets the user stop and edit it', async () => {
    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition)
    await openWorkspace()
    const input = screen.getByRole('textbox', { name: 'Ask a question about this repository' })

    fireEvent.change(input, { target: { value: 'Explain' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }))
    const recognition = MockSpeechRecognition.instances[0]

    expect(recognition.start).toHaveBeenCalledOnce()
    expect(recognition.continuous).toBe(true)
    expect(recognition.interimResults).toBe(true)
    expect(recognition.lang).toBe(navigator.language)
    expect(screen.getByText('Listening… speak now.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Stop voice input' }).querySelector('.lucide-audio-lines')).toBeTruthy()
    act(() => recognition.result('how', 'it works'))
    expect((input as HTMLTextAreaElement).value).toBe('Explain how it works')
    act(() => recognition.result('how it works'))
    expect((input as HTMLTextAreaElement).value).toBe('Explain how it works')

    fireEvent.click(screen.getByRole('button', { name: 'Stop voice input' }))
    expect(recognition.stop).toHaveBeenCalledOnce()
    expect(screen.queryByText('Listening… speak now.')).toBeNull()
    act(() => recognition.onend?.())
    expect(screen.getByRole('button', { name: 'Start voice input' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Start voice input' }).querySelector('.lucide-mic')).toBeTruthy()
    fireEvent.change(input, { target: { value: 'Edited question' } })
    expect((input as HTMLTextAreaElement).value).toBe('Edited question')
  })

  it('supports the prefixed API and reports permission errors without blocking typing', async () => {
    vi.stubGlobal('SpeechRecognition', undefined)
    vi.stubGlobal('webkitSpeechRecognition', MockSpeechRecognition)
    await openWorkspace()

    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }))
    const recognition = MockSpeechRecognition.instances[0]

    act(() => recognition.onerror?.({ error: 'not-allowed' }))
    expect(screen.getByRole('alert').textContent).toContain('Microphone access was denied.')
    expect(screen.getByRole('button', { name: 'Start voice input' }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.change(screen.getByRole('textbox', { name: 'Ask a question about this repository' }), { target: { value: 'Typed question' } })
    expect((screen.getByRole('textbox', { name: 'Ask a question about this repository' }) as HTMLTextAreaElement).value).toBe('Typed question')
  })

  it('explains unsupported browsers and aborts an active session when unmounted', async () => {
    vi.stubGlobal('SpeechRecognition', undefined)
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    const { unmount } = renderWorkspace()
    await screen.findByLabelText('Repository indexing status')

    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }))
    expect(screen.getByRole('alert').textContent).toContain('Voice input isn’t supported in this browser.')
    unmount()

    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition)
    await openWorkspace()
    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }))
    const recognition = MockSpeechRecognition.instances[0]

    cleanup()
    expect(recognition.abort).toHaveBeenCalledOnce()
  })
})

describe('workspace indexing presentation', () => {
  it('shows pending, readable stage estimates, interruptions and each terminal state without blocking browsing', async () => {
    const source = await openWorkspace()
    const header = screen.getByLabelText('Repository indexing status')
    const chat = screen.getByRole('region', { name: 'Chat workspace' })

    expect(within(header).getByText('Waiting to start indexing.')).toBeTruthy()
    expect(within(chat).getByText('Waiting to start indexing. Repository browsing is available.')).toBeTruthy()
    act(() => source.open())
    for (const [stage, progress, label] of [
      ['preparing_files', 10, 'Preparing files'],
      ['processing_files', 30, 'Processing source code'],
      ['preparing_embeddings', 50, 'Preparing embeddings'],
      ['generating_embeddings', 70, 'Generating embeddings'],
      ['persisting_chunks', 85, 'Saving embeddings'],
    ] as const) {
      act(() => source.status({ indexingStage: stage, indexingProgress: progress }))
      const bar = within(header).getByRole('progressbar')
      expect(bar.getAttribute('aria-valuenow')).toBe(String(progress))
      expect(within(header).getByText(`${label} (estimate)`)).toBeTruthy()
      expect(within(header).getByText(`${progress}%`)).toBeTruthy()
    }

    expect(within(chat).getByText('Indexing is in progress. Some files may not be searchable yet.')).toBeTruthy()
    act(() => source.error())
    expect(within(header).getByText('Connection interrupted. Reconnecting to indexing updates...')).toBeTruthy()
    expect(within(header).getByText('Indexing repository')).toBeTruthy()
    act(() => source.open())
    expect(within(header).queryByText('Connection interrupted. Reconnecting to indexing updates...')).toBeNull()

    fireEvent.click(within(screen.getByRole('navigation', { name: 'Repository files' })).getByRole('button', { name: 'index.ts' }))
    expect(await screen.findByTestId('editor')).toBeTruthy()
    expect(fetchRepositoryFileContents).toHaveBeenCalledTimes(1)
    act(() => source.status({ indexingStatus: 'partial', indexingStage: 'partial', indexingProgress: 100, indexingError: 'some files' }))
    expect(within(header).getByText('Repository partially indexed. Some files may not be searchable.')).toBeTruthy()
    expect(within(header).getByText('some files')).toBeTruthy()
    expect(within(chat).getByText('Repository partially indexed. Some files may not be searchable.')).toBeTruthy()
    expect(within(header).queryByRole('progressbar')).toBeNull()
    expect(screen.getByTestId('editor').textContent).toBe('const answer = 42')
    expect(within(screen.getByRole('navigation', { name: 'Repository files' })).getByRole('button', { name: 'index.ts' }).getAttribute('aria-pressed')).toBe('true')
    expect(fetchRepositoryFileContents).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['completed', 'Repository indexed successfully.'],
    ['failed', 'Indexing failed. Repository browsing remains available.'],
  ] as const)('shows %s independently from the file workspace', async (status, label) => {
    const source = await openWorkspace()

    act(() => source.status({ indexingStatus: status, indexingStage: status, indexingProgress: 100 }))
    const header = screen.getByLabelText('Repository indexing status')
    const chat = screen.getByRole('region', { name: 'Chat workspace' })

    expect(within(header).getByText(label)).toBeTruthy()
    expect(within(chat).getByText(status === 'completed'
      ? 'Repository ready. Indexed source files are available for future chat answers.'
      : label)).toBeTruthy()
    expect(source.close).toHaveBeenCalledTimes(1)
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Repository files' })).getByRole('button', { name: 'index.ts' }))
    expect((await screen.findByTestId('editor')).textContent).toBe('const answer = 42')
  })

  it('shows malformed updates separately and preserves an existing editor and cache', async () => {
    const source = await openWorkspace()

    fireEvent.click(within(screen.getByRole('navigation', { name: 'Repository files' })).getByRole('button', { name: 'index.ts' }))
    const editor = await screen.findByTestId('editor')
    act(() => source.status({ indexingStage: 'processing_files', indexingProgress: 30 }))
    act(() => source.dispatchEvent(new MessageEvent('indexing-status', { data: '{' })))
    expect(screen.getByText('Received an invalid indexing update.')).toBeTruthy()
    expect(screen.getByText('Indexing repository')).toBeTruthy()
    expect(screen.getByTestId('editor')).toBe(editor)
    expect(fetchRepositoryFileContents).toHaveBeenCalledTimes(1)
    act(() => source.status({ indexingStage: 'generating_embeddings', indexingProgress: 70 }))
    expect(screen.queryByText('Received an invalid indexing update.')).toBeNull()
    expect(screen.getByTestId('editor')).toBe(editor)
  })
})

describe('workspace file selection', () => {
  it('uses the Mars editor theme for a Mars workspace', async () => {
    renderWorkspace('/repo/repo-a?theme=mars')
    await screen.findByLabelText('Repository indexing status')
    const explorer = within(screen.getByRole('navigation', { name: 'Repository files' }))

    fireEvent.click(explorer.getByRole('button', { name: 'index.ts' }))

    expect((await screen.findByTestId('editor')).getAttribute('data-theme')).toBe('repomind-mars')
  })

  it('highlights only the active file and keeps other open files available', async () => {
    await openWorkspace()
    const explorer = within(screen.getByRole('navigation', { name: 'Repository files' }))
    const tabs = within(screen.getByRole('region', { name: 'Code viewer' }))
    const index = explorer.getByRole('button', { name: 'index.ts' })
    const other = explorer.getByRole('button', { name: 'other.ts' })

    expect(index.getAttribute('aria-pressed')).toBe('false')
    expect(other.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(index)
    expect(index.getAttribute('aria-pressed')).toBe('true')
    expect(other.getAttribute('aria-pressed')).toBe('false')
    expect((await screen.findByTestId('editor')).textContent).toBe('const answer = 42')

    fireEvent.click(other)
    expect(index.getAttribute('aria-pressed')).toBe('false')
    expect(other.getAttribute('aria-pressed')).toBe('true')
    expect((await screen.findByText('const other = 7')).textContent).toBe('const other = 7')

    fireEvent.click(tabs.getByRole('button', { name: 'index.ts' }))
    expect(index.getAttribute('aria-pressed')).toBe('true')
    expect(other.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByTestId('editor').textContent).toBe('const answer = 42')

    fireEvent.click(other)
    expect(index.getAttribute('aria-pressed')).toBe('false')
    expect(other.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('editor').textContent).toBe('const other = 7')
    fireEvent.click(other)
    expect(tabs.getByRole('button', { name: 'Close other.ts' })).toBeTruthy()
    expect(other.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(tabs.getByRole('button', { name: 'Close index.ts' }))
    expect(index.getAttribute('aria-pressed')).toBe('false')
    expect(other.getAttribute('aria-pressed')).toBe('true')
    expect(tabs.queryByRole('button', { name: 'Close index.ts' })).toBeNull()

    fireEvent.click(index)
    expect(index.getAttribute('aria-pressed')).toBe('true')
    expect(other.getAttribute('aria-pressed')).toBe('false')
    expect(fetchRepositoryFileContents).toHaveBeenCalledTimes(2)
    fireEvent.click(tabs.getByRole('button', { name: 'Close index.ts' }))
    expect(index.getAttribute('aria-pressed')).toBe('false')
    expect(other.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('editor').textContent).toBe('const other = 7')

    fireEvent.click(tabs.getByRole('button', { name: 'Close other.ts' }))
    expect(other.getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByTestId('editor')).toBeNull()
    expect(tabs.getByText('Open a file')).toBeTruthy()
  })
})
