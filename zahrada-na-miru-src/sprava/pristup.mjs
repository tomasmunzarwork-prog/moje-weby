import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import {check, Problem} from './obsah.mjs';

const COOKIE = '__Host-zahrada';
const CHALLENGE = '__Host-overeni';
const absolute = 8*3600;
const idle = 45*60;
const algorithms = [-7,-257];
const hex = data => Array.from(new Uint8Array(data), b=>b.toString(16).padStart(2,'0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hash = async data => hex(await crypto.subtle.digest('SHA-256',typeof data==='string'?new TextEncoder().encode(data):data));
const cookie = (key,value,age) => key+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict';
const read = (req,key) => {
  const values=(req.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(key+'='));
  const v=values.length===1 && values[0].slice(key.length+1);
  return v && /^[0-9a-f]{64}$/.test(v) ? v : null;
};
const denied='Přihlášení se nepodařilo. Zkuste to znovu.';
const invalidInvite='Pozvánka vypršela nebo už byla použitá. Vyžádejte si novou od správce webu.';
export const now = ()=>Math.floor(Date.now()/1000);
export const sql = (db,statement,...args)=>db.prepare(statement).bind(...args);

export function checkOrigin(req,site) {
  const meta=req.headers.get('Sec-Fetch-Site');
  check(req.method==='POST' && req.headers.get('Origin')===site &&
    (!meta || meta==='same-origin') && req.headers.get('X-Zahrada')==='1',
    'Požadavek je možné poslat pouze z administrace.',403);
}

async function throttle(db,request) {
  const t=now();
  const id=await hash('login:'+Math.floor(t/600)+':'+(request.headers.get('CF-Connecting-IP')||'local'));
  const count=await sql(db,'INSERT INTO pokusy VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET pocet=pocet+1 WHERE pocet<15 RETURNING pocet',id,t+600).first();
  check(count,'Příliš mnoho pokusů. Zkuste to znovu za deset minut.',429);
}

export async function begin(db,req,site,code) {
  await throttle(db,req);
  const rpID=new URL(site).hostname;
  const t=now();
  const nonce=random();
  let options,invite=null;
  if(code) {
    check(typeof code==='string' && /^[a-f0-9]{64}$/.test(code),invalidInvite,403);
    invite=await hash(code);
    check(await sql(db,'SELECT 1 FROM pozvanky WHERE otisk=? AND do_kdy>?',invite,t).first(),invalidInvite,403);
    options=await generateRegistrationOptions({
      rpName:'Vše kolem zahrady',rpID,userName:'Jiří Kusý',userDisplayName:'Jiří Kusý',
      authenticatorSelection:{residentKey:'required',requireResidentKey:true,userVerification:'required'},
      attestationType:'none',supportedAlgorithmIDs:algorithms,timeout:120000
    });
  } else {
    options=await generateAuthenticationOptions({rpID,userVerification:'required',timeout:120000});
  }
  await db.batch([
    sql(db,'DELETE FROM vyzvy WHERE do_kdy<=?',t),
    sql(db,'DELETE FROM pokusy WHERE do_kdy<=?',t),
    sql(db,'DELETE FROM relace WHERE aktivni<=? OR vytvoreno<=?',t-idle,t-absolute),
    sql(db,'INSERT INTO vyzvy VALUES(?,?,?,?,?)',await hash(nonce),options.challenge,invite,options.user?.id||null,t+180)
  ]);
  return {body:options,cookies:[cookie(CHALLENGE,nonce,180)]};
}

export async function finish(db,req,site,response) {
  const nonce=read(req,CHALLENGE),t=now();
  check(nonce && response?.type==='public-key',denied,403);
  const row=await sql(db,'DELETE FROM vyzvy WHERE id=? AND do_kdy>? RETURNING vyzva,pozvanka,uzivatel',await hash(nonce),t).first();
  check(row,denied,403);
  const opts={response,expectedChallenge:row.vyzva,expectedOrigin:site,expectedRPID:new URL(site).hostname,requireUserVerification:true};
  const session=random(),opaque=await hash(session);
  let owner;
  if (row.pozvanka) {
    let v;
    try {
      v=await verifyRegistrationResponse({...opts,requireUserPresence:true,supportedAlgorithmIDs:algorithms});
    } catch {throw new Problem(denied,403)}
    check(v.verified && v.registrationInfo?.userVerified && v.registrationInfo.fmt==='none',denied,403);
    const key=v.registrationInfo.credential;
    owner=key.id;
    // Pouze platná jednorázová pozvánka smí v téže transakci nahradit klíč.
    const [saved]=await db.batch([
      sql(db,'INSERT OR REPLACE INTO spravce SELECT 1,?,?,?,? FROM pozvanky WHERE otisk=? AND do_kdy>?',
        owner,key.publicKey,key.counter,row.uzivatel,row.pozvanka,t),
      sql(db,'DELETE FROM relace WHERE EXISTS (SELECT 1 FROM pozvanky WHERE otisk=? AND do_kdy>?)',row.pozvanka,t),
      sql(db,'DELETE FROM pozvanky WHERE EXISTS (SELECT 1 FROM pozvanky WHERE otisk=? AND do_kdy>?)',row.pozvanka,t)
    ]);
    check(saved.meta.changes===1,invalidInvite,403);
  } else {
    const key=await db.prepare('SELECT * FROM spravce WHERE id=1').first();
    check(key && response.id===key.klic && response.response?.userHandle===key.uzivatel,denied,403);
    let v;
    try {
      v=await verifyAuthenticationResponse({...opts,credential:{id:key.klic,publicKey:new Uint8Array(key.verejny),counter:key.pocitadlo}});
    } catch {throw new Problem(denied,403)}
    check(v.verified && v.authenticationInfo?.userVerified,denied,403);
    owner=key.klic;
    const updated=await sql(db,'UPDATE spravce SET pocitadlo=? WHERE id=1 AND klic=? AND pocitadlo=?',v.authenticationInfo.newCounter,owner,key.pocitadlo).run();
    check(updated.meta.changes===1,denied,403);
  }
  const created=await sql(db,'INSERT INTO relace SELECT ?,klic,?,? FROM spravce WHERE id=1 AND klic=?',opaque,t,t,owner).run();
  check(created.meta.changes===1,denied,403);
  return {body:{ok:true},cookies:[cookie(CHALLENGE,'',0),cookie(COOKIE,session,absolute)]};
}

export async function identify(db,req,write=false) {
  const session=read(req,COOKIE);
  if(!session)return null;
  const id=await hash(session),t=now();
  const row=await sql(db,'SELECT aktivni FROM relace JOIN spravce USING(klic) WHERE relace.id=? AND aktivni>? AND vytvoreno>?',id,t-idle,t-absolute).first();
  if(!row)return null;
  const csrf=await hash('write:'+session);
  if(write)check(req.headers.get('X-CSRF-Token')===csrf,'Obnovte prosím stránku a zkuste to znovu.',403);
  if(t-row.aktivni>=60)await sql(db,'UPDATE relace SET aktivni=? WHERE id=?',t,id).run();
  return {id,csrf};
}

export async function signOut(db,user) {
  await sql(db,'DELETE FROM relace WHERE id=?',user.id).run();
  return {body:{ok:true},cookies:[cookie(COOKIE,'',0)]};
}
