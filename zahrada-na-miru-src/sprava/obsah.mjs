import { services as originals } from '../sluzby.mjs';
import { web, esc } from '../sablony.mjs';
import { domena, nahled, spusteno } from '../web.mjs';

export const origin = spusteno ? domena : nahled;
export const photoId = /^[a-f0-9]{64}$/;
export class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function check(value, msg = 'Zkontrolujte vyplněné údaje.', status) {
  if (!value) throw new Problem(msg, status);
}
const plain = html => html.replaceAll('<br><br>', '\n\n').replace(/<[^>]*>/g, '').replaceAll('&nbsp;', ' ').replaceAll('&amp;', '&').trim();
const readText = s => plain(s[1]);
const cardPattern = /<details id="([\w-]+)" name="sluzby"[^>]*>[\s\S]*?<\/details>/g;
const seasonPattern = /<details id="([\w-]+)" name="sezony"[^>]*>[\s\S]*?<\/details>/g;
const faqPattern = /<details><summary>(.*?)<svg [^>]+class="icon plus".*?<\/summary><p>(.*?)<\/p><\/details>/g;
const processPattern = /<li><h3>(.*?)<\/h3><p>(.*?)<\/p><\/li>/g;
const tags = {
  lead: /<p class="intro">(.*?)<\/p>/,
  servicesTitle: /<h2 id="nabidka">(.*?)<\/h2>/,
  servicesNote: /<h2 id="nabidka">.*?<\/h2>\s*<p class="overview">(.*?)<\/p>/,
  seasonsTitle: /<h2 id="rok">(.*?)<\/h2>/,
  seasonsNote: /<h2 id="rok">.*?<\/h2>\s*<p class="overview">(.*?)<\/p>/,
  stepsTitle: /<h2 id="spoluprace">(.*?)<\/h2>/,
  faqTitle: /<h2 id="otazky">(.*?)<\/h2>/,
  contactNote: /<h2 id="kontakt">.*?<\/h2>\s*<p>(.*?)<\/p>/
};
const points = block => [...block.matchAll(/<li>(.*?)<\/li>/g)].map(readText);
const pairs = (home, pattern) => [...home.matchAll(pattern)].map(([, a, b]) => [plain(a), plain(b)]);
const serviceFields = ['id','slug','name','intro','cta','scope','tasks','process','steps','price','factors','brief','faq','closing'];
const getOriginal = id => originals.find(s => s.id === id);
const mapped = (obj, map) => Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,map(v,k)]));

export function initial(home) {
  const title = home.match(/<h1 id="uvod">(.*?)<br><em>(.*?)<\/em>/);
  const cards = [...home.matchAll(cardPattern)].map(([block,id]) => {
    const source = getOriginal(id);
    return {
      ...Object.fromEntries(serviceFields.map(key => [key,source[key]])),
      summary: readText(block.match(/<p>(.*?)<\/p>/)), points: points(block),
      theme: id, cover: '', illustration: ''
    };
  });
  const seasons = [...home.matchAll(seasonPattern)].map(([block,id]) => {
    const paragraphs = [...block.matchAll(/<p>(.*?)<\/p>/g)].map(readText);
    return {id, title: readText(block.match(/<h3>(.*?)<\/h3>/)), intro: paragraphs[0], work:paragraphs[1], points:points(block)};
  });
  const data = {
    phone: home.match(/href="tel:\+420(\d{9})"/)[1], email:home.match(/href="mailto:([^"]+)"/)[1],
    text: {title:plain(title[1]), highlight:plain(title[2]), ...mapped(tags,re=>readText(home.match(re)))},
    steps:pairs(home,processPattern), faq:pairs(home,faqPattern), seasons,
    services:cards, jobs:[]
  };
  return validate(data, data);
}

// Starší uložené verze mohou mít ještě původní výchozí odstavce.
export function readContent(json,base){
  const data=JSON.parse(json);
  const previous={
    lead:'Jsem Jiří Kusý. Založím vám zahradu a postarám se o ni po celý rok. Zajistím i rizikové kácení.',
    servicesNote:'Postarám se o vaši zahradu od založení nového trávníku přes pravidelnou sezónní údržbu až po rizikové kácení a úpravy kolem domu.',
    contactNote:'Zavolejte nebo napište, kde zahrada je a co potřebuje. Domluvíme si obhlídku a kalkulaci vám připravím zdarma.'
  };
  for(const [key,value] of Object.entries(previous)){
    if(data.text[key]===value)data.text[key]=base.text[key];
  }
  return data;
}

