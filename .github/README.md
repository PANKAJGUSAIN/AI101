# RepoMind pipelines

## GitHub settings

- Enable GitHub Actions for this repository and require the `backend`,
  `frontend` and `gitleaks` status checks in branch protection for `main`.
  Keep the required checks up to date when workflows are renamed.
- Configure GitHub secret scanning and push protection when available for the
  repository. The Gitleaks workflow scans pull-request/push commits, and runs
  a full-history scan weekly and on manual dispatch. Findings are redacted;
  rotate exposed credentials rather than only removing them from code.
- Enable Dependabot security updates and alerts if they are not already enabled.
  The checked-in Dependabot configuration opens version-update PRs for both npm
  lockfiles and GitHub Actions.
- The app workflows run on every pull request so required checks cannot remain
  pending when a PR changes only unrelated files. Pushes to `main` are scoped to
  each app and its workflow.
- Protect production environments with required reviewers and restrict their
  deployment branches to `main` before enabling deployment jobs.

## Deployment status

The checked-in workflows currently run CI only. The documented hosting targets
are GitHub Pages for the frontend and Vercel for the backend. A production
deployment workflow still needs hosting setup and an explicit release policy.
Do not put Supabase or GitHub credentials in frontend build variables.
