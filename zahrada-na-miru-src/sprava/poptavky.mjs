import {sql,hash,now} from './pristup.mjs';
import {check,Problem} from './obsah.mjs';
import {checkPhoto,latest} from './uloziste.mjs';
import {contact} from './spojeni.mjs';
import {validDate} from './termin.mjs';
import {configured,sendNotification} from './posta.mjs';

const validId=id=>typeof id==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
const extra={vice:'Více služeb',jaro:'Jarní péče',leto:'Letní péče',podzim:'Podzimní péče',zima:'Zimní péče'};
const fields='id,cas,sluzba,obec,termin,jmeno,spojeni,popis,pocet,vyrizeno,email,pokus';
const cutoff=()=>now()-90*86400;
let cleaned=0;
export async function cleanup(db){
  if(cleaned>now()-3600)return;
  await db.batch([sql(db,'DELETE FROM poptavky WHERE cas<=?',cutoff()),sql(db,'DELETE FROM pokusy WHERE do_kdy<=?',now())]);
  cleaned=now();
}
async function limit(db,req){
  const t=now();
  const id=await hash('form:'+Math.floor(t/900)+':'+(req.headers.get('CF-Connecting-IP')||'local'));
  const r=await sql(db,'INSERT INTO pokusy VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET pocet=pocet+1 WHERE pocet<6 RETURNING pocet',id,t+900).first();
  check(r,'Příliš mnoho pokusů. Počkejte prosím 15 minut nebo zavolejte.',429);
}
async function notify(env,id,site){
  if(!configured(env))return;
  const db=env.ZAHRADA_DB,t=now();
  const item=await sql(db,"UPDATE poptavky SET email='odesilani',pokus=? WHERE id=? AND cas>? AND email!='poslano' AND (email!='odesilani' OR pokus<?) RETURNING "+fields,t,id,cutoff(),t-90).first();
  if(!item)return;
  let sent=false;
  for(let n=0;n<2&&!sent;n++){
    if(n)await new Promise(resolve=>setTimeout(resolve,1500));
    try{sent=await sendNotification(env,item,site)}catch{}
  }
  await sql(db,'UPDATE poptavky SET email=? WHERE id=? AND pokus=?',sent?'poslano':'chyba',id,t).run();
}

export async function receive(req,env,ctx,site,body){
  const db=env.ZAHRADA_DB;
  const type=req.headers.get('Content-Type');
  check(type?.startsWith('multipart/form-data;'),'Neplatný formát.',415);
  await limit(db,req);
  const bytes=await body(req,1050000,'multipart/form-data');
  let data;
  try{data=await new Response(bytes,{headers:{'Content-Type':type}}).formData()}
  catch{throw new Problem('Formulář se nepodařilo načíst.')}
  const get=(k,max)=>{
    const v=data.get(k);
    check(typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)&&(k==='popis'||!/[\r\n]/.test(v)),'Zkontrolujte prosím vyplněné údaje.');
    return v.trim();
  };
  const id=data.get('id'),spojeni=get('spojeni',160);
  check(validId(id)&&!data.get('web'),'Ověřte údaje a zkuste to znovu.');
  check(contact(spojeni),'Zkontrolujte telefon nebo e-mail.');
  const dates=data.getAll('termin');
  const termin=dates[0]||null;
  check(dates.length<=1&&(!termin||validDate(termin)),'Vyberte dnešní nebo pozdější datum, nebo termín nechte prázdný.');
  const key=get('sluzba',70),jmeno=get('jmeno',80),obec=get('obec',100),popis=get('popis',1250);
  const sluzba=Object.hasOwn(extra,key)?extra[key]:JSON.parse((await latest(db)).obsah).services.find(v=>v.id===key)?.name;
  check(sluzba,'Vyberte službu z nabídky.');
  const photos=data.getAll('foto');
  check(photos.length<=3,'Přiložte nejvýše tři fotky.');
  const blobs=[null,null,null];
  let size=0;
  for(const [i,f] of photos.entries()){
    check(f.type==='image/jpeg'&&f.size<=340000,'Nepodporovaná fotografie.');
    blobs[i]=new Uint8Array(await f.arrayBuffer());
    checkPhoto(blobs[i]);size+=f.size;
  }
  await cleanup(db);
  const saved=await sql(db,
    'INSERT OR IGNORE INTO poptavky(id,cas,sluzba,obec,termin,jmeno,spojeni,popis,pocet,foto0,foto1,foto2,velikost) '+
    'SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM poptavky)<1500 AND (SELECT COALESCE(SUM(velikost),0) FROM poptavky)+?<=85000000 AND (SELECT COUNT(*) FROM poptavky WHERE cas>?)<60',
    id,now(),sluzba,obec,termin,jmeno,spojeni,popis,photos.length,...blobs,size,size,now()-3600).run();
  if(saved.meta.changes!==1){
    check(await sql(db,'SELECT 1 FROM poptavky WHERE id=?',id).first(),'Formulář je teď plný. Zavolejte mi prosím nebo napište e-mail.',503);
    return;
  }
  if(configured(env))ctx.waitUntil(notify(env,id,site).catch(()=>{}));
}

export async function summary(env){
  return {ready:configured(env),open:await sql(env.ZAHRADA_DB,'SELECT COUNT(*) AS pocet FROM poptavky WHERE vyrizeno=0 AND cas>?',cutoff()).first('pocet')};
}
export async function inbox(env,{action,id,page=0},site){
  const db=env.ZAHRADA_DB;
  await cleanup(db);
  if(action==='list'){
    check(Number.isSafeInteger(page)&&page>=0&&page<100);
    const rows=await sql(db,'SELECT id,jmeno,obec,sluzba,termin,cas,pocet,vyrizeno,email FROM poptavky WHERE cas>? ORDER BY vyrizeno,cas DESC,id LIMIT 21 OFFSET ?',cutoff(),20*page).all();
    return {...await summary(env),items:rows.results.slice(0,20),more:rows.results.length>20};
  }
  check(validId(id));
  if(action==='delete'){
    await sql(db,'DELETE FROM poptavky WHERE id=?',id).run();
    return {ok:true};
  }
  if(action==='done'||action==='open')await sql(db,'UPDATE poptavky SET vyrizeno=? WHERE id=?',action==='done'?1:0,id).run();
  else if(action==='retry')await notify(env,id,site);
  else check(action==='show');
  const item=await sql(db,'SELECT '+fields+' FROM poptavky WHERE id=? AND cas>?',id,cutoff()).first();
  check(item,'Poptávka už není dostupná.',404);
  return {...item,ready:configured(env)};
}
export async function privatePhoto(db,[,id,index],headers){
  check(validId(id)&&/^[012]$/.test(index),'Nenalezeno.',404);
  const key=['foto0','foto1','foto2'][Number(index)];
  const bytes=await sql(db,'SELECT '+key+' FROM poptavky WHERE id=? AND cas>?',id,cutoff()).first(key);
  check(bytes,'Fotka není k dispozici.',404);
  return new Response(new Uint8Array(bytes),{headers:{...headers,'Content-Type':'image/jpeg','Content-Disposition':'inline; filename="zahrada.jpg"'}});
}
