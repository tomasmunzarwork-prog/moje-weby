import home from '../../zahrada-na-miru/index.html';
import {spusteno} from '../web.mjs';
import {receive, inbox, privatePhoto, cleanup, summary} from './poptavky.mjs';
import {initial, renderSite, origin, Problem, check, readContent} from './obsah.mjs';
import {checkOrigin, begin, finish, identify, signOut} from './pristup.mjs';
import {initialize, dashboard, latest, snapshot, storePhoto, getPhoto, prepareContent, publish, tidy} from './uloziste.mjs';

const base=initial(home);
const site=__LOCAL__?'http://localhost:8791':origin;
const pagePolicy=`default-src 'self'; script-src 'self' 'sha256-${__BOOT_HASH__}'; img-src 'self' blob:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'`;
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' blob:",
  "font-src 'self'", "connect-src 'self'", "frame-src 'self'", "base-uri 'none'",
  "form-action 'none'", "frame-ancestors 'none'", "object-src 'none'"
].join('; ');
const privateHeaders={
  'Cache-Control':'private, no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':policy, 'X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer', 'Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), publickey-credentials-get=(self), publickey-credentials-create=(self)'
};
function json(value,status=200,cookies=[]) {
  const headers=new Headers(privateHeaders);
  for(const item of cookies)headers.append('Set-Cookie',item);
  return Response.json(value,{status,headers});
}

async function body(req,limit,type='application/json') {
  check(req.headers.get('Content-Type')?.split(';')[0]===type,'Nepodporovaný formát.',415);
  const error='Soubor nebo změny jsou příliš velké.';
  check(req.body && Number(req.headers.get('Content-Length')||0)<=limit,error,413);
  const reader=req.body.getReader(), chunks=[];
  let size=0;
  while(true) {
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>limit){await reader.cancel(); throw new Problem(error,413)}
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const c of chunks){bytes.set(c,offset);offset+=c.length}
  if(type!=='application/json')return bytes;
  let data;
  try {data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
  catch {throw new Problem('Data se nepodařilo načíst.')}
  check(data && typeof data==='object' && !Array.isArray(data));
  return data;
}

async function admin(req,db,path,ctx,env) {
  check(db,'Správa webu zatím není připojená k databázi.',503);
  const status=path==='stav',attachment=path.match(/^priloha\/([a-f0-9-]{36})\/([012])$/);
  if(status||attachment)check(req.method==='GET','Nepovolená metoda.',405);
  else checkOrigin(req,site);
  await initialize(db,base);
  if(path==='zacatek'||path==='potvrzeni'){
    const data=await body(req,path==='zacatek'?500:24000);
    const result=path==='zacatek'?await begin(db,req,site,data.code):await finish(db,req,site,data.response);
    return json(result.body,200,result.cookies);
  }
  const user=await identify(db,req,!status&&!attachment);
  if(status)return json(user?{...await dashboard(db,user,base),inbox:await summary(env)}:{signedIn:false});
  check(user,'Přihlášení vypršelo. Přihlaste se znovu.',401);
  if(attachment)return privatePhoto(db,attachment,privateHeaders);
  if(path==='poptavky')return json(await inbox(env,await body(req,512),site));
  if(path==='odhlasit'){
    const result=await signOut(db,user);
    return json(result.body,200,result.cookies);
  }
  if(path==='fotka')return json(await storePhoto(db,await body(req,540000,'image/jpeg')));
  if(path==='historie')return json(await snapshot(db,(await body(req,256)).rev));
  check(['nahled','zverejnit'].includes(path),'Nenalezeno.',404);
  const draft=await body(req,320000);
  const data=await prepareContent(db,draft,base);
  const pages=renderSite(home,base,data);
  if(path==='nahled'){
    const page=pages.pages.find(p=>p.slug===draft.slug);
    check(page,'Stránku nelze zobrazit.');
    const html=pages.html(page).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
      .replace(/<noscript>[\s\S]*?<\/noscript>/gi,'')
      .replace(/<dialog\b[\s\S]*?<\/dialog>/gi,'')
      .replace(/(<button class="toggle"[^>]+) hidden>/,'$1>')
      .replace('id="formular" method="post" hidden','id="formular" method="post"');
    return json({html});
  }
  const rev=await publish(db,draft,data,user);
  ctx.waitUntil(tidy(db));
  return json({rev});
}

