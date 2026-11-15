# RepoMind Frontend

RepoMind's frontend is a React and TypeScript application built with Vite. It
connects to the RepoMind backend to initialize repositories and browse files.

## Development

Install dependencies and start the development server from this directory:

```sh
npm install
npm run dev
```

## Themes

The app uses its default styling when the `theme` query parameter is absent or
empty. The default CSS variables are defined for `:root` and
`[data-theme="default"]`. To select a theme, use `?theme=your-theme`. The
current value is exposed through `useTheme()` and applied as `data-theme` on
the document body. The available named theme is `mars`: open `?theme=mars` for
a light palette inspired by [Mars Cosmetics](https://marscosmetics.in/), with
burgundy actions, warm white surfaces, and a black header and code editor.
Other custom values are accepted without changing the default styles until a
theme is added. The Monaco editor keeps RepoMind's default editor colors in
every app theme.
The parameter is preserved across in-app navigation. URL-encode special
characters, for example `?theme=h%26m` for `h&m`.

## Repository workspace layout

Drag the dividers to resize the explorer, code viewer, and chat on desktop.
The explorer can be hidden with its header button or by dragging it to the left;
use the button in the code toolbar to restore it. Code and chat retain minimum
widths. The dividers also support Left/Right arrow keys, Shift for larger steps,
and Home/End to reach their limits. On mobile, panels stack instead.

## Chat voice input

The microphone uses the browser’s Web Speech API. It asks for microphone
permission only when selected and inserts speech into the chat field for review
before sending. Browser support varies; Chrome and Edge are recommended. Audio
may be processed by the browser’s speech service. When voice input is unavailable
or permission is denied, the chat shows a message and typing remains available.

## Available scripts

- `npm run dev` starts the Vite development server.
- `npm run build` type-checks and builds the application.
- `npm run lint` runs ESLint.
- `npm test` runs the Vitest tests once.
- `npm run test:e2e` runs Chromium smoke tests on desktop and mobile against
  the production build. Run `npm run build` and `npx playwright install chromium`
  first.
- `npm run preview` serves the production build locally.

## Continuous integration

The frontend GitHub Actions workflow runs on every pull request targeting `main`
and on pushes to `main` when frontend files or the workflow change. It installs
with `npm ci`, audits dependencies for high/critical vulnerabilities, lints,
runs unit tests, builds, and runs desktop/mobile browser tests. The tested build
is uploaded as `frontend-dist`; failed browser runs retain reports and traces.
Artifacts are retained for seven days. The browser tests mock the API; they do
not require live credentials. The application is not deployed by this workflow.
