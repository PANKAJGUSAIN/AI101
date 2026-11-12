// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'

import { RepositoryContextProvider } from '../../context/RepositoryContextProvider'
import { LandingPage } from './LandingPage'

afterEach(cleanup)

it('shows the landing content without a recently explored section', () => {
  render(
    <MemoryRouter>
      <RepositoryContextProvider>
        <LandingPage />
      </RepositoryContextProvider>
    </MemoryRouter>,
  )

  expect(screen.getByRole('heading', { name: 'Explore a GitHub repository' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Analyze repository' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'What happens when I submit a repository?' })).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Recently explored' })).toBeNull()
  expect(screen.queryByRole('link', { name: /Reopen/ })).toBeNull()
  expect(screen.getByRole('contentinfo')).toBeTruthy()
})
