// Bundle the production build into one self-contained HTML page for the Claude artifact preview.
// Run after `npm run build`; writes dist/fumblebook-artifact.html.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const assets = join('dist', 'assets');
const files = readdirSync(assets);
const pick = (ext, optional = false) => {
  const f = files.filter((n) => n.endsWith(ext));
  if (optional && f.length === 0) return '';
  if (f.length !== 1) throw new Error(`Expected one ${ext} file in dist/assets, found ${f.length}. Run npm run build first.`);
  return readFileSync(join(assets, f[0]), 'utf8');
};
const css = pick('.css', true);
let js = pick('.js');
// Other built files (e.g. the players loading picture) are embedded as data URLs, since the artifact is one page.
const MIME = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' };
for (const f of files) {
  const ext = f.split('.').pop();
  if (!MIME[ext]) continue;
  const data = `data:${MIME[ext]};base64,${readFileSync(join(assets, f)).toString('base64')}`;
  const ref = new RegExp(`(["'\`])[^"'\`]*?${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'g');
  const before = js;
  js = js.replace(ref, (_m, q) => `${q}${data}${q}`);
  if (js === before) throw new Error(`Could not find ${f} in the bundle to embed it.`);
}
if (js.includes('</script')) throw new Error('Bundle contains "</script", cannot inline it safely.');

const search =
  'Palimpsest is a D&amp;D 5e character sheet tracker for players, supporting both the 2014 and 2024 rules. ' +
  'Keep a list of characters and track hit points, conditions, exhaustion, ability scores, skills, attacks, ' +
  'spell slots, inventory and limited-use features on a dark, rounded sheet with a hero header, an HP number pad and a bottom tab bar. A step-by-step creator ' +
  'builds a level 1 character from the free rules: class, species, background, ability scores, skills, gear and spells.';
const html = `<!DOCTYPE html>\n<html lang="en">\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">\n<title>Palimpsest</title>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;1,400&text=0123456789&display=block">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IM+Fell+English:ital@0;1&family=IM+Fell+English+SC&family=IM+Fell+DW+Pica:ital@0;1&family=UnifrakturMaguntia&family=Grenze+Gotisch:wght@600&family=Fredoka:wght@500;600;700&family=Inter:wght@400;500;600;700&display=block">\n<meta name="claude:search" content="${search}">\n<style>${css}</style>\n<div id="root"></div>\n<script type="module">${js}</script>\n`;
writeFileSync(join('dist', 'fumblebook-artifact.html'), html);
console.log(`dist/fumblebook-artifact.html (${Math.round(html.length / 1024)} KB)`);
