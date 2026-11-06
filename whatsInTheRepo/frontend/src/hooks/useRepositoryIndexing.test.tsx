// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useRepositoryIndexing } from './useRepositoryIndexing'

import type { RepositoryIndexingEvent } from '../types'

class MockEventSource {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  static instances: MockEventSource[] = []

  readyState = MockEventSource.CONNECTING
  url: string
  listeners = new Map<string, Set<EventListener>>()
  close = vi.fn(() => { this.readyState = MockEventSource.CLOSED })

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: EventListener) {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener) {
    this.listeners.get(type)?.delete(listener)
  }

  emit(type: string, data?: unknown) {
    const event = new MessageEvent(type, { data })
    this.listeners.get(type)?.forEach((listener) => listener(event))
  }

  open() {
    this.readyState = MockEventSource.OPEN
    this.emit('open')
  }

  error(readyState = MockEventSource.CONNECTING) {
    this.readyState = readyState
    this.emit('error')
  }

  status(payload: Partial<RepositoryIndexingEvent> = {}, repositoryId = 'repo-a') {
    this.emit('indexing-status', JSON.stringify({
      repositoryId,
      indexingStatus: 'indexing',
      indexingStage: 'processing_files',
      indexingProgress: 30,
      indexingError: null,
      ...payload,
    }))
  }
}

function latest() {
  return MockEventSource.instances[MockEventSource.instances.length - 1]
}