// Z klienta přebíráme jen vyjmenovaná pole, nikdy HTML, odkazy ani názvy souborů.
function str(s, max = 800, optional = false) {
  check(typeof s === 'string' && (optional || s.trim()) && s.length <= max &&
    !/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/u.test(s),
    'Zkontrolujte délku textů a prázdná pole. Nepoužívejte znaky < a >.');
  return s.trim().replace(/\s+/gu,' ');
}
function list(a, min, max, fn) {
  check(Array.isArray(a) && a.length >= min && a.length <= max, 'Některá část má příliš málo nebo příliš mnoho položek.');
  return a.map(fn);
}
function pair(p) {
  check(Array.isArray(p) && p.length === 2);
  return [str(p[0],160),str(p[1],1200)];
}
const bulletList = a => list(a,1,16,t=>str(t,200));
function photo(value, required = false) {
  check((!required && value === '') || (typeof value === 'string' && photoId.test(value)), 'Doplňte prosím fotografii.');
  return value;
}
function service(s) {
  check(s && getOriginal(s.theme) && typeof s.id === 'string' && typeof s.slug === 'string');
  const builtin = getOriginal(s.id);
  check(builtin ? s.slug === builtin.slug :
    /^s-[0-9a-f]{12}$/.test(s.id) && /^sluzba-[a-z0-9-]{1,60}[a-z0-9]$/.test(s.slug), 'Neplatná adresa služby.');
  return {
    id:s.id, slug:s.slug, name:str(s.name,62), theme:s.theme, cover:photo(s.cover), illustration:photo(s.illustration),
    summary:str(s.summary,650), points:bulletList(s.points), intro:str(s.intro,850), cta:str(s.cta,65),
    scope:str(s.scope,130), tasks:list(s.tasks,1,12,pair), process:str(s.process,140),
    steps:list(s.steps,0,3,pair), price:str(s.price,140), factors:str(s.factors,1100),
    closing:str(s.closing,140), brief:str(s.brief), faq:list(s.faq,0,12,pair)
  };
}
export function validate(data, base) {
  check(data && data.text && typeof data.phone === 'string' && /^\d{9}$/.test(data.phone), 'Zadejte devět číslic telefonu.');
  const email = str(data.email,160);
  check(/^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/.test(email), 'Zkontrolujte e-mail.');
  const services = list(data.services,1,20,service);
  for (const prop of ['id','slug','name']) {
    check(new Set(services.map(s=>s[prop].toLowerCase())).size === services.length, 'Služba se stejným názvem nebo adresou už existuje.');
  }
  const jobs = list(data.jobs,0,150,job=>{
    check(job && typeof job.id === 'string' && /^[a-f0-9]{24}$/.test(job.id));
    check(services.some(s=>s.id===job.service),'U některé realizace chybí služba. Nejdřív ji přesuňte pod jinou službu.');
    return {id:job.id,service:job.service,place:str(job.place,90),description:str(job.description,800),
      before:photo(job.before),after:photo(job.after,true),alt:str(job.alt,160,true)};
  });
  check(new Set(jobs.map(j=>j.id)).size === jobs.length);
  const text=mapped(base.text,(_,key)=>str(data.text[key],['title','highlight'].includes(key)?60:key.endsWith('Title')?135:650));
  text.servicesNote=data.text.servicesNote.trim().split(/\r?\n\s*\n/).map(s=>str(s,650)).join('\n\n');
  const seasons=list(data.seasons,4,4,(s,i)=>{
    check(s && s.id === base.seasons[i].id);
    return {id:s.id,title:str(s.title,135),intro:str(s.intro),work:str(s.work),points:bulletList(s.points)};
  });
  return {phone:data.phone,email,text,steps:list(data.steps,3,3,pair),faq:list(data.faq,1,12,pair),seasons,services,jobs};
}
export function photos(data) {
  return [...new Set([...data.jobs.flatMap(j=>[j.before,j.after]), ...data.services.flatMap(s=>[s.cover,s.illustration])].filter(Boolean))];
}

