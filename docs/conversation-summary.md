# Fumblebook – project summary (working memory)

Kept so a new session can continue without the full history. Update **Current state** and **Backlog** when work lands.

## How the user wants to work

- Everything lives in the GitHub repo `omershaul8/fumblebook` (private); nothing is kept on the user's machine.
- **Release flow** (also in `CLAUDE.md`): after each change run `npm test` and `npm run build:artifact`, publish
  `dist/fumblebook-artifact.html` as a Claude artifact (same URL each time once created), commit locally, and **do not
  push**. Push and fast-forward `main` **only when the user says "push"**.
- Every commit message includes a line `Version 1.N` (N = commit count after that commit).
- A Stop hook may nag about unpushed commits; the user's instruction wins, so reply that commits are held.
- For bigger features the user likes **plan mode first**, with choices offered as options (AskUserQuestion).
  Small fixes: just do them.
- Write user-facing replies plainly: what changed, how to use it, what was tested, what wasn't.

## Product

A **D&D character tracking web app** (browser only). Features not planned yet. Scaffold only (same toolchain as battlegrounds: Vite 5, React 18, TypeScript, Vitest, one-file
artifact build, Pages workflow, version = commit count).

## Current state

- Scaffold created from battlegrounds' configuration; placeholder page only.
- Layout agreed (planning only, no code yet): screens Characters list / Character sheet / Settings; data in localStorage with
  export/import. Sheet = tabs (Abilities, Combat, Spells, Inventory, Features, Notes) under a pinned header (name, class/level,
  HP damage/heal, temp HP, AC, initiative, speed, proficiency, conditions, exhaustion, inspiration). Player-only. Supports both
  5e 2014 and 2024 rules, chosen per character. Ability scores are typed in as final values; everything else derived. Artifact URL: not created yet. Next: make the repo public, turn on Pages (Settings › Pages › Source: GitHub Actions), then plan the first feature.

## Backlog / ideas raised

- Dice roller (tap to roll attacks/saves/skills, advantage/disadvantage, roll log).
- Custom content (Omer: "later"): own classes/subclasses, species, backgrounds, feats, spells, items beyond the SRD.
- Step-by-step Level up (subclass, ASI/feats, new spells, HP).
- Creator gaps: warlock invocations are free text; 2014 Fiend expanded spells and 2024 lineage spellcasting ability not
  asked; equipment packs only from SRD; feats with choices beyond Skilled/Magic Initiate not handled.
