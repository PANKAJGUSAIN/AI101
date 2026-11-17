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
a dark, Mars-inspired palette with warm orange actions and dark surfaces.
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

## Google sign-in

1. In Google Cloud, create a Web OAuth client. Use the callback URI shown by
   Supabase under Authentication → Providers → Google, typically
   `https://<project-ref>.supabase.co/auth/v1/callback`. Add test users if the
   Google consent screen is in testing mode.
2. Enable Google in Supabase and save the Google client ID and secret there.
   Under Authentication → URL Configuration, allow
   `http://localhost:5173/auth/callback` and your exact production callback
   URL. Set Site URL to the app origin. Serve the SPA on direct requests to
   `/auth/callback`.
3. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (the `sb_publishable_` key) from the
   project settings. Restart Vite after changes. Set these variables at build
   time for production. Never include Google secrets or privileged Supabase
   keys in Vite variables.
4. Try Google from `/signin` or `/signup`. Both use the same PKCE flow.
   After returning to the home page, reload and select Sign out to end this
   browser session. Guest repository access is unchanged. This frontend
   session does not authorize backend requests or assign application roles.

## GitHub sign-in

Use the same Supabase project, public frontend variables and redirect allowlist
as Google. In GitHub → Settings → Developer settings → OAuth Apps, register
an OAuth app with the frontend homepage (locally `http://localhost:5173`).
For the authorization callback URL, copy the exact URL from Supabase →
Authentication → Providers → GitHub, typically
`https://<project-ref>.supabase.co/auth/v1/callback`. Enable GitHub there,
enter the GitHub client ID and secret, and save. Keep the secret out of Vite.
The app requests no additional repository permissions.

## Email one-time codes

Enable Email under Supabase Authentication → Providers. Enable new signups if
first-time visitors should be able to register. Both screens use the same
passwordless flow, which can create a user on first verification.
Under Authentication → Emails → Templates, include the code in both
**Magic Link** and **Confirm signup** so returning and first-time users
can enter it directly. For example:

```html
<p>Your RepoMind sign-in code is <strong>{{ .Token }}</strong>.</p>
<p>If you didn’t request this code, ignore this email.</p>
```

Configure custom SMTP in Supabase before sending to the public. The built-in
email service limits recipients and delivery rates. Keep SMTP credentials in
Supabase. Test both a new address and a returning user. After verification,
reload the home page and confirm Sign out is visible. Browser tests intercept
Supabase requests and do not deliver email or contact live OAuth providers.
