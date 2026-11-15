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
  await expect(page.locator('body')).toHaveCSS('--rm-code-folder', '#97a8c3')
  await expect(page.locator('body')).toHaveCSS('--rm-font-family', /Geist Variable/)
  await expect(page.locator('body')).toHaveCSS('--witp-font-family', '')
  await expect(page.getByRole('link', { name: 'RepoMind home' })).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCSS('color', 'rgb(255, 255, 255)')

  await page.goto('/?theme=h%26m')

  await expect(page.locator('body')).toHaveAttribute('data-theme', 'h&m')
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'h&m')
  await expect(page).toHaveURL('/signin?theme=h%26m')
})

test('defines layout tokens globally and keeps the narrow gutter', async ({ page }) => {
  await page.goto('/?theme=mars')

  await expect(page.locator('body')).toHaveCSS('--rm-toolbar-height', '3.25rem')
  await page.setViewportSize({ width: 360, height: 720 })
  await expect(page.locator('body')).toHaveCSS('--rm-gutter', /^0?\.875rem$/)
  await expect(page.locator('main > header')).toHaveCSS('padding-left', '14px')
})

test('applies the Mars palette and keeps it on navigation', async ({ page }) => {
  await page.goto('/?theme=mars')

  await expect(page.locator('body')).toHaveAttribute('data-theme', 'mars')
  await expect(page.locator('body')).toHaveCSS('color-scheme', 'light')
  await expect(page.locator('body')).toHaveCSS('--rm-code-folder', '#645c52')
  await expect(page.locator('body')).toHaveCSS('--rm-editor', '#111111')
  await expect(page.locator('body')).toHaveCSS('--rm-card', '#ffffff')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(248, 247, 243)')
  await expect(page.getByRole('link', { name: 'RepoMind home' })).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(page.locator('main > header')).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(page.getByRole('link', { name: 'Sign up' })).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(page.getByRole('button', { name: 'Analyze repository' })).toHaveCSS('background-color', 'rgb(166, 25, 46)')
  await expect(page.getByRole('button', { name: 'Analyze repository' })).toHaveCSS('color', 'rgb(255, 255, 255)')

  await page.getByRole('link', { name: 'Sign in' }).click()

  await expect(page).toHaveURL('/signin?theme=mars')
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'mars')
  await expect(page.getByRole('button', { name: 'Sign in with GitHub' })).toHaveCSS('color', 'rgb(255, 255, 255)')
  await page.goto('/')
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'default')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(248, 246, 248)')
})

test('gives GitHub and Google sign-up buttons matching visible borders', async ({ page }) => {
  for (const [path, color] of [
    ['/signup', 'rgb(184, 178, 189)'],
    ['/signup?theme=mars', 'rgb(133, 124, 111)'],
  ]) {
    await page.goto(path)

    for (const provider of ['GitHub', 'Google']) {
      const button = page.getByRole('button', { name: `Sign up with ${provider}` })

      await expect(button).toHaveCSS('border-top-width', '1px')
      await expect(button).toHaveCSS('border-top-style', 'solid')
      await expect(button).toHaveCSS('border-top-color', color)
    }
  }
})

test('keeps the highlighted example line without a left border', async ({ page }) => {
  await page.goto('/?theme=mars')

  const highlightedLine = page.locator('#how-it-works mark')

  await expect(highlightedLine).toBeVisible()
  await expect(highlightedLine).toHaveCSS('box-shadow', 'none')
  await expect(highlightedLine).toHaveCSS('background-color', 'rgb(58, 20, 28)')
})

test('validates repository URLs without submitting them', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Analyze repository' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    'Enter a GitHub repository URL like https://github.com/owner/repository.',
  )
  await expect(page).toHaveURL('/')
})

