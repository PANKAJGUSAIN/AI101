import { expect, test } from '@playwright/test'

const apiUrl = 'http://localhost:5000/api/repositories'
const repositoryId = '11111111-1111-4111-8111-111111111111'
const repository = {
  name: 'repo', fullName: 'owner/repo', defaultBranch: 'main', language: 'TypeScript',
  htmlUrl: 'https://github.com/owner/repo',
}
const tree = [{ name: 'index.ts', path: 'index.ts', type: 'file', sha: 'abc' }]

test('applies the default and URL-provided data-theme to the body', async ({ page }) => {
  await page.goto('/')

  await expect(page.locator('body')).toHaveAttribute('data-theme', 'default')
  await expect(page.locator('body')).toHaveCSS('--rm-action', '#d8125b')

  await page.goto('/?theme=h%26m')

  await expect(page.locator('body')).toHaveAttribute('data-theme', 'h&m')
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'h&m')
  await expect(page).toHaveURL('/signin?theme=h%26m')
})

test('validates repository URLs without submitting them', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Analyze repository' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    'Enter a GitHub repository URL like https://github.com/owner/repository.',
  )
  await expect(page).toHaveURL('/')
})

test('submits a repository, opens its workspace and browses a file', async ({ page }) => {
  let fileRequests = 0
  await page.route(`${apiUrl}**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
    }

    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers })

      return
    }

    if (url.pathname === '/api/repositories') {
      expect(request.postDataJSON()).toEqual({ repositoryUrl: 'https://github.com/owner/repo' })
      await route.fulfill({ status: 202, headers, json: { repositoryId } })

      return
    }

    if (url.pathname.endsWith('/status')) {
      await route.fulfill({
        headers, json: {
          repositoryId, status: 'completed', currentStage: 'completed', progress: 100, repository, tree,
        },
      })

      return
    }

    if (url.pathname.endsWith('/files')) {
      fileRequests++
      expect(request.postDataJSON()).toEqual({ files: [{ repositoryId, path: 'index.ts' }] })
      await route.fulfill({
        headers, json: { files: [{ path: 'index.ts', content: 'const answer = 42', success: true }] },
      })

      return
    }

    await route.fulfill({ headers, contentType: 'text/event-stream', body: '' })
  })

  await page.goto('/')
  await page.getByRole('textbox', { name: 'GitHub repository URL' }).fill('https://github.com/owner/repo')
  await page.getByRole('button', { name: 'Analyze repository' }).click()

  await expect(page).toHaveURL(`/repo/${repositoryId}`)
  const explorer = page.getByRole('navigation', { name: 'Repository files' })
  await explorer.getByRole('button', { name: 'index.ts' }).click()
  await expect(explorer.getByRole('button', { name: 'index.ts' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('navigation', { name: 'File location' }).getByRole('button', { name: 'index.ts', exact: true })).toBeVisible()
  await expect.poll(() => fileRequests).toBe(1)
  await expect(page.getByText('Loading file content...')).toHaveCount(0)
})
