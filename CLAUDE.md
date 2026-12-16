# Fumblebook – working notes for Claude

Browser tool (Vite + React + TypeScript, no backend). See README.md for commands.
Configured the same way as the sibling project `omershaul8/battlegrounds`.

Project history, the user's working preferences, feature decisions and the backlog are kept in
@docs/conversation-summary.md (loaded automatically). Keep its "Current state" and "Backlog" sections up to date.

## Release process

The user reviews changes on the artifact first and decides when GitHub is updated.

1. After each change: `npm test` and `npm run build:artifact` must pass
   (writes `dist/fumblebook-artifact.html`).
2. **Publish only the Claude artifact preview**: publish that file with the Artifact tool. The first time, create the
   artifact and record its URL here and in `docs/conversation-summary.md`; after that always pass that URL as `url`
   so the link stays the same. Commit locally on the work branch, but **do not push**. Every commit message includes a
   line `Version 1.N`, where N = `git rev-list --count HEAD` + 1 (the version that commit shows on the site).
3. **Only when the user says to update the repo:** push the work branch and fast-forward `main`.
   Pushing `main` deploys GitHub Pages (check the "Deploy to GitHub Pages" workflow run).

Artifact preview URL: https://claude.ai/artifact/TRxu5QxsuQ3gU8ABTqnWPw (slug `d609e767-70d7-43cf-8a13-dcd25c225e8e`;
republish with `publish_files` passing that slug and the latest version).

## Notes

- The site version ("v1.N" next to the title) is the commit count, computed in `vite.config.ts`; every commit
  advances it. Keep `fetch-depth: 0` in the Pages workflow so the count is right there.
- The artifact viewer blocks downloads, `prompt()` and `confirm()`; use in-page UI.
- Hash routes should be plain names so they survive in artifact links.
- Pure logic goes in `src/lib/` with Vitest tests next to it.
