// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RepositoryWorkspace } from './RepositoryWorkspace'
import { ThemeProvider } from '../../context/ThemeProvider'
import { useTheme } from '../../context/ThemeContext'
import { fetchRepositoryFileContents, fetchRepositoryInitializationStatus } from '../../services/repositories'

import type { Monaco } from '@monaco-editor/react'
import type { RepositoryIndexingEvent } from '../../types'

vi.mock('../../services/repositories', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../services/repositories')>(),
  fetchRepositoryInitializationStatus: vi.fn(),
  fetchRepositoryFileContents: vi.fn(),
}))

const editorTheme = vi.hoisted(() => ({ defineTheme: vi.fn() }))

vi.mock('@monaco-editor/react', async () => {
  const { useEffect, useRef } = await import('react')

  function MockEditor({ beforeMount, theme, value }: { beforeMount: (monaco: Monaco) => void; theme: string; value: string }) {
    const mount = useRef(beforeMount)
    useEffect(() => {
      mount.current({ editor: { defineTheme: editorTheme.defineTheme } } as Monaco)
    }, [])

    return <pre data-testid="editor" data-theme={theme}>{value}</pre>
  }

  return { default: MockEditor }
})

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

function ThemeControls() {
  const { changeTheme } = useTheme()

  return <button onClick={() => changeTheme('mars')} type="button">Use Mars theme</button>
}