const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const prose = s => esc(s).replace(/(^|[\s(])([aAiIkKoOsSuUvVzZ]) /g,'$1$2&nbsp;');
const items = arr => arr.map(t=>'<li>'+prose(t)+'</li>').join('');
function convert(s, all, base) {
  const pattern = getOriginal(s.theme);
  const old = getOriginal(s.id);
  const unchanged = old?.name === s.name;
  const heading = s.name.split(' ');
  const first = heading.shift();
  const related = [...new Set([...(old?.related||[]), ...all.map(v=>v.id)])]
    .filter(id=>id!==s.id && all.some(v=>v.id===id)).slice(0,2);
  return {...s, related, hero:pattern.hero, photo:pattern.photo,
    heading: unchanged ? old.heading : (heading.length ? esc(first)+' <em>'+esc(heading.join(' '))+'</em>' : '<em>'+esc(first)+'</em>'),
    title:unchanged ? old.title : s.name+' | Jiří Kusý',
    description:unchanged && base.services.find(v=>v.id===s.id)?.summary===s.summary ? old.description : s.summary.slice(0,165)
  };
}
function homePage(home,data,base) {
  const oldPhone = base.phone.match(/.{3}/g).join(' ');
  const short = data.phone.match(/.{3}/g).join(' ');
  let html = home.replaceAll('+420'+base.phone,'+420'+data.phone).replaceAll(oldPhone,short).replaceAll(base.email,()=>data.email);
  const t = data.text;
  html = html.replace(/<h1 id="uvod">.*?<\/h1>/,()=>'<h1 id="uvod">'+esc(t.title)+' <br><em>'+esc(t.highlight)+'</em></h1>');
  for(const [key,re] of Object.entries(tags)){
    if(t[key]!==base.text[key])html=html.replace(re,(whole,old)=>whole.replace(old,()=>prose(t[key]).replaceAll('\n\n','<br><br>')));
  }
  let index=0;
  html=html.replace(processPattern,(block)=>{
    const step=data.steps[index], old=base.steps[index++];
    return same(step,old)?block:'<li><h3>'+esc(step[0])+'</h3><p>'+prose(step[1])+'</p></li>';
  });
  const plus=home.match(/<svg [^>]+class="icon plus"[\s\S]+?<\/svg>/)[0];
  const arrow=home.match(/<svg [^>]+class="icon arrow"[\s\S]+?<\/svg>/)[0];
  if(!same(data.faq,base.faq)) {
    const source=[...home.matchAll(faqPattern)];
    const faqs=data.faq.map(([q,a])=>{
      const original=base.faq.findIndex(v=>v[0]===q&&v[1]===a);
      return original>=0?source[original][0]:'<details><summary>'+prose(q)+plus+'</summary><p>'+prose(a)+'</p></details>';
    }).join('');
    let used=false;
    html=html.replace(faqPattern,()=>{if(used)return '';used=true;return faqs});
  }
  html=html.replace(seasonPattern,(block,id)=>{
    const season=data.seasons.find(v=>v.id===id);
    if(same(season,base.seasons.find(v=>v.id===id)))return block;
    let n=0;
    return block.replace(/<h3>.*?<\/h3>/,()=>'<h3>'+prose(season.title)+'</h3>')
      .replace(/<p>.*?<\/p>/g,()=>'<p>'+prose(n++?season.work:season.intro)+'</p>')
      .replace(/<ul>[\s\S]*?<\/ul>/,()=>'<ul>'+items(season.points)+'</ul>');
  });
  html=html.replace('Fotky můžete přiložit přímo v e-mailu.','Fotky můžete přiložit přímo k poptávce.');
  const list=data.services;
  if(!same(list,base.services)){
    const icons=new Map([...home.matchAll(cardPattern)].map(([block,id])=>[id,block.match(/<summary>(<svg.*?<\/svg>)/)[1]]));
    const cards=list.map((s,i)=>'<details id="'+s.id+'" name="sluzby"'+(i?'':' open')+'>'
      +'<summary>'+icons.get(s.theme)+esc(s.name)+plus+'</summary><div class="detail"><p>'+prose(s.summary)+'</p><ul>'+items(s.points)+'</ul>'
      +'<div class="service-links"><a class="link info" href="/'+s.slug+'/" aria-label="Více informací – '+esc(s.name)+'">Více informací</a>'
      +'<a class="link" href="#poptavka" data-service="'+s.id+'">'+esc(s.cta)+' '+arrow+'</a></div></div></details>').join('\n');
    let used=false;
    html=html.replace(cardPattern,()=>{if(used)return '';used=true;return cards});
    html=html.replace(/(<a href="\/#sluzby">Přehled služeb<\/a>)[\s\S]*?(?=<a href="\/#sezony">)/,(_,start)=>
      start+list.map(s=>'<a href="/'+s.slug+'/">'+esc(s.name)+'</a>').join(''));
    const hints=new Map([...home.matchAll(/<option value="(\w+)" (data-hint="[^"]*")/g)].map(([,id,hint])=>[id,hint]));
    html=html.replace(/(<option value="">Vyberte službu<\/option>)[\s\S]*?(?=<option value="vice">)/,(_,start)=>
      start+list.map(s=>'<option value="'+s.id+'" '+(getOriginal(s.id)?.name===s.name?hints.get(s.id)||'':'')+'>'+esc(s.name)+'</option>').join(''));
  }
  return html;
}

export function renderSite(template, base, data) {
  const services = data.services.map(s=>convert(s,data.services,base));
  const zakazky = data.jobs.map(job=>{
    const alt = job.alt || services.find(s=>s.id===job.service).name+' – '+job.place;
    return {id:job.id,sluzba:job.service,obec:job.place,popis:job.description,
      pred:job.before ? {hash:job.before,alt} : null, po:{hash:job.after,alt}};
  });
  return web({home:homePage(template,data,base), services, origin, spusteno, zakazky});
}
