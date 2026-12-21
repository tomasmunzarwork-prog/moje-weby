import {contact} from './spojeni.mjs';
import {requestedDate} from './termin.mjs';

// Adresát je pevný. Veřejný formulář ani editace kontaktů ho nemohou přesměrovat.
const to='jirka.kusy@centrum.cz';
export const configured=env=>Boolean(env.RESEND_API_KEY && contact(env.POPTAVKY_OD)?.email);
export async function sendNotification(env,item,site){
  const reply=contact(item.spojeni);
  const text=[
    'Nová poptávka z webu Vše kolem zahrady','',
    'Služba: '+item.sluzba,'Obec: '+item.obec,
    'Požadovaný termín: '+requestedDate(item.termin),'Jméno: '+item.jmeno,
    'Kontakt: '+item.spojeni,'',item.popis,'',
    'Počet fotek: '+item.pocet,
    'Poptávku a přiložené fotky otevřete po přihlášení do administrace.',
    site+'/admin/#poptavka='+item.id
  ].join('\n');
  const r=await fetch('https://api.resend.com/emails',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'zahrada/'+item.id},
    body:JSON.stringify({from:env.POPTAVKY_OD,to:[to],subject:'Nová poptávka | Vše kolem zahrady',text,reply_to:reply?.email})
  });
  return r.ok && Boolean((await r.json()).id);
}
