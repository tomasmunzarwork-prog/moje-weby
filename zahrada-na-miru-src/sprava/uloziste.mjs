import schema from './schema.sql';
import {check, photos, photoId, validate, readContent} from './obsah.mjs';
import {sql, now, hash} from './pristup.mjs';

let ready;
export async function initialize(db, base) {
  if (!ready) {
    ready = (async()=>{
      const statements=schema.trim().split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s));
      statements.push(sql(db,'INSERT OR IGNORE INTO verze VALUES(1,?,?,?,?)',now(),'Původní web',JSON.stringify(base),'[]'));
      // CREATE TABLE IF NOT EXISTS nedoplní sloupec do původní databáze.
      const columns=db.prepare('PRAGMA table_info(poptavky)');
      const hasDate=info=>info.results.some(column=>column.name==='termin');
      const result=await db.batch([...statements,columns]);
      if(!hasDate(result.at(-1))){
        try{await db.prepare('ALTER TABLE poptavky ADD COLUMN termin TEXT').run()}
        catch(error){
          // Mezitím mohl stejnou změnu dokončit druhý Worker.
          if(!hasDate(await columns.all()))throw error;
        }
      }
    })().catch(error=>{ready=null;throw error});
  }
  await ready;
}

export const latest = db=>db.prepare('SELECT cislo,obsah FROM verze ORDER BY cislo DESC LIMIT 1').first();
export async function dashboard(db,user,base) {
  const [active,versions]=await db.batch([
    db.prepare('SELECT cislo,obsah FROM verze ORDER BY cislo DESC LIMIT 1'),
    db.prepare('SELECT cislo,cas,popis FROM verze WHERE cislo=1 OR cislo IN (SELECT cislo FROM verze ORDER BY cislo DESC LIMIT 20) ORDER BY cislo DESC')
  ]);
  const row=active.results[0];
  return {rev:row.cislo,content:readContent(row.obsah,base),history:versions.results,csrf:user.csrf};
}

export async function snapshot(db,rev) {
  check(Number.isSafeInteger(rev));
  const result=await sql(db,'SELECT obsah FROM verze WHERE cislo=?',rev).first();
  check(result,'Tato verze už není k dispozici.',404);
  return JSON.parse(result.obsah);
}

// Přijmeme jen přepočítaný JPEG bez EXIF, komentářů a dalších přiložených dat.
export function checkPhoto(a) {
  const error='Fotografii se nepodařilo zpracovat. Zkuste jiný snímek.';
  check(a.length>=100 && a.length<=540000 && a[0]===255 && a[1]===216,error);
  let frame=false,scan=false,i=2;
  while(i<a.length) {
    check(a[i++]===255,error);
    const marker=a[i++];
    if(marker===217) {check(frame && scan && i===a.length,error);return}
    const len=256*a[i]+a[i+1];
    check(len>=2 && i+len<=a.length,error);
    if(marker===192 || marker===194){
      const h=256*a[i+3]+a[i+4], w=256*a[i+5]+a[i+6];
      check(!frame && len>=8 && w>=24 && h>=24 && w<=1600 && h<=1600 && a[i+2]===8,error);
      frame=true;
    } else if(marker===218) {
      check(frame && len>=6,error); scan=true;
      i+=len;
      while(i<a.length) {
        if(a[i]!==255){i++;continue}
        if(a[i+1]===0 || (a[i+1]>=208 && a[i+1]<=215)){i+=2;continue}
        break;
      }
      continue;
    } else if(marker===224) {
      check(len===16 && String.fromCharCode(...a.slice(i+2,i+7))==='JFIF\0',error);
    } else check([196,219,221].includes(marker),error);
    i+=len;
  }
  check(false,error);
}

export async function storePhoto(db,bytes) {
  checkPhoto(bytes);
  const id=await hash(bytes);
  const result=await sql(db,'INSERT INTO fotky SELECT ?,?,? WHERE (SELECT COALESCE(SUM(length(obrazek)),0) FROM fotky) < 350000000 ON CONFLICT(id) DO UPDATE SET vytvoreno=excluded.vytvoreno',id,bytes,now()).run();
  check(result.meta.changes===1,'Úložiště fotografií je plné. Obraťte se na správce webu.',409);
  return {id};
}
export function getPhoto(db,id,admin) {
  check(photoId.test(id),'Fotografie není k dispozici.',404);
  const clause=admin?'':' AND id IN (SELECT value FROM json_each((SELECT snimky FROM verze ORDER BY cislo DESC LIMIT 1)))';
  return sql(db,'SELECT obrazek FROM fotky WHERE id=?'+clause,id).first('obrazek');
}
const missing='Některá fotografie chybí. Přidejte ji prosím znovu.';
const missingPhoto='SELECT 1 FROM json_each(?) j LEFT JOIN fotky f ON f.id=j.value WHERE f.id IS NULL';
export async function prepareContent(db,body,base) {
  check(Number.isSafeInteger(body.rev));
  const data=validate(body.content,base);
  const ids=JSON.stringify(photos(data));
  check(!await sql(db,missingPhoto,ids).first(),missing);
  return data;
}

export async function publish(db,body,data,user) {
  check(typeof body.label==='string' && body.label.trim() && body.label.length<=140 && !/[<>\x00-\x1f]/.test(body.label));
  const t=now();
  const ids=JSON.stringify(photos(data));
  // Jeden podmíněný zápis brání přepsání souběžné úpravy i zveřejnění neúplné galerie.
  const result=await sql(db,'INSERT INTO verze(cas,popis,obsah,snimky) SELECT ?,?,?,? WHERE (SELECT MAX(cislo) FROM verze)=? AND NOT EXISTS ('+missingPhoto+') AND EXISTS (SELECT 1 FROM relace WHERE id=?)',
    t,body.label.trim(),JSON.stringify(data),ids,body.rev,ids,user.id).run();
  check(result.meta.changes===1,'Web se mezitím změnil. Obnovte stránku, abyste nepřepsali novější úpravu.',409);
  return result.meta.last_row_id;
}
export async function tidy(db) {
  await db.batch([
    db.prepare('DELETE FROM verze WHERE cislo<>1 AND cislo NOT IN (SELECT cislo FROM verze ORDER BY cislo DESC LIMIT 20)'),
    sql(db,'DELETE FROM fotky WHERE vytvoreno<? AND id NOT IN (SELECT j.value FROM verze v, json_each(v.snimky) j)',now()-86400)
  ]);
}
