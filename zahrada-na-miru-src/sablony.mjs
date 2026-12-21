// Stejná šablona pro statický web, náhled a zveřejněný obsah.
export const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const photoURL = hash => '/fotografie/' + hash + '.jpg';

export function web({home, services, origin, spusteno, zakazky, fileExists = () => false}) {
function fragment(pattern) {
  const match = home.match(pattern);
  if (!match) throw new Error(`Chybějící část úvodní stránky: ${pattern}`);
  return match[0];
}
const header = fragment(/<a class="skip"[\s\S]+?<\/header>/);
const footer = fragment(/<footer[\s\S]+?<\/footer>/);
const contact = fragment(/<section class="contact"[\s\S]+?<\/section>/);
const arrow = fragment(/<svg [^>]+class="icon arrow"[\s\S]+?<\/svg>/);
const plus = fragment(/<svg [^>]+class="icon plus"[\s\S]+?<\/svg>/);
const phone = fragment(/<svg [^>]+class="icon phone"[\s\S]+?<\/svg>/);
const homeBody = fragment(/<main id="obsah">[\s\S]+?<\/main>/);
const text = value => esc(value).replace(/(^|[\s(])([aAiIkKoOsSuUvVzZ]) /g, '$1$2&nbsp;');
const serviceById = id => services.find(service => service.id === id);
const address = page => page.slug ? `/${page.slug}/` : '/';
const siteName = 'Vše kolem zahrady';
const phoneNumber = contact.match(/href="tel:([^"]+)"/)[1];
const shortPhone = phoneNumber.slice(-9).match(/.{3}/g).join(' ');
const email = contact.match(/href="mailto:([^"]+)"/)[1];
const homePage = {
  slug: '', name: siteName, title: 'Realizace a údržba zahrad | Jiří Kusý',
  description: 'Od roku 2018 zakládám a udržuji soukromé zahrady i firemní areály ve východních a středních Čechách. Zajišťuji také rizikové kácení a prořez stromů.'
};
const gallery = {
  slug: 'reference', name: 'Reference', title: 'Reference a ukázky zahradnických prací | Jiří Kusý',
  description: 'Zajímá vás podobná zahrada nebo konkrétní úprava? Napište mi, jakou ukázku hledáte. Poradím také, co vyfotit pro první obhlídku na dálku.'
};
const inquiry = {
  slug: 'kontakt', name: 'Kontakt', title: 'Kontakt a nezávazná poptávka | Zahradník Jiří Kusý',
  description: `Zavolejte na ${shortPhone} nebo mi napište na ${email}. Pracuji ve východních a středních Čechách. Nezávaznou kalkulaci připravím zdarma.`
};
const notFound = {
  slug: '404', name: 'Stránka nenalezena', title: 'Stránka nenalezena | Vše kolem zahrady',
  description: 'Hledaná stránka tu není. Přejděte na přehled zahradnických služeb nebo kontaktujte Jiřího Kusého.'
};
const pages = [homePage, ...services, gallery, inquiry];
const regions = ['Východní Čechy', 'Střední Čechy'].map(name => ({ '@type': 'Place', name }));
const business = {
  '@type': 'HomeAndConstructionBusiness', '@id': origin + '/#zahradnik',
  name: 'Jiří Kusý – Vše kolem zahrady', url: origin + '/', telephone: phoneNumber,
  email, areaServed: regions, image: origin + '/assets/uvod.webp'
};
const website = {
  '@type': 'WebSite', '@id': origin + '/#web', name: siteName,
  url: origin + '/', inLanguage: 'cs', publisher: { '@id': business['@id'] }
};

