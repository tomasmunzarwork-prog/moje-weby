// Statické soubory pro Pages. Pro sdílené části je zdrojem hlavní index.html.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { services } from './sluzby.mjs';
import { web } from './sablony.mjs';
import { spusteno, domena, nahled, zakazky } from './web.mjs';

const root = fileURLToPath(new URL('../zahrada-na-miru/', import.meta.url));
const origin = spusteno ? domena : nahled;
const home = readFileSync(join(root, 'index.html'), 'utf8');
const site = web({home, services, origin, spusteno, zakazky,
  fileExists: file => existsSync(join(root, 'assets', file))});
for (const page of [...site.pages, site.notFound]) {
  const missing = page === site.notFound;
  const dir = missing ? root : join(root, page.slug);
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, missing ? '404.html' : 'index.html'), site.html(page));
}
writeFileSync(join(root, 'sitemap.xml'), site.sitemap);
writeFileSync(join(root, 'robots.txt'), `User-agent: *
Allow: /
Sitemap: ${origin}/sitemap.xml
`);
writeFileSync(join(root, '_headers'), `${nahled}/*
  X-Robots-Tag: noindex, follow
/assets/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400
`);