async function photo(req,db,id) {
  check(db && ['GET','HEAD'].includes(req.method),'Nenalezeno.',404);
  const user=await identify(db,req);
  const bytes=await getPhoto(db,id,user);
  check(bytes,'Nenalezeno.',404);
  const headers={'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff',
    'Cache-Control':user?'private, no-store':'private, no-cache, must-revalidate',
    'Content-Security-Policy':"default-src 'none'; sandbox",'Cross-Origin-Resource-Policy':'same-origin',
    'X-Robots-Tag':'noindex', 'ETag':'"'+id+'"'};
  if(req.headers.get('If-None-Match')===headers.ETag)return new Response(null,{status:304,headers});
  return new Response(req.method==='HEAD'?null:new Uint8Array(bytes),{headers});
}

let saved;
async function publicSite(req,env,url) {
  const path=url.pathname;
  if(url.origin!==site || !env.ZAHRADA_DB)return env.ASSETS.fetch(req);
  if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405});
  if(path==='/index.html'||/^\/[a-z0-9-]+\/index\.html$/.test(path)){
    url.pathname=path.slice(0,-10);
    return Response.redirect(url,308);
  }
  if(path!=='/sitemap.xml' && path!=='/' && !/^\/[a-z0-9-]+\/?$/.test(path))return env.ASSETS.fetch(req);
  let row;
  try {row=await latest(env.ZAHRADA_DB)}
  catch {return env.ASSETS.fetch(req)}
  if(!row||row.cislo===1)return env.ASSETS.fetch(req);
  if(saved?.rev!==row.cislo||saved.source!==row.obsah) {
    saved={rev:row.cislo,source:row.obsah,website:renderSite(home,base,readContent(row.obsah,base))};
  }
  const pages=saved.website;
  const xml=path==='/sitemap.xml';
  const page=pages.pages.find(p=>p.slug===path.split('/')[1]);
  if(page && !path.endsWith('/') && !xml){
    url.pathname+='/';
    return Response.redirect(url,308);
  }
  const headers={'Content-Type':xml?'application/xml; charset=utf-8':'text/html; charset=utf-8',
    'Cache-Control':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':pagePolicy};
  if(!spusteno||(!page&&!xml))headers['X-Robots-Tag']='noindex, follow';
  return new Response(req.method==='HEAD'?null:xml?pages.sitemap:pages.html(page||pages.notFound),{status:xml||page?200:404,headers});
}

export default {
  async fetch(req,env,ctx){
    const url=new URL(req.url),path=url.pathname,db=env.ZAHRADA_DB;
    try {
      if(path==='/admin'||path.startsWith('/admin/')){
        check(url.origin===site,'Administraci otevřete na hlavní adrese webu.',404);
        if(path==='/admin')return Response.redirect(site+'/admin/',308);
        if(path.startsWith('/admin/api/'))return await admin(req,db,path.slice(11),ctx,env);
        if(path==='/admin/index.html')return Response.redirect(site+'/admin/',308);
        check(['/admin/','/admin/sprava.css','/admin/sprava.js'].includes(path) && ['GET','HEAD'].includes(req.method),'Nenalezeno.',404);
        const res=await env.ASSETS.fetch(req);
        const headers=new Headers(res.headers);
        for(const [k,v] of Object.entries(privateHeaders))headers.set(k,v);
        return new Response(res.body,{status:res.status,headers});
      }
      if(path==='/api/poptavka'){
        check(url.origin===site&&db,'Formulář není dostupný. Zavolejte mi prosím.',503);
        checkOrigin(req,site);
        await initialize(db,base);
        await receive(req,env,ctx,site,body);
        return json({ok:true});
      }
      if(path==='/' && url.origin===site && db)ctx.waitUntil(cleanup(db).catch(()=>{}));
      if(path.startsWith('/fotografie/')){
        const match=path.match(/^\/fotografie\/([a-f0-9]{64})\.jpg$/);
        check(match && url.origin===site,'Nenalezeno.',404);
        return await photo(req,db,match[1]);
      }
      if(path.startsWith('/_worker')||path.startsWith('/_routes'))return new Response(null,{status:404});
      const response=await publicSite(req,env,url);
      if(!response.headers.get('Content-Type')?.startsWith('text/html'))return response;
      const headers=new Headers(response.headers);
      headers.set('Content-Security-Policy',pagePolicy);
      headers.set('X-Content-Type-Options','nosniff');
      headers.set('Referrer-Policy','strict-origin-when-cross-origin');
      if(!spusteno)headers.set('X-Robots-Tag','noindex, follow');
      return new Response(response.body,{status:response.status,headers});
    } catch (e) {
      if(e instanceof Problem)return json({error:e.message},e.status);
      if(e instanceof TypeError && path.startsWith('/admin/api/'))return json({error:'Zkontrolujte zadané údaje.'},400);
      return json({error:'Operaci se nepodařilo dokončit. Zkuste to prosím znovu.'},503);
    }
  }
};
