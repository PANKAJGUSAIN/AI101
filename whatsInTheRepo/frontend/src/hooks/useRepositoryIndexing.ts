import { useEffect, useState } from 'react'

import { isRepositoryIndexingEvent } from '../helper'
import { repositoryIndexingEventsUrl } from '../services/repositories'

import type {
  RepositoryIndexingConnection,
  RepositoryIndexingStage,
  RepositoryIndexingStatus,
} from '../types'

export interface RepositoryIndexingState {
  repositoryId: string | null | undefined
  indexingStatus: RepositoryIndexingStatus
  indexingStage: RepositoryIndexingStage
  indexingProgress: number
  indexingError: string | null
  connection: RepositoryIndexingConnection
  eventError: string | null
}

function initialState(repositoryId: string | null | undefined): RepositoryIndexingState {
  return {
    repositoryId,
    indexingStatus: 'pending',
    indexingStage: 'pending',
    indexingProgress: 0,
    indexingError: null,
    connection: repositoryId ? 'connecting' : 'closed',
    eventError: null,
  }
}

export function isTerminalIndexingStatus(status: RepositoryIndexingStatus): boolean {
  return status === 'completed' || status === 'partial' || status === 'failed'
}

export function useRepositoryIndexing(repositoryId: string | null | undefined): RepositoryIndexingState {
  const [state, setState] = useState(() => initialState(repositoryId))

  if (state.repositoryId !== repositoryId) {
    setState(initialState(repositoryId))
  }

  useEffect(() => {
    if (!repositoryId) {
      return
    }

    let active = true
    const source = new EventSource(repositoryIndexingEventsUrl(repositoryId))

    function close() {
      if (!active) {
        return
      }

      active = false
      source.removeEventListener('open', onOpen)
      source.removeEventListener('error', onError)
      source.removeEventListener('indexing-status', onIndexingStatus)
      source.close()
    }

    function onOpen() {
      if (active) {
        setState((current) => current.repositoryId === repositoryId
          ? { ...current, connection: 'connected' }
          : current)
      }
    }

    function onError() {
      if (active) {
        const connection = source.readyState === EventSource.CLOSED
          ? 'disconnected'
          : 'reconnecting'

        setState((current) => current.repositoryId === repositoryId
          ? { ...current, connection }
          : current)
      }
    }

    function onIndexingStatus(event: MessageEvent<string>) {
      if (!active) {
        return
      }

      let payload: unknown

      try {
        payload = typeof event.data === 'string' ? JSON.parse(event.data) : null
      } catch {
        payload = null
      }

      if (!isRepositoryIndexingEvent(payload)) {
        setState((current) => current.repositoryId === repositoryId
          ? { ...current, eventError: 'Received an invalid indexing update.' }
          : current)

        return
      }

      if (payload.repositoryId !== repositoryId) {
        return
      }

      const { indexingStatus, indexingStage, indexingProgress, indexingError } = payload
      const terminal = isTerminalIndexingStatus(indexingStatus)

      setState((current) => current.repositoryId === repositoryId
        ? {
          ...current,
          indexingStatus,
          indexingStage,
          indexingProgress,
          indexingError,
          connection: terminal ? 'closed' : 'connected',
          eventError: null,
        }
        : current)

      if (terminal) {
        close()
      }
    }

    source.addEventListener('open', onOpen)
    source.addEventListener('error', onError)
    source.addEventListener('indexing-status', onIndexingStatus)

    return close
  }, [repositoryId])

  return state.repositoryId === repositoryId ? state : initialState(repositoryId)
}