function schema(page, url, image) {
  const graph = [business, website];
  const entry = {
    '@type': page === inquiry ? 'ContactPage' : page === gallery ? 'CollectionPage' : 'WebPage',
    '@id': url + '#stranka', url, name: page.title, description: page.description, inLanguage: 'cs',
    isPartOf: { '@id': website['@id'] }, about: { '@id': business['@id'] }, image
  };
  if (page.id) {
    entry.mainEntity = { '@id': url + '#sluzba' };
    graph.push({
      '@type': 'Service', ...entry.mainEntity, url, name: page.name, serviceType: page.name,
      description: page.description, areaServed: regions, provider: { '@id': business['@id'] }, image
    });
  }
  if (page !== homePage) {
    const crumbs = [{name: 'Domů', link: '/'}];
    if (page.id) crumbs.push({ name: 'Služby', link: '/#sluzby' });
    crumbs.push(page);
    entry.breadcrumb = { '@id': url + '#cesta' };
    graph.push({
      '@type': 'BreadcrumbList', ...entry.breadcrumb,
      itemListElement: crumbs.map((item, index) => ({
        '@type': 'ListItem', position: index + 1, name: item.name, item: origin + (item.link || address(item))
      }))
    });
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': [...graph, entry] }).replaceAll('<', '\\u003c');
}

function head(page) {
  const missing = page === notFound;
  const url = origin + address(page);
  const image = page.cover ? origin + photoURL(page.cover) : origin + '/assets/' + (page.hero ? page.hero[0] + '-640.webp' : 'uvod.webp');
  const alt = page.cover ? page.name : page.hero?.[1] || 'Zahradní cesta a kvetoucí záhony u rodinného domu';
  return `<!doctype html>
<html lang="cs">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(page.title)}</title>
  <meta name="description" content="${esc(page.description)}">
  <meta name="theme-color" content="#fcfbf5">
  ${missing || !spusteno ? '<meta name="robots" content="noindex, follow">' : ''}
  ${missing ? '' : `<link rel="canonical" href="${url}">
  <meta property="og:url" content="${url}">
  <meta property="og:locale" content="cs_CZ">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${siteName}">
  <meta property="og:title" content="${esc(page.title)}">
  <meta property="og:description" content="${esc(page.description)}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:alt" content="${esc(alt)}">
  <script type="application/ld+json">${schema(page, url, image)}</script>`}
  <link rel="icon" href="/assets/list.svg" type="image/svg+xml">
  <script id="pripojeni">(()=>{const c=navigator.connection;if(c?.saveData||['slow-2g','2g','3g'].includes(c?.effectiveType)||matchMedia('(prefers-reduced-data: reduce)').matches)document.documentElement.classList.add('lite')})()</script>
  <link rel="stylesheet" href="/style.css">
  <script src="/menu.js" defer></script>
  ${page === inquiry || page === homePage ? '<script src="/kontakt.js" defer></script>' : ''}
  ${page === gallery ? '<script src="/galerie.js" defer></script>' : ''}
</head>`;
}

function crumbs(page) {
  return `<nav aria-label="Drobečková navigace" class="crumbs" id="cesta">
        <a href="/">Domů</a>
        ${page.id ? '<a href="/#sluzby">Služby</a>' : ''}
        <span aria-current="page">${esc(page.name)}</span>
      </nav>`;
}
function action(href, label) {
  return `<a href="${href}" class="btn bright">${esc(label)} ${arrow}</a>`;
}
const call = `<a class="more" href="tel:${phoneNumber}">${phone} ${shortPhone}</a>`;
function invitation(title, copy, href, button) {
  return `<section class="invitation"><div class="wrap split">
      <div><p class="label">Nezávazná kalkulace zdarma</p><h2>${text(title)}</h2></div>
      <div><p>${text(copy)}</p><div class="actions">${action(href, button)}${call}</div></div>
    </div></section>`;
}
function servicePage(item) {
  const [hero, heroAlt] = item.hero;
  const [photo, photoAlt] = item.photo;
  const href = '/kontakt/?sluzba=' + item.id;
  return `<main id="obsah">
    <section class="hero subhero" aria-labelledby="uvod">
      ${item.cover ? `<picture><img class="scene" src="${photoURL(item.cover)}" width="1280" height="800" fetchpriority="high" alt="${esc(item.name)}"></picture>` : `<picture>
        <source media="(max-width: 480px)" type="image/avif" srcset="/assets/${hero}-640.avif">
        <source media="(max-width: 800px)" type="image/avif" srcset="/assets/${hero}-800.avif">
        <source type="image/avif" srcset="/assets/${hero}-640.avif 640w, /assets/${hero}-800.avif 800w, /assets/${hero}-1280.avif 1280w" sizes="62vw">
        <img class="scene" src="/assets/${hero}-640.webp" width="640" height="512" fetchpriority="high" alt="${esc(heroAlt)}">
      </picture>`}
      <div class="wrap">
        ${crumbs(item)}
        <h1 id="uvod">${item.heading}</h1>
        <p class="intro">${text(item.intro)}</p>
        <div class="actions">${action(href, item.cta)}<a class="more" href="#cena">Co ovlivňuje cenu</a></div>
      </div>
    </section>
    <section class="wrap split scope">
      <div>
        <p class="label">Co služba zahrnuje</p>
        <h2>${text(item.scope)}</h2>
        ${item.illustration ? `<img class="service-photo" src="${photoURL(item.illustration)}" width="880" height="594" loading="lazy" alt="${esc(item.scope)}">` : `<picture class="secondary">
          <source type="image/avif" media="(max-width: 480px)" srcset="/assets/${photo}-480.avif">
          <source type="image/avif" srcset="/assets/${photo}-480.avif 480w, /assets/${photo}-880.avif 880w" sizes="(max-width: 900px) 90vw, 38vw">
          <source media="(max-width: 480px)" srcset="/assets/${photo}-480.webp">
          <img class="service-photo" src="/assets/${photo}-880.webp" width="880" height="594" loading="lazy" decoding="async" fetchpriority="low" alt="${esc(photoAlt)}">
        </picture>`}
      </div>
      <div class="work-list">
        ${item.tasks.map(([title, copy]) => `<div><h3>${text(title)}</h3><p>${text(copy)}</p></div>`).join('\n        ')}
      </div>
    </section>
    ${item.steps.length ? `<section class="steps"><div class="wrap">
      <p class="label">Jak pracuji</p>
      <h2>${text(item.process)}</h2>
      <ol>${item.steps.map(([title, copy]) => `<li><h3>${text(title)}</h3><p>${text(copy)}</p></li>`).join('')}</ol>
    </div></section>` : ''}
    <section class="wrap split faq quote-info" id="cena">
      <div>
        <p class="label">Cena</p><h2>${text(item.price)}</h2>
        <p class="overview">${text(item.factors)}</p>
        <a href="${href}" class="link">Chci nezávaznou kalkulaci ${arrow}</a>
      </div>
      ${item.faq.length ? `<div><h2 class="label">Časté dotazy</h2><div class="list">
        ${item.faq.map(([q, a]) => `<details><summary>${text(q)}${plus}</summary><p>${text(a)}</p></details>`).join('\n        ')}
      </div></div>` : ''}
    </section>
    ${item.related.length ? `<nav class="wrap related" aria-label="Související služby">
      <strong>Související služby</strong>
      ${item.related.map(id => serviceById(id)).map(s => `<a class="link" href="${address(s)}">${esc(s.name)} ${arrow}</a>`).join('\n      ')}
    </nav>` : ''}
    ${invitation(item.closing, item.brief, href, item.cta)}
  </main>`;
}

function photoLink(src, alt, label, preview, lazy, priority = false, avif = '') {
  const caption = label === 'Zvětšit' ? alt : label + ' – ' + alt;
  const image = `<img width="880" height="594" src="${esc(preview || src)}" alt="${esc(caption)}"${lazy ? ' loading="lazy"' : priority ? ' fetchpriority="high"' : ''}>`;
  return `<a href="${esc(src)}" class="enlarge" aria-label="Zvětšit fotografii – ${esc(caption)}">
    ${avif ? `<picture><source type="image/avif" srcset="${esc(avif)}-480.avif">${image}</picture>` : image}
    <span>${esc(label)} <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M6 10h8m-4-4v8"/></svg></span>
  </a>`;
}
function jobImage(image, label, lazy) {
  if (image.hash) return photoLink(photoURL(image.hash), image.alt, label, null, lazy);
  for (const file of [image.soubor, image.nahled || image.soubor]) {
    if (!/^[\w/-]+\.(webp|avif|jpe?g)$/i.test(file) || !fileExists(file)) {
      throw new Error('Zkontrolujte soubor zakázky: ' + file);
    }
  }
  if (!image.alt?.trim()) throw new Error('U fotografie chybí alt.');
  return photoLink('/assets/' + image.soubor, image.alt, label, image.nahled && '/assets/' + image.nahled, lazy);
}
function job(item, index) {
  const service = serviceById(item.sluzba);
  if (!service || !item.popis?.trim() || !item.obec?.trim() || !item.po) throw new Error('Neúplná zakázka ' + (index + 1));
  return `<article class="job"${item.id ? ' id="prace-'+esc(item.id)+'"' : ''}>
    <p class="label"><a href="${address(service)}">${esc(service.name)}</a></p>
    <h2>${text(item.obec)}</h2>
    <p class="overview">${text(item.popis)}</p>
    <div class="comparison">
      ${item.pred ? jobImage(item.pred, 'Před', index > 0) : ''}
      ${jobImage(item.po, 'Po realizaci', index > 0)}
    </div>
  </article>`;
}

function referencePage() {
  const guide = [
    ['zahony', 'Zahradní cesta a záhony kolem posezení', 'Celá zahrada', 'Vyfoťte pozemek od domu. Uvidím, kde končí trávník, jak na něj navazují záhony a kudy se dá projít.'],
    ['travnik', 'Travnatá plocha mezi dvěma živými ploty', 'Trávník a živý plot', 'Zachyťte i okraje plochy. U živého plotu pomůže pohled podél celé řady a odhad výšky a délky.'],
    ['koruna', 'Strom s větvemi nad střechou domu', 'Strom a jeho okolí', 'Pokud to z běžně přístupného místa jde, vyfoťte strom od země po vrchol i s okolními stavbami.']
  ];
  return `<main id="obsah">
    <div class="wrap ref-intro">
      ${crumbs(gallery)}
      <div class="split">
        <div><p class="label">Jiří Kusý</p><h1>Reference</h1></div>
        <div><h2>${zakazky.length ? 'Zahrady, o které jsem se postaral' : 'Hledáte ukázku podobné práce?'}</h2>
          <p>${zakazky.length ? 'U každé zakázky najdete místo, rozsah prací i fotografie. Snímky si můžete rozkliknout a prohlédnout zblízka.' : 'Napište mi, jakou úpravu zahrady plánujete. Podívám se, jestli vám můžu se souhlasem majitele poslat fotky podobné zakázky.'}</p>
          <a class="link" href="mailto:${email}?subject=Uk%C3%A1zka%20zahradnick%C3%BDch%20prac%C3%AD">Napsat si o ukázku ${arrow}</a>
        </div>
      </div>
    </div>
    ${zakazky.length ? `<div class="wrap jobs">${zakazky.map(job).join('\n')}</div>` : ''}
    <section class="guide" id="fotky"><div class="wrap">
      <p class="label">K poptávce</p>
      <h2>Jak zahradu vyfotit pro poptávku</h2>
      <p class="overview">Na těchto ilustračních snímcích vám ukážu, co na své zahradě vyfotit. Fotky pak můžete přiložit přímo k poptávce.</p>
      <div class="examples">
        ${guide.map(([src,alt,label,copy], i) => `<div>
          ${photoLink('/assets/' + src + '-880.webp', alt, 'Zvětšit', '/assets/' + src + '-480.webp', !!zakazky.length || i > 0, i === 0, '/assets/' + src)}
          <h3>${text(label)}</h3><p>${text(copy)}</p>
        </div>`).join('\n        ')}
      </div>
    </div></section>
    ${invitation('Co byste chtěli změnit?', 'Napište, kde zahrada leží a co potřebujete zařídit. Pokud fotky nemáte, stačí zavolat a domluvíme se na obhlídce.', '/kontakt/', 'Nezávazná poptávka')}
    <dialog aria-labelledby="titulek">
      <div class="photo-bar"><p id="titulek" aria-live="polite"></p><button type="button" class="btn" autofocus>Zavřít <span aria-hidden="true">×</span></button></div>
      <div class="viewer"></div>
    </dialog>
  </main>`;
}

function contactPage() {
  const formSection = contact
    .replace('<div class="wrap split">', `<div class="wrap">${crumbs(inquiry)}</div><div class="wrap split">`)
    .replace('<p class="label">Kontakt</p>', '<p class="label">Působím ve východních a středních Čechách</p>')
    .replace(/<h2 id="kontakt">.*?<\/h2>/, '<h1 id="kontakt">Kontakt a <em>poptávka</em></h1>');
  return `<main id="obsah">
    ${formSection}
    <section class="wrap split contact-help">
      <div><p class="label">Před obhlídkou</p><h2>Co připsat ke zprávě?</h2></div>
      <div>
        <p>U trávníku mi pomůže odhad plochy. U živého plotu délka a výška, u stromu popis toho, co pod ním stojí. Pokud potřebujete víc služeb, sepište je do jedné zprávy.</p>
        <a class="link" href="/reference/#fotky">Jak zahradu vyfotit ${arrow}</a>
      </div>
    </section>
  </main>`;
}

const missingBody = `<main id="obsah" class="wrap missing">
    <p class="label">Chyba 404</p><h1>Tuhle stránku jsem nenašel</h1>
    <p class="intro">Odkaz už možná neplatí. Podívejte se na moje služby nebo mi napište, co na zahradě potřebujete.</p>
    <div class="actions"><a class="btn" href="/#sluzby">Prohlédnout služby ${arrow}</a><a class="link" href="/kontakt/">Kontakt ${arrow}</a></div>
  </main>`;
function html(page) {
  const missing = page === notFound;
  const body = page === homePage ? homeBody : page === inquiry ? contactPage()
    : page === gallery ? referencePage() : missing ? missingBody : servicePage(page);
  const bar = page === homePage || missing ? header : header.replace(`href="${address(page)}"`, `href="${address(page)}" aria-current="page"`);
  const html = `${head(page)}
<body id="nahoru">
  ${bar}
  ${body}
  ${footer}
</body>
</html>
`;
  return html.replace(/^ +\n/gm, '');
}
return {pages, notFound, html, sitemap: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(page => `  <url><loc>${origin + address(page)}</loc></url>`).join('\n')}
</urlset>
`};
}
