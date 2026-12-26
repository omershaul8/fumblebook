# Palimpsest

A D&D character tracking web app (Vite + React + TypeScript, no backend). Work in progress.

## Development

```sh
npm install
npm run dev     # local dev server
npm test        # unit tests
npm run build   # production build in dist/
npm run build:artifact   # one-file build in dist/fumblebook-artifact.html
```

## Rules content

The character creator ships the free D&D rules content from the System Reference Document 5.1 (2014 rules) and 5.2
(2024 rules) by Wizards of the Coast LLC, licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/).
`src/data/srd-*.json` is generated from the [5e-bits/5e-database](https://github.com/5e-bits/5e-database) project (MIT):

```sh
git clone --depth 1 https://github.com/5e-bits/5e-database.git /tmp/5e-database
node scripts/build-srd.mjs /tmp/5e-database/src
# Magic items: 2014 from the same project, 2024 from the SRD 5.2.1 Markdown.
git clone --depth 1 https://github.com/oldmanumby/dnd.srd.5.2.1.git /tmp/srd521
node scripts/build-magic-items.mjs /tmp/5e-database/src/2014/en/5e-SRD-Magic-Items.json /tmp/srd521/10_Magic_Items/Magic_Items_Each
```
