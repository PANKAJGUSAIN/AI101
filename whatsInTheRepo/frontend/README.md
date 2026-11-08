# RepoMind Frontend

RepoMind's frontend is a React and TypeScript application built with Vite. It
connects to the RepoMind backend to initialize repositories and browse files.

## Development

Install dependencies and start the development server from this directory:

```sh
npm install
npm run dev
```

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