function renderWorkspace(path = '/repo/repo-a') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <ThemeControls />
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
  vi.restoreAllMocks()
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

    expect(within(header).getByText('Waiting to start indexing. Repository browsing is available.')).toBeTruthy()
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
    ['completed', 'Repository ready. Indexed source files are available for future chat answers.'],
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
  it('keeps the default editor colors in the Mars workspace', async () => {
    renderWorkspace('/repo/repo-a?theme=mars')
    await screen.findByLabelText('Repository indexing status')
    const explorer = within(screen.getByRole('navigation', { name: 'Repository files' }))

    fireEvent.click(explorer.getByRole('button', { name: 'index.ts' }))

    expect((await screen.findByTestId('editor')).getAttribute('data-theme')).toBe('repomind')
    expect(editorTheme.defineTheme).toHaveBeenLastCalledWith('repomind', {
      base: 'vs-dark', inherit: true,
      colors: {
        'editor.background': '#2C2E39', 'editor.foreground': '#E7E6EF',
        'editorLineNumber.foreground': '#BCBBC8', 'editorLineNumber.activeForeground': '#FF9FC4',
        'editor.lineHighlightBackground': '#482F40', 'editor.selectionBackground': '#68435C',
        'editorCursor.foreground': '#FF9FC4',
      },
      rules: [
        { token: 'keyword', foreground: 'FF9FC4' }, { token: 'string', foreground: 'B1E3CB' },
        { token: 'type.identifier', foreground: 'B1DAF3' }, { token: 'comment', foreground: 'BCBBC8' },
      ],
    })
  })

  it('keeps the editor mounted and the default colors when the app theme changes', async () => {
    await openWorkspace()
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Repository files' })).getByRole('button', { name: 'index.ts' }))
    const editor = await screen.findByTestId('editor')

    expect(editorTheme.defineTheme).toHaveBeenLastCalledWith('repomind', expect.objectContaining({
      colors: expect.objectContaining({ 'editor.background': '#2C2E39', 'editor.foreground': '#E7E6EF' }),
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Use Mars theme' }))

    expect(screen.getByTestId('editor')).toBe(editor)
    expect(screen.getByTestId('editor').getAttribute('data-theme')).toBe('repomind')
    expect(within(screen.getByRole('navigation', { name: 'Repository files' })).getByRole('button', { name: 'index.ts' }).getAttribute('aria-pressed')).toBe('true')
    expect(editorTheme.defineTheme).toHaveBeenCalledOnce()
    expect(fetchRepositoryFileContents).toHaveBeenCalledOnce()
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

describe('workspace panel layout', () => {
  function mockPanelWidths() {
    let total = 1100
    const rect = HTMLElement.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.firstElementChild?.id === 'repository-explorer') return new DOMRect(0, 0, total, 700)
      if (this.id === 'repository-explorer') {
        const width = this.style.getPropertyValue('--workspace-explorer-track')
        const track = this.parentElement?.style.getPropertyValue('--workspace-explorer-track')

        return new DOMRect(0, 0, this.hidden ? 0 : parseFloat(track || width) || 224, 700)
      }
      if (this.id === 'repository-chat') {
        const track = this.parentElement?.style.getPropertyValue('--workspace-chat-track')

        return new DOMRect(0, 0, parseFloat(track ?? '') || 304, 700)
      }

      return rect.call(this)
    })

    return (width: number) => { total = width; window.dispatchEvent(new Event('resize')) }
  }

  it('hides and restores the explorer without losing its files, selection, or focus', async () => {
    mockPanelWidths()
    await openWorkspace()
    const explorer = screen.getByRole('complementary', { name: 'Repository explorer' })
    const hide = screen.getByRole('button', { name: 'Hide explorer' })
    const separator = screen.getByRole('separator', { name: 'Resize explorer' })

    expect(within(explorer).getByRole('heading', { name: 'owner/repo' }).getAttribute('title')).toBe('owner/repo')
    expect(within(explorer).queryByRole('heading', { name: 'Explorer' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Repository information' })).toBeNull()
    expect(explorer.parentElement?.getBoundingClientRect().width).toBe(1100)
    expect(explorer.getBoundingClientRect().width).toBe(224)
    expect(separator.getAttribute('aria-valuenow')).toBe('224')
    const code = screen.getByRole('region', { name: 'Code viewer' })
    expect(code.querySelector('header')).toBeNull()
    expect(within(code).getByText('Open a file')).toBeTruthy()
    expect(hide.textContent).toBe('')
    expect(hide.getAttribute('title')).toBe('Hide explorer')
    expect(hide.querySelector('.lucide-chevrons-left')).toBeTruthy()
    fireEvent.keyDown(separator, { key: 'ArrowRight', shiftKey: true })
    expect(separator.getAttribute('aria-valuenow')).toBe('284')
    fireEvent.click(within(explorer).getByRole('button', { name: 'index.ts' }))
    await screen.findByTestId('editor')
    fireEvent.click(hide)

    expect(explorer.hidden).toBe(true)
    expect(separator.getAttribute('aria-valuetext')).toBe('Explorer hidden')
    expect(code.querySelector('header')?.textContent).toBe('')
    expect(screen.getByRole('button', { name: 'Show explorer' })).toBe(document.activeElement)
    expect(screen.getByRole('button', { name: 'Show explorer' }).textContent).toBe('')
    expect(screen.getByRole('button', { name: 'Show explorer' }).querySelector('.lucide-folder-tree')).toBeTruthy()
    expect(screen.getByTestId('editor').textContent).toBe('const answer = 42')
    fireEvent.click(screen.getByRole('button', { name: 'Show explorer' }))
    expect(explorer.hidden).toBe(false)
    expect(separator.getAttribute('aria-valuenow')).toBe('284')
    expect(hide).toBe(document.activeElement)
    expect(within(explorer).getByRole('button', { name: 'index.ts' }).getAttribute('aria-pressed')).toBe('true')
    expect(code.querySelector('header')).toBeNull()
    expect(fetchRepositoryFileContents).toHaveBeenCalledOnce()
  })

  it('supports pointer dragging, collapse, and minimum widths for code and chat', async () => {
    mockPanelWidths()
    await openWorkspace()
    const explorer = screen.getByRole('separator', { name: 'Resize explorer' })
    const chat = screen.getByRole('separator', { name: 'Resize chat' })
    const workspace = explorer.parentElement!

    fireEvent(explorer, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 224 }))
    fireEvent(window, new MouseEvent('pointermove', { clientX: 324 }))
    expect(explorer.getAttribute('aria-valuenow')).toBe('324')
    expect(workspace.getAttribute('data-resizing')).toBe('true')
    fireEvent(window, new MouseEvent('pointermove', { clientX: 900 }))
    expect(explorer.getAttribute('aria-valuenow')).toBe('460')
    fireEvent(window, new MouseEvent('pointermove', { clientX: 0 }))
    expect(explorer.getAttribute('aria-valuenow')).toBe('0')
    fireEvent(window, new MouseEvent('pointerup'))
    expect(workspace.getAttribute('data-resizing')).toBe('false')
    fireEvent(explorer, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 0 }))
    fireEvent(window, new MouseEvent('pointermove', { clientX: 180 }))
    expect(explorer.getAttribute('aria-valuenow')).toBe('180')
    fireEvent(window, new MouseEvent('pointercancel'))

    fireEvent(chat, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 800 }))
    fireEvent(window, new MouseEvent('pointermove', { clientX: 900 }))
    expect(chat.getAttribute('aria-valuetext')).toBe('Chat width: 256 pixels')
    fireEvent(window, new MouseEvent('pointermove', { clientX: 0 }))
    expect(chat.getAttribute('aria-valuetext')).toBe('Chat width: 584 pixels')
    fireEvent(window, new MouseEvent('pointerup'))
  })

  it('supports keyboard limits and keeps resized panels in bounds when the viewport shrinks', async () => {
    const setWidth = mockPanelWidths()
    await openWorkspace()
    const explorer = screen.getByRole('separator', { name: 'Resize explorer' })
    const chat = screen.getByRole('separator', { name: 'Resize chat' })

    fireEvent.keyDown(explorer, { key: 'Home' })
    expect(explorer.getAttribute('aria-valuenow')).toBe('0')
    fireEvent.keyDown(explorer, { key: 'ArrowRight' })
    expect(explorer.getAttribute('aria-valuenow')).toBe('176')
    fireEvent.keyDown(explorer, { key: 'End' })
    expect(explorer.getAttribute('aria-valuenow')).toBe('460')
    fireEvent.keyDown(chat, { key: 'Home' })
    expect(chat.getAttribute('aria-valuetext')).toBe('Chat width: 304 pixels')
    fireEvent.keyDown(chat, { key: 'End' })
    expect(chat.getAttribute('aria-valuetext')).toBe('Chat width: 256 pixels')
    fireEvent.keyDown(explorer, { key: 'End' })
    expect(explorer.getAttribute('aria-valuenow')).toBe('508')
    act(() => setWidth(801))
    expect(explorer.getAttribute('aria-valuenow')).toBe('209')
    expect(chat.getAttribute('aria-valuetext')).toBe('Chat width: 256 pixels')
  })
})
