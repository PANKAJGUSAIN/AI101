# Frontend contribution practices

- Keep the app in React and TypeScript, using functional components and typed props.
- Put reusable UI components in `src/components/` and SVG icon components in `src/icons/`.
- Give each component its own folder containing its component `.tsx` file, a colocated `.scss` file when it has styles, and an `index.ts` barrel that re-exports the component with a named export. Import components through their folder barrel; do not add `index.js` files to this TypeScript project.
- Keep shared types in `src/types.ts`, static values in `src/constants.ts`, and shared pure helpers in `src/helper.ts`.
- Keep global styles in `src/index.scss` and app-specific layout styles in `src/App.scss`.
- Group imports in this order. Separate each non-empty group with exactly one blank line; do not add blank lines between imports within a group:
  1. Libraries (including React APIs)
  2. Higher-order components
  3. Components
  4. Hooks
  5. Utilities
  6. Constants
  7. Types
  8. Style files
- Omit empty import groups and keep imports within each group alphabetized where practical.
- In components, group context hooks, state hooks, refs, and memoization/callback hooks (`useMemo` and `useCallback`) separately, with one blank line between each group.
- Preserve the client-only scope; do not add a backend or LLM API unless requested.
- Run `npm run build` and `npm run lint` from the frontend directory after code changes.
