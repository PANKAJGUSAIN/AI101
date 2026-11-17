// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import { AuthPage } from './AuthPage'

vi.mock('../../services/auth', () => ({ auth: null }))

afterEach(cleanup)

it.each([
  ['signin', 'Sign in'],
  ['signup', 'Sign up'],
] as const)('shows email entry without a password on %s', (mode, action) => {
  render(<MemoryRouter><AuthPage mode={mode} /></MemoryRouter>)

  const email = screen.getByRole('textbox', { name: 'Email address' })

  expect(email.getAttribute('type')).toBe('email')
  expect(email.getAttribute('autocomplete')).toBe('email')
  expect(email.hasAttribute('required')).toBe(true)
  expect(screen.queryByLabelText(/password/i)).toBeNull()
  expect(screen.getByText('We’ll email you a one-time code. No password needed.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Continue with email' })).toBeTruthy()
  expect(screen.getByRole('button', { name: `${action} with GitHub` })).toBeTruthy()
  expect(screen.getByRole('button', { name: `${action} with Google` })).toBeTruthy()
})

it('reports unavailable email authentication when Supabase is unconfigured', () => {
  render(<MemoryRouter><AuthPage mode="signup" /></MemoryRouter>)

  fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: 'user@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue with email' }))

  expect(screen.getByRole('status').textContent).toContain('Email sign-in is unavailable on this site.')
})