beforeEach(() => {
  MockEventSource.instances = []
  vi.stubGlobal('EventSource', MockEventSource)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useRepositoryIndexing', () => {
  it('connects using the API configuration and processes active indexing updates', () => {
    const { result } = renderHook(() => useRepositoryIndexing('repo/a'))
    const source = latest()

    expect(source.url).toBe('http://localhost:5000/api/repositories/repo%2Fa/indexing/events')
    expect(result.current.connection).toBe('connecting')
    act(() => source.open())
    expect(result.current.connection).toBe('connected')
    act(() => source.status({ indexingStage: 'preparing_files', indexingProgress: 10 }, 'repo/a'))
    expect(result.current).toMatchObject({
      indexingStatus: 'indexing', indexingStage: 'preparing_files', indexingProgress: 10,
    })
    act(() => source.status({ indexingStage: 'generating_embeddings', indexingProgress: 70 }, 'repo/a'))
    expect(result.current).toMatchObject({
      indexingStage: 'generating_embeddings', indexingProgress: 70, connection: 'connected',
    })
    expect(source.close).not.toHaveBeenCalled()
  })

  it.each(['completed', 'partial', 'failed'] as const)('closes on %s and ignores subsequent events', (status) => {
    const { result } = renderHook(() => useRepositoryIndexing('repo-a'))
    const source = latest()

    act(() => source.status({
      indexingStatus: status, indexingStage: status, indexingProgress: status === 'failed' ? 70 : 100,
      indexingError: status === 'completed' ? null : 'Some files were unavailable',
    }))
    expect(result.current).toMatchObject({
      indexingStatus: status, indexingStage: status, connection: 'closed',
      indexingError: status === 'completed' ? null : 'Some files were unavailable',
    })
    expect(source.close).toHaveBeenCalledTimes(1)
    expect([...source.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true)
    act(() => source.status())
    expect(result.current.indexingStatus).toBe(status)
  })

  it('ignores malformed and mismatched events without overwriting the latest valid state', () => {
    const { result } = renderHook(() => useRepositoryIndexing('repo-a'))
    const source = latest()

    act(() => source.status())
    const valid = result.current

    act(() => source.emit('indexing-status', '{not-json'))
    expect(result.current).toMatchObject({ ...valid, eventError: 'Received an invalid indexing update.' })
    for (const invalid of [
      { indexingStatus: 'unknown' }, { indexingStage: 'unknown' }, { indexingProgress: -1 },
      { indexingProgress: 101 }, { indexingProgress: '30' }, { indexingError: 123 },
      { indexingStage: 'completed' }, { indexingStatus: 'completed', indexingStage: 'failed' },
      { repositoryId: 123 },
    ]) {
      act(() => source.status(invalid as Partial<RepositoryIndexingEvent>))
      expect(result.current.indexingStatus).toBe('indexing')
      expect(result.current.indexingProgress).toBe(30)
    }

    act(() => source.status({}, 'repo-b'))
    expect(result.current.indexingProgress).toBe(30)
    act(() => source.status({ indexingProgress: 50, indexingStage: 'preparing_embeddings' }))
    expect(result.current).toMatchObject({ indexingProgress: 50, eventError: null })
  })

  it('preserves indexing state during automatic reconnection and handles a closed native connection', () => {
    const { result } = renderHook(() => useRepositoryIndexing('repo-a'))
    const source = latest()

    act(() => source.open())
    act(() => source.status())
    act(() => source.error())
    expect(result.current).toMatchObject({ connection: 'reconnecting', indexingStatus: 'indexing', indexingProgress: 30 })
    expect(source.close).not.toHaveBeenCalled()
    expect(MockEventSource.instances).toHaveLength(1)
    act(() => source.open())
    expect(result.current.connection).toBe('connected')
    act(() => source.status({ indexingProgress: 70, indexingStage: 'generating_embeddings' }))
    expect(result.current.indexingProgress).toBe(70)
    act(() => source.error(MockEventSource.CLOSED))
    expect(result.current.connection).toBe('disconnected')
    expect(source.close).not.toHaveBeenCalled()
  })

  it('cleans up and prevents stale events on repository switches and unmount', () => {
    const { result, rerender, unmount } = renderHook(
      ({ id }) => useRepositoryIndexing(id),
      { initialProps: { id: 'repo-a' } },
    )
    const first = latest()
    const stale = [...(first.listeners.get('indexing-status') ?? [])][0]

    act(() => first.status())
    rerender({ id: 'repo-b' })
    const second = latest()

    expect(result.current).toMatchObject({ repositoryId: 'repo-b', indexingStatus: 'pending', connection: 'connecting' })
    expect(first.close).toHaveBeenCalledTimes(1)
    expect(MockEventSource.instances).toHaveLength(2)
    expect([...first.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true)
    act(() => stale(new MessageEvent('indexing-status', { data: JSON.stringify({
      repositoryId: 'repo-a', indexingStatus: 'completed', indexingStage: 'completed',
      indexingProgress: 100, indexingError: null,
    }) })))
    act(() => second.status({}, 'repo-a'))
    expect(result.current.indexingStatus).toBe('pending')
    act(() => second.status({}, 'repo-b'))
    expect(result.current.indexingProgress).toBe(30)
    unmount()
    expect(second.close).toHaveBeenCalledTimes(1)
    expect([...second.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true)
  })

  it('has no duplicate active connections and restores state through the endpoint in Strict Mode', () => {
    const { result, unmount } = renderHook(() => useRepositoryIndexing('repo-a'), { wrapper: StrictMode })

    expect(MockEventSource.instances).toHaveLength(2)
    const [initial, current] = MockEventSource.instances
    expect(initial.close).toHaveBeenCalledTimes(1)
    expect(current.close).not.toHaveBeenCalled()
    act(() => current.status({ indexingStatus: 'completed', indexingStage: 'completed', indexingProgress: 100 }))
    expect(result.current.indexingStatus).toBe('completed')
    expect(current.close).toHaveBeenCalledTimes(1)
    unmount()
    expect(current.close).toHaveBeenCalledTimes(1)

    const refreshed = renderHook(() => useRepositoryIndexing('repo-a'))
    const source = latest()
    expect(refreshed.result.current.indexingStatus).toBe('pending')
    act(() => source.status({ indexingStatus: 'completed', indexingStage: 'completed', indexingProgress: 100 }))
    expect(refreshed.result.current.indexingStatus).toBe('completed')
  })
})
