// Spuštění po vygenerování webu: node zahrada-na-miru-src/overit.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { services } from './sluzby.mjs';
import { spusteno, domena, nahled } from './web.mjs';

const root = new URL('../zahrada-na-miru/', import.meta.url);
const origin = spusteno ? domena : nahled;
const read = path => readFileSync(new URL(path, root), 'utf8');
const paths = ['/', ...services.map(s => '/' + s.slug + '/'), '/reference/', '/kontakt/'];
const sitemap = read('sitemap.xml');
assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]), paths.map(p => origin + p));
assert.ok(read('robots.txt').includes('Sitemap: ' + origin + '/sitemap.xml'));

const html = new Map(paths.map(path => [path, read(path.slice(1) + 'index.html')]));
const titles = new Set(), descriptions = new Set();
for (const [path, page] of html) {
  const title = page.match(/<title>(.+?)<\/title>/)?.[1];
  const description = page.match(/name="description" content="(.+?)"/)?.[1];
  assert.ok(title && description && !titles.has(title) && !descriptions.has(description), path);
  titles.add(title);
  descriptions.add(description);
  assert.equal(page.match(/<h1\b/g)?.length, 1, path);
  assert.equal(page.includes('name="robots" content="noindex'), !spusteno, path);
  assert.ok(page.includes(`rel="canonical" href="${origin + path}"`), path);
  assert.ok(page.includes(`property="og:url" content="${origin + path}"`), path);
  const schema = JSON.parse(page.match(/type="application\/ld\+json">(.+?)<\/script>/)[1]);
  assert.ok(schema['@graph'].some(item => item.url === origin + path), path);
  assert.ok(!page.includes(spusteno ? nahled : domena), path);
}
html.set('/404.html', read('404.html'));
for (const [path, page] of html) {
  for (const [, href] of page.matchAll(/(?:href|src)="(.*?)"/g)) {
    const target = new URL(href, origin + path);
    if (target.origin !== origin) continue;
    const dest = html.get(target.pathname);
    if (dest && target.hash) assert.ok(dest.includes(`id="${target.hash.slice(1)}"`), path + ' → ' + href);
    if (!dest) assert.ok(existsSync(new URL(target.pathname.slice(1), root)), path + ' → ' + href);
    const id = target.searchParams.get('sluzba');
    if (id) assert.ok(dest?.includes(`option value="${id}"`), href);
  }
  for (const [, file] of page.matchAll(/\/assets\/([\w./-]+\.(?:avif|webp|woff|svg|jpe?g))\b/g)) {
    assert.ok(existsSync(new URL('assets/' + file, root)), file);
  }
}
console.log(`Ověřeno ${paths.length} stránek, 404, navigace a metadata pro ${origin}.`);