test('shows indexing errors without a dark left border', async ({ page }) => {
  await page.route(apiUrl, async (route) => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
    }

    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers })

      return
    }

    await route.fulfill({ status: 429, headers, json: { message: 'GitHub API rate limit exceeded.' } })
  })

  await page.goto('/?theme=mars')
  await page.getByRole('textbox', { name: 'GitHub repository URL' }).fill('https://github.com/owner/repo')
  await page.getByRole('button', { name: 'Analyze repository' }).click()

  const error = page.getByRole('alert')

  await expect(error).toHaveText('GitHub API rate limit exceeded.')
  await expect(error).toHaveCSS('border-left-width', '0px')
  await expect(error).toHaveCSS('color', 'rgb(180, 35, 56)')
  await expect(error).toHaveCSS('background-color', 'rgb(242, 236, 227)')
})

test('submits a repository, opens its workspace and browses a file', async ({ page }) => {
  let fileRequests = 0
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', {
      configurable: true,
      value: class {
        start() { return undefined }
        stop() { return undefined }
        abort() { return undefined }
      },
    })
  })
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
  const chatInput = page.getByRole('textbox', { name: 'Ask a question about this repository' })

  await expect(chatInput).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(chatInput).toHaveJSProperty('tagName', 'TEXTAREA')
  await expect(chatInput.locator('..').getByRole('button', { name: 'Send' })).toBeVisible()
  const mic = chatInput.locator('..').getByRole('button', { name: /voice input/ })

  await mic.click()
  await expect.poll(() => mic.evaluate((element) => getComputedStyle(element, '::after').animationName)).not.toBe('none')
  await expect.poll(() => mic.evaluate((element) => getComputedStyle(element, '::after').borderTopStyle)).toBe('solid')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => mic.evaluate((element) => getComputedStyle(element, '::after').animationName)).toBe('none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await chatInput.locator('..').getByRole('button', { name: 'Stop voice input' }).click()
  await chatInput.focus()
  await expect(chatInput.locator('..')).toHaveCSS('box-shadow', 'none')
  const initialHeight = await chatInput.evaluate((element) => element.getBoundingClientRect().height)
  const initialWidth = await chatInput.evaluate((element) => element.getBoundingClientRect().width)
  const footer = chatInput.locator('../..')
  const initialFooterHeight = await footer.evaluate((element) => element.getBoundingClientRect().height)
  const send = chatInput.locator('..').getByRole('button', { name: 'Send' })

  await chatInput.fill('First line\nSecond line\nThird line')
  await expect.poll(() => chatInput.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(initialHeight)
  await expect.poll(() => chatInput.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThan(initialWidth)
  await expect.poll(() => footer.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(initialFooterHeight)
  await expect.poll(async () => {
    const input = await chatInput.boundingBox()
    const button = await send.boundingBox()

    return Boolean(input && button && button.y >= input.y + input.height)
  }).toBe(true)
  await chatInput.fill('x'.repeat(120))
  await expect(chatInput.locator('..')).toHaveAttribute('data-multiline', 'true')
  await expect.poll(() => chatInput.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThan(initialWidth)
  await chatInput.fill(Array.from({ length: 30 }, (_, index) => `Line ${index + 1}`).join('\n'))
  await expect(chatInput).toHaveCSS('max-height', '160px')
  await expect.poll(() => chatInput.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  await expect(chatInput.locator('..').getByRole('button', { name: 'Send' })).toBeVisible()
  await chatInput.fill('Short question')
  await expect.poll(() => chatInput.evaluate((element) => element.getBoundingClientRect().height)).toBe(initialHeight)
  await expect.poll(() => chatInput.evaluate((element) => element.getBoundingClientRect().width)).toBe(initialWidth)
  await expect(chatInput.locator('..')).toHaveAttribute('data-multiline', 'false')

  await page.setViewportSize({ width: 1600, height: 720 })
  await chatInput.fill('x'.repeat(19))
  await expect(chatInput.locator('..')).toHaveAttribute('data-multiline', 'false')
  await page.setViewportSize({ width: 820, height: 720 })
  await expect(chatInput.locator('..')).toHaveAttribute('data-multiline', 'true')

  const explorer = page.getByRole('navigation', { name: 'Repository files' })
  await explorer.getByRole('button', { name: 'index.ts' }).click()
  await expect(explorer.getByRole('button', { name: 'index.ts' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('navigation', { name: 'File location' }).getByRole('button', { name: 'index.ts', exact: true })).toBeVisible()
  await expect.poll(() => fileRequests).toBe(1)
  await expect(page.getByText('Loading file content...')).toHaveCount(0)
})

async function openResizableWorkspace(page: import('@playwright/test').Page) {
  await page.route(`${apiUrl}**`, async (route) => {
    const headers = { 'access-control-allow-origin': '*' }
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/status')) {
      await route.fulfill({
        headers, json: { repositoryId, status: 'completed', currentStage: 'completed', progress: 100, repository, tree },
      })
    } else {
      await route.fulfill({ headers, contentType: 'text/event-stream', body: '' })
    }
  })
  await page.goto(`/repo/${repositoryId}?theme=mars`)
  await expect(page.getByRole('region', { name: 'Code viewer' })).toBeVisible()
}

test('aligns composer text and controls in single-line and multiline layouts', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1200, height: 800 })
  await openResizableWorkspace(page)
  const input = page.getByRole('textbox', { name: 'Ask a question about this repository' })
  const row = input.locator('..')
  const mic = row.getByRole('button', { name: 'Start voice input' })
  const send = row.getByRole('button', { name: 'Send' })

  await expect(row).toHaveAttribute('data-multiline', 'false')
  await expect(input).toHaveCSS('padding-top', '8px')
  await expect(input).toHaveCSS('padding-bottom', '8px')
  await expect(input).toHaveCSS('line-height', '22px')
  await expect.poll(async () => {
    const field = await input.boundingBox()
    const voice = await mic.boundingBox()
    const submit = await send.boundingBox()

    return Boolean(field && voice && submit
      && Math.abs(field.y + field.height / 2 - (voice.y + voice.height / 2)) <= 1
      && Math.abs(field.y + field.height / 2 - (submit.y + submit.height / 2)) <= 1)
  }).toBe(true)
  await input.fill('Short question')
  await expect(row).toHaveAttribute('data-multiline', 'false')
  await expect.poll(() => input.evaluate((element) => element.scrollHeight === element.clientHeight)).toBe(true)

  await input.fill('First line\nSecond line')
  await expect(row).toHaveAttribute('data-multiline', 'true')
  await expect.poll(async () => {
    const field = await input.boundingBox()
    const voice = await mic.boundingBox()
    const submit = await send.boundingBox()

    return Boolean(field && voice && submit && voice.y >= field.y + field.height
      && Math.abs(voice.y + voice.height / 2 - (submit.y + submit.height / 2)) <= 1)
  }).toBe(true)
  await input.fill('')
  await expect(row).toHaveAttribute('data-multiline', 'false')
})

test('resizes workspace panels, enforces minimums and restores a hidden explorer', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop panels are resizable; mobile panels stack.')
  await page.setViewportSize({ width: 1200, height: 800 })
  await openResizableWorkspace(page)
  const explorer = page.getByRole('separator', { name: 'Resize explorer' })
  const chat = page.getByRole('separator', { name: 'Resize chat' })
  const code = page.getByRole('region', { name: 'Code viewer' })
  const explorerPanel = page.locator('#repository-explorer')
  const chatPanel = page.locator('#repository-chat')
  await expect(explorerPanel.getByRole('heading', { name: 'owner/repo' })).toHaveAttribute('title', 'owner/repo')
  await expect(page.getByRole('region', { name: 'Repository information' })).toHaveCount(0)
  await expect(chatPanel.getByLabel('Repository indexing status')).toBeVisible()
  await expect(code.locator('header')).toHaveCount(0)
  await expect(code.getByText('Open a file')).toBeVisible()
  await expect(code).toHaveCSS('background-color', 'rgb(17, 17, 17)')
  await expect(code).toHaveCSS('color', 'rgb(248, 247, 243)')
  const initialExplorer = await explorerPanel.boundingBox()
  const initialChat = await chatPanel.boundingBox()
  if (!initialExplorer || !initialChat) throw new Error('Workspace panels are missing')
  const hide = page.getByRole('button', { name: 'Hide explorer' })
  await expect(hide).toHaveText('')
  await expect(hide).toHaveAttribute('title', 'Hide explorer')
  await expect(hide).toHaveCSS('border-top-width', '1px')
  await expect(hide).toHaveCSS('color', 'rgb(141, 12, 40)')

  const handle = await explorer.boundingBox()
  if (!handle) throw new Error('Explorer separator is missing')
  await page.mouse.move(handle.x + 4, handle.y + 100)
  await page.mouse.down()
  await page.mouse.move(handle.x + 104, handle.y + 100)
  await page.mouse.up()
  await expect.poll(async () => (await explorerPanel.boundingBox())?.width).toBeCloseTo(initialExplorer.width + 100, 0)
  await expect.poll(async () => (await code.boundingBox())?.width).toBeGreaterThanOrEqual(320)

  await explorer.focus()
  await page.keyboard.press('Home')
  await expect(explorerPanel).toBeHidden()
  await expect(code.locator('header')).toHaveText('')
  await expect(page.getByRole('button', { name: 'Show explorer' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show explorer' })).toHaveText('')
  await expect(page.getByRole('button', { name: 'Show explorer' }).locator('svg.lucide-folder-tree')).toBeVisible()
  await page.getByRole('button', { name: 'Show explorer' }).click()
  await expect(explorerPanel).toBeVisible()
  await expect(code.locator('header')).toHaveCount(0)
  await expect.poll(async () => (await explorerPanel.boundingBox())?.width).toBeCloseTo(initialExplorer.width + 100, 0)

  await chat.focus()
  await page.keyboard.press('End')
  await expect.poll(async () => (await chatPanel.boundingBox())?.width).toBe(256)
  await expect.poll(async () => (await code.boundingBox())?.width).toBeGreaterThanOrEqual(320)
  await page.keyboard.press('Home')
  await expect.poll(async () => (await chatPanel.boundingBox())?.width).toBeGreaterThan(initialChat.width)
  await expect.poll(async () => (await code.boundingBox())?.width).toBe(320)
  await page.setViewportSize({ width: 801, height: 800 })
  await expect.poll(async () => (await code.boundingBox())?.width).toBe(320)
  await expect.poll(async () => (await chatPanel.boundingBox())?.width).toBe(256)
  await expect.poll(async () => (await explorerPanel.boundingBox())?.width).toBe(209)
})

test('stacks panels on mobile and keeps the explorer toggle available', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile layout stacks panels.')
  await openResizableWorkspace(page)
  const explorer = page.locator('#repository-explorer')
  const code = page.getByRole('region', { name: 'Code viewer' })
  const chat = page.locator('#repository-chat')
  const explorerBox = await explorer.boundingBox()
  const codeBox = await code.boundingBox()
  const chatBox = await chat.boundingBox()
  if (!explorerBox || !codeBox || !chatBox) throw new Error('Workspace panels are missing')
  expect(codeBox.y).toBeGreaterThan(explorerBox.y)
  expect(chatBox.y).toBeGreaterThan(codeBox.y)
  await expect(page.locator('[aria-label="Resize explorer"]')).toBeHidden()
  await page.getByRole('button', { name: 'Hide explorer' }).click()
  await expect(explorer).toBeHidden()
  await page.getByRole('button', { name: 'Show explorer' }).click()
  await expect(explorer).toBeVisible()
})
