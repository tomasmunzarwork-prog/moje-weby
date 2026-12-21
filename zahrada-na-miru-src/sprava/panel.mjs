import {startAuthentication, startRegistration} from '@simplewebauthn/browser';
import {shrink as scalePhoto} from './fotka.mjs';
import {contact} from './spojeni.mjs';
import {requestedDate} from './termin.mjs';
const app=document.querySelector('#app');
const header=document.querySelector('header');
const leave=document.querySelector('#leave');
const status=document.querySelector('#status');
const modal=document.querySelector('dialog');
const $=s=>document.querySelector(s);
const paths={
  mail:'M2 5h20v14H2zM2 5l10 8L22 5',
  arrow:'M9 5l7 7-7 7', back:'M19 12H5m7-7-7 7 7 7',
  outside:'M5 19 19 5M6 5h13v13',
  camera:'M3 6h4l2-3h6l2 3h4v14H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  leaf:'M12 22v-8M2 3c7 0 10 3 10 10C5 13 2 10 2 3Zm20-1c0 7-3 10-10 10 0-7 3-10 10-10Z',
  photo:'M3 3h18v18H3zM3 16l5-5 5 5 3-3 5 5m-6-10h.02',
  write:'M16 4l4 4M4 20l5-1L22 6l-4-4L5 15zM12 21h9',
  phone:'M4 3h4l2 5-3 2c1 3 4 6 7 7l2-3 5 2v4c0 1-1 2-3 2C10 22 2 14 2 6c0-2 1-3 2-3Z',
  history:'M3 4v6h6M3 10a9 9 0 1 1 2 8m7-11v5l3 2',
  key:'M21 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 11 3 20m2-2 3 3m0-6 2 2',
  add:'M4 12h16M12 4v16',check:'M4 12l5 5L20 6',
  eye:'M2 12Q12 -3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'
};
function icon(key){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  p.setAttribute('d',paths[key]);svg.append(p);return svg;
}
function el(tag,cls,...children){
  const n=document.createElement(tag);if(cls)n.className=cls;
  n.append(...children.filter(c=>c!==null&&c!==undefined&&c!==false));
  return n;
}
const p=(s,cls='')=>el('p',cls,s);
const h=(s)=>el('h1','',s);
const fine=s=>p(s,'fine');
let alertTimer,invite=new URLSearchParams(location.hash.slice(1)).get('pozvanka');
let requested=new URLSearchParams(location.hash.slice(1)).get('poptavka');
if(location.hash||location.search)history.replaceState(null,'','/admin/');
let model,editor,dirty=false,locked=false,authTimer,away=0;
const uid=bytes=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),b=>b.toString(16).padStart(2,'0')).join('');

function notice(text,error=false){
  clearTimeout(alertTimer);
  status.className=error?'error':'';
  status.textContent=text;
  alertTimer=setTimeout(()=>{status.textContent=''},error?8000:4200);
}
function report(err){
  if(err.status===401){signedOut();notice('Přihlášení vypršelo. Přihlaste se znovu.',true);return}
  notice(err.friendly||'Spojení se nezdařilo. Zkontrolujte internet a zkuste to znovu.',true);
}
function issue(s){return Object.assign(new Error(s),{friendly:s})}
async function run(btn,fn) {
  if(locked)return;
  locked=true;btn.setAttribute('aria-busy','true');
  try{await fn()}catch(err){report(err)}
  finally{locked=false;btn.removeAttribute('aria-busy')}
}
function button(label,fn,cls='primary',key){
  const b=el('button',cls,key?icon(key):null,label);b.type='button';
  b.onclick=()=>run(b,fn);
  return b;
}
function row(title,desc,key,fn,src){
  const r=button('',fn,'row');
  let mark=icon(key);
  if(src){mark=el('img');mark.alt='';mark.src=src;mark.loading='lazy'}
  r.append(mark,el('span','',el('strong','',title),desc?el('small','',desc):null),icon('arrow'));
  return r;
}
function ask(title,note,yes){
  $('#question').textContent=title;$('#reason').textContent=note;$('#confirm').textContent=yes;
  modal.returnValue='';modal.showModal();
  return new Promise(resolve=>{modal.onclose=()=>resolve(modal.returnValue==='yes')});
}
function screen(cls,...children){
  const preview=cls==='preview';
  header.hidden=preview;
  document.body.classList.toggle('previewing',preview);
  leave.hidden=!model;status.textContent='';app.className=cls;
  app.replaceChildren(...children.filter(Boolean));
  document.title=(app.querySelector('h1')?.textContent||'Náhled')+' | Vše kolem zahrady';
  window.scrollTo(0,0);app.focus({preventScroll:true});
}
function arm(){
  clearTimeout(authTimer);
  if(model)authTimer=setTimeout(()=>{signedOut();notice('Pro pokračování se znovu přihlaste.')},44*60000);
}
async function api(action,payload){
  const write=payload!==undefined,photo=payload instanceof Blob;
  const headers={'X-Zahrada':'1'};
  if(write)headers['Content-Type']=photo?'image/jpeg':'application/json';
  if(model)headers['X-CSRF-Token']=model.csrf;
  const r=await fetch('/admin/api/'+action,{method:write?'POST':'GET',headers,credentials:'same-origin',cache:'no-store',
    redirect:'error',body:write?(photo?payload:JSON.stringify(payload)):undefined});
  const data=await r.json();
  if(!r.ok)throw Object.assign(issue(data.error||'Něco se nepovedlo. Zkuste to znovu.'),{status:r.status});
  arm();return data;
}
async function load(){
  const data=await api('stav');
  if(!data.csrf){signedOut();return}
  model=data;arm();home();
  if(requested){
    const id=requested;requested=null;
    try{await detail(id)}catch(err){report(err)}
  }
}
async function login(){
  if(!window.PublicKeyCredential)throw issue('Otevřete tuto stránku v Safari, Chromu nebo jiném prohlížeči s podporou přístupových klíčů.');
  const optionsJSON=await api('zacatek',invite?{code:invite}:{});
  let response;
  try {
    response=invite?await startRegistration({optionsJSON}):await startAuthentication({optionsJSON});
  }catch{
    throw issue('Přihlášení nebylo potvrzeno. Použijte zařízení, ve kterém máte přístupový klíč, a potvrďte odemknutí.');
  }
  await api('potvrzeni',{response});invite=null;await load();
}
function signedOut(){
  clearTimeout(authTimer);model=null;editor=null;dirty=false;
  if(modal.open)modal.close();
  const garden=el('picture'),source=el('source'),image=el('img');
  source.type='image/avif';
  source.srcset='/assets/zahrada-540.avif 540w, /assets/zahrada-869.avif 869w';
  source.sizes='(max-width: 680px) 90vw, 32rem';
  garden.append(source,image);
  image.src='/assets/zahrada.webp';image.alt='';
  const panel=el('div','',p('Jiří Kusý','kicker'),h(invite?'První přihlášení':'Správa webu'),
    p(invite?'Uložte si přístupový klíč. Pak se do správy webu dostanete stejným způsobem, jako když odemykáte telefon.':'Potvrďte přihlášení otiskem prstu, rozpoznáním obličeje nebo PINem svého zařízení.'),
    button(invite?'Vytvořit přístupový klíč':'Přihlásit se',login,'primary','key'),
    fine(invite?'Klíč uložte jen do vlastního zařízení nebo osobního správce hesel. Pozvánka platí pro jedno použití.':'Jste tu poprvé? Otevřete osobní pozvánku od správce webu.'));
  screen('login',garden,panel);
}
async function abandon(fn){
  if(dirty && !await ask('Zahodit úpravy?','Na webu zůstane vše tak, jak to bylo před úpravou.','Zahodit'))return;
  dirty=false;editor=null;await fn();
}
const back=(fn,label='Zpět')=>button(label,()=>abandon(fn),'back','back');
leave.onclick=()=>run(leave,()=>abandon(async()=>{await api('odhlasit',{});signedOut();notice('Jste odhlášeni.')}));
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=''}});
window.addEventListener('pageshow',e=>{if(e.persisted){signedOut();load().catch(report)}});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)away=Date.now();
  else if(model && away && Date.now()-away>=44*60000)signedOut();
});

const count=(n,a,b,c)=>n+' '+(n===1?a:n>=2&&n<=4?b:c);
const imagePath=id=>'/fotografie/'+id+'.jpg';
function home(){
  const d=model.content;
  dirty=false;editor=null;
  const webLink=el('a','view','Otevřít web',icon('outside'));
  webLink.href='/';webLink.target='_blank';webLink.rel='noopener noreferrer';
  screen('',h('Správa webu'),
    el('section','banner',el('h2','','Hotová zakázka?'),button('Přidat realizaci',()=>jobForm(),'primary','camera')),
    el('div','links',
      row('Poptávky',model.inbox?.open?'K vyřízení · '+model.inbox.open:'Zprávy a fotky od zákazníků','mail',()=>inbox()),
      row('Realizace',d.jobs.length?count(d.jobs.length,'zakázka','zakázky','zakázek'):'Fotky před a po, místo a popis','photo',jobs),
      row('Služby',count(d.services.length,'služba','služby','služeb')+' na webu','leaf',services),
      row('Texty na webu','Úvod, roční období, postup a časté dotazy','write',texts),
      row('Kontaktní údaje',d.phone.match(/.{3}/g).join(' ')+' · '+d.email,'phone',contacts),
      row('Historie změn','Vrátit starší verzi webu','history',versions)
    ),el('div','tools mobile-link',webLink));
}
const heading=(title,extra)=>el('div','heading',h(title),extra);
const when=cas=>new Date(cas*1000).toLocaleString('cs-CZ',{timeZone:'Europe/Prague',dateStyle:'short',timeStyle:'short'});
async function inbox(page=0){
  const data=await api('poptavky',{action:'list',page});
  if(!data.items.length&&page)return inbox(page-1);
  if(!model)return;
  model.inbox={open:data.open,ready:data.ready};
  screen('editing',back(home),heading('Poptávky',button('Obnovit',()=>inbox(page),'quiet')),
    !data.ready?p('E-mail zatím není připojený. Všechny poptávky najdete tady.','kicker'):null,
    fine('Nevyřízené jsou nahoře. Zprávy a fotky jsou přístupné 90 dní.'),
    data.items.length?el('div','links',...data.items.map(item=>row(
      item.jmeno+' · '+item.obec,
      (item.vyrizeno?'Vyřízeno':'K vyřízení')+' · '+item.sluzba+' · Termín\u00a0'+requestedDate(item.termin).replaceAll(' ','\u00a0')+
        ' · Přijato\u00a0'+when(item.cas)+(item.email==='chyba'?' · E-mail se neodeslal':''),
      item.pocet?'photo':'mail',()=>detail(item.id,page)))):el('div','empty',p('Zatím tu nejsou žádné poptávky.')),
    page?button('Novější',()=>inbox(page-1),'quiet'):null,
    data.more?button('Starší',()=>inbox(page+1),'quiet'):null);
}
async function detail(id,page=0,action='show'){
  const item=await api('poptavky',{action,id});
  if(!model)return;
  const link=contact(item.spojeni);
  const reply=el('a','primary',icon(link.email?'mail':'phone'),link.email?'Napsat e-mail':'Zavolat');
  reply.href=link.email?'mailto:'+link.email:'tel:'+link.phone;
  const done=button(item.vyrizeno?'Vrátit k vyřízení':'Označit jako vyřízenou',async()=>{
    await api('poptavky',{action:item.vyrizeno?'open':'done',id});await inbox(page);
  },'quiet','check');
  const remove=button('Smazat poptávku',async()=>{
    if(!await ask('Smazat poptávku?','Z administrace zmizí i přiložené fotky. Smazání nelze vrátit.','Smazat'))return;
    await api('poptavky',{action:'delete',id});await inbox(page);
  },'remove');
  const sending=item.email==='odesilani'&&item.pokus*1000>Date.now()-90000;
  const sent=item.email==='poslano';
  const note=sent?'E-mail převzala odesílací služba.':!item.ready?'Odesílání na e-mail zatím není nastavené.':sending?'E-mail se odesílá.':item.email==='ceka'?'Uloženo v administraci.':'E-mail se nepodařilo odeslat.';
  screen('editing inquiry',back(()=>inbox(page),'Poptávky'),heading(item.jmeno),el('div','stack',
    p(when(item.cas)+' · '+(item.vyrizeno?'Vyřízeno':'K vyřízení'),'kicker'),
    el('h2','',item.sluzba+' · '+item.obec),
    el('strong','','Požadovaný termín: '+requestedDate(item.termin)),
    p(item.popis,'description'),p(item.spojeni),
    el('div','actions',reply,done),
    ...Array.from({length:item.pocet},(_,i)=>{
      const img=el('img');img.alt='Fotografie zahrady '+(i+1);img.src='/admin/api/priloha/'+id+'/'+i;
      return img;
    }),fine(note),
    !sent&&item.ready?button(sending?'Zkontrolovat stav':'Poslat na e-mail pana Kusého',()=>detail(id,page,sending?'show':'retry'),'quiet'):null,
    remove));
}
function jobs(){
  const d=model.content;
  screen('editing',back(home),heading('Realizace',button('Přidat realizaci',()=>jobForm(),'primary','add')),
    d.jobs.length?el('div','',...d.jobs.map((j,i)=>row(j.place,d.services.find(s=>s.id===j.service).name,'photo',()=>jobForm(i),imagePath(j.after)))):
    el('div','empty',el('h2','','Zatím tu nejsou žádné zakázky'),p('Přidejte fotku výsledku a krátký popis. Pokud máte i fotku před začátkem, ukážou se vedle sebe.')));
}
function services(){
  screen('editing',back(home),heading('Služby',button('Přidat službu',()=>serviceForm(),'primary','add')),
    ...model.content.services.map((s,i)=>row(s.name,'Upravit popis, fotky a podrobnosti','leaf',()=>serviceForm(i))));
}
function texts(){
  screen('editing',back(home),heading('Texty na webu'),
    row('Úvodní stránka','Hlavní nadpis a představení','write',introForm),
    row('Péče během roku','Jaro, léto, podzim a zima','leaf',seasonForm),
    row('Jak pracuji','Tři kroky zakázky','check',stepsForm),
    row('Časté dotazy','Otázky a odpovědi','write',faqForm));
}

function field(obj,key,label,options={}){
  const area=options.area;
  const input=el(area?'textarea':'input');
  if(!area)input.type=options.type||'text';
  if(area)input.rows=options.rows||3;
  input.name=key;input.required=!options.optional;input.maxLength=options.max||800;
  input.value=obj[key]??'';input.placeholder=options.example||'';
  if(options.autocomplete)input.autocomplete=options.autocomplete;
  input.addEventListener('input',()=>{
    input.setCustomValidity(!options.optional&&!input.value.trim()?'Vyplňte prosím toto pole.':/[<>]/.test(input.value)?'Nepoužívejte znaky < a >.':'');
    obj[key]=input.value;dirty=true;
  });
  const result=el('label','',label,input,options.hint?el('span','fine',options.hint):null);
  return result;
}
const area=(o,k,l,max=800,example='')=>field(o,k,l,{area:true,max,example});
function choice(obj,key,label,options){
  const select=el('select');
  for(const [value,name] of options){
    const option=el('option','',name);option.value=value;select.append(option);
  }
  select.value=obj[key];select.required=true;
  select.onchange=()=>{obj[key]=select.value;dirty=true};
  return el('label','',label,select);
}
function details(label,...fields){return el('details','',el('summary','',label),el('div','',...fields))}
function lines(obj,key){
  const holder={items:obj[key].join('\n')};
  const label=field(holder,'items','Co nabízím',{area:true,rows:5,max:3200,hint:'Každou položku napište na nový řádek. Nejvýše 16 položek.'});
  const input=label.querySelector('textarea');
  input.addEventListener('input',()=>{
    obj[key]=input.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(obj[key].length>16||obj[key].some(t=>t.length>200))input.setCustomValidity('Použijte nejvýše 16 řádků po 200 znacích.');
  });
  return label;
}
function pairFields(pairs,labels,{fixed=false,min=0,max=12,add='Přidat položku'}={}){
  const group=el('div','stack');
  function rebuild(){
    const boxes=pairs.map((entry,i)=>{
      const remove=!fixed&&pairs.length>min?button('Odebrat položku',async()=>{
        if(entry.some(t=>t.trim()) && !await ask('Odebrat položku?',entry[0]||'Položka zmizí až po zveřejnění.','Odebrat'))return;
        pairs.splice(i,1);dirty=true;rebuild();
      },'quiet remove'):null;
      return el('div','pair',field(entry,0,labels[0]+' '+(i+1),{max:160}),area(entry,1,labels[1],1200),remove);
    });
    group.replaceChildren(...boxes);
    if(!fixed&&pairs.length<max)group.append(button(add,()=>{
      pairs.push(['','']);dirty=true;rebuild();group.querySelectorAll('input')[pairs.length-1].focus();
    },'quiet','add'));
  }
  rebuild();return group;
}
function dock(...buttons){return el('div','dock',el('div','',...buttons))}
function edit(title,goBack){
  const content=structuredClone(model.content);
  const form=el('form','stack');
  const controls=dock(button('Zrušit',()=>abandon(goBack),'quiet'),button('Náhled',()=>submit(),'primary','eye'));
  const session={title,form,content,goBack,controls,slug:'',anchor:'',label:title};
  editor=session;dirty=false;
  async function submit(){
    for(const input of form.querySelectorAll('input,textarea,select')){
      if(!input.checkValidity()){
        for(let parent=input.closest('details');parent;parent=parent.parentElement.closest('details'))parent.open=true;
        input.reportValidity();return;
      }
    }
    if(session.prepare)session.prepare();
    await preview(session);
  }
  form.onsubmit=e=>{e.preventDefault();run(controls.querySelector('.primary'),submit)};
  return session;
}
function draw(session){
  editor=session;
  screen('editing',back(session.goBack),heading(session.title),session.form,session.controls);
}
function removeButton(text,why,apply){
  return button('Odebrat',async()=>{
    if(!await ask(text,why,'Odebrat z návrhu'))return;
    const draft=structuredClone(model.content);
    const change=apply(draft);
    dirty=true;
    await preview({content:draft,...change});
  },'quiet remove');
}
async function preview(session){
  const {content,slug,anchor,label}=session;
  const last=window.scrollY;
  const draft={content:structuredClone(content),rev:model.rev,slug,label};
  for(const s of draft.content.services){
    if(!s.intro.trim())s.intro=s.summary;
    if(!s.tasks.length)s.tasks=[['Rozsah práce',s.points.join(' · ').slice(0,1200)]];
  }
  const {html}=await api('nahled',draft);
  const frame=el('iframe');
  let section=anchor;
  frame.title='Náhled změn na webu';
  frame.setAttribute('sandbox','allow-same-origin');
  frame.onload=()=>{
    const page=frame.contentDocument;
    if(!page?.body)return;
    page.body.inert=true;
    page.querySelectorAll('details.submenu').forEach(el=>el.open=false);
    const target=section?page.getElementById(section):null;
    if(target?.tagName==='DETAILS')target.open=true;
    if(target)target.scrollIntoView({block:'start',behavior:'instant'});
  };
  frame.srcdoc=html;
  async function undo(){
    if(session.form){draw(session);window.scrollTo(0,last)}
    else {dirty=false;editor=null;session.goBack()}
  }
  const publish=button('Zveřejnit',async()=>{
    if(session.confirm && !await ask('Zveřejnit změnu?',session.confirm,'Zveřejnit'))return;
    await api('zverejnit',draft);dirty=false;editor=null;
    await load();notice('Hotovo. Změny jsou na webu.');
  },'primary','check');
  const switching=session.homeAnchor ? button('Ukázat na úvodu',async()=>{
    const next=section===session.homeAnchor?slug:'';
    const view=await api('nahled',{...draft,slug:next});
    section=next?anchor:session.homeAnchor;
    switching.textContent=next?'Ukázat na úvodu':'Ukázat detail';
    frame.srcdoc=view.html;
  },'quiet'):null;
  screen('preview',el('div','top',button('Zpět',undo,'back','back'),p(switching?'Náhled':'Náhled před zveřejněním','fine'),switching),frame,
    dock(button(session.form?'Upravit':'Zrušit',undo,'quiet'),publish));
}
function versions(){
  const list=model.history;
  const fmt=new Intl.DateTimeFormat('cs-CZ',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Prague'});
  screen('editing',back(home),heading('Historie změn'),p('Vyberte starší verzi. Než ji vrátíte na web, můžete si ji prohlédnout.'),
    el('div','empty',el('h3','','Teď na webu'),p(list[0].popis+' · '+fmt.format(list[0].cas*1000))),
    ...list.slice(1).map(item=>row(item.popis,fmt.format(item.cas*1000),'history',async()=>{
      const content=await api('historie',{rev:item.cislo});
      const show=el('div','stack');
      const options=[['','Úvodní stránka'],['reference','Reference'],['kontakt','Kontakt'],...content.services.map(s=>[s.slug,s.name])];
      for(const [slug,name] of options)show.append(row(name,'Prohlédnout tuto stránku','eye',()=>preview({content,slug,goBack:versions,
        label:'Obnovení verze z '+fmt.format(item.cas*1000),confirm:'Na web se vrátí celá vybraná verze včetně kontaktů a fotek. Současná verze zůstane v historii.'})));
      screen('editing',back(versions),heading('Obnovit starší verzi'),p('Prohlédněte si libovolnou stránku. Zveřejněním se vrátí celý web do stavu z '+fmt.format(item.cas*1000)+'.'),show);
    })),
    list.length===1?fine('Až něco změníte, najdete tu předchozí verzi.'):null);
}
function contacts(){
  const s=edit('Kontaktní údaje',home),d=s.content;
  s.slug='kontakt';s.anchor='kontakt';s.homeAnchor='poptavka';
  s.form.append(p('Nový kontakt se propíše na všechny stránky i do poptávky.'),
    field(d,'phone','Telefon',{type:'tel',max:18,autocomplete:'tel',hint:'Můžete zadat i předvolbu +420.'}),
    field(d,'email','E-mail',{type:'email',max:160,autocomplete:'email'}),
    area(d.text,'contactNote','Text u kontaktu na úvodní stránce',650));
  s.prepare=()=>{
    const phone=d.phone.replace(/\s+/g,'').replace(/^(?:\+420|00420)/,'');
    if(!/^\d{9}$/.test(phone))throw issue('Zkontrolujte telefonní číslo. Po předvolbě má devět číslic.');
    d.phone=phone;
    s.confirm='Zkontrolujte, kam budou zákazníci volat a psát. '+phone.match(/.{3}/g).join(' ')+' · '+d.email;
  };
  draw(s);
}
function introForm(){
  const s=edit('Úvodní stránka',texts),t=s.content.text;
  s.form.append(field(t,'title','První řádek nadpisu',{max:60}),field(t,'highlight','Zvýrazněný řádek',{max:60}),
    area(t,'lead','Představení',650),field(t,'servicesTitle','Nadpis služeb',{max:135}),area(t,'servicesNote','Úvod ke službám',650));
  draw(s);
}
function seasonForm(){
  const s=edit('Péče během roku',texts),t=s.content.text;
  s.anchor='sezony';
  s.form.append(field(t,'seasonsTitle','Nadpis',{max:135}),area(t,'seasonsNote','Úvod',650));
  s.content.seasons.forEach((v,i)=>{
    const g=details(['Jaro','Léto','Podzim','Zima'][i],field(v,'title','Nadpis',{max:135}),area(v,'intro','Úvod'),lines(v,'points'),area(v,'work','S čím pomohu'));
    g.ontoggle=()=>{if(g.open)s.anchor=v.id};
    s.form.append(g);
  });
  draw(s);
}
function stepsForm(){
  const s=edit('Jak pracuji',texts);
  s.anchor='postup';
  s.form.append(field(s.content.text,'stepsTitle','Nadpis',{max:135}),pairFields(s.content.steps,['Krok','Popis'],{fixed:true}));
  draw(s);
}
function faqForm(){
  const s=edit('Časté dotazy',texts);s.anchor='dotazy';
  s.form.append(field(s.content.text,'faqTitle','Nadpis',{max:135}),pairFields(s.content.faq,['Otázka','Odpověď'],{min:1,add:'Přidat otázku'}));
  draw(s);
}
const shrink=file=>scalePhoto(file,issue);
function picker(obj,key,label,required=false){
  const fieldset=el('fieldset','',el('legend','',label));
  const input=el('input');input.type='file';input.accept='image/*';input.hidden=true;
  const choose=button('',()=>input.click(),'picker');
  const current=el('div','');
  function update(){
    choose.replaceChildren();current.replaceChildren();
    if(obj[key]){
      const img=el('img');img.alt=label;img.src=imagePath(obj[key]);
      choose.append(img,'Změnit fotku');
      current.append(button('Odebrat fotku',()=>{obj[key]='';dirty=true;update()},'quiet remove'));
    }else choose.append(icon('camera'),required?'Přidat fotku':'Vybrat fotku');
    choose.setAttribute('aria-label',choose.textContent+' – '+label);
  }
  input.onchange=()=>{
    const file=input.files[0];input.value='';if(!file)return;
    run(choose,async()=>{
      choose.textContent='Připravuji fotku…';
      try{
        const blob=await shrink(file);
        choose.textContent='Nahrávám…';
        const uploaded=await api('fotka',blob);
        obj[key]=uploaded.id;dirty=true;
      }finally{update()}
    });
  };
  update();fieldset.append(input,choose,current);return fieldset;
}
function jobForm(i){
  const add=i===undefined;
  const s=edit(add?'Přidat realizaci':'Upravit realizaci',jobs);
  const d=s.content;
  const item=add?{id:uid(12),place:'',service:d.services[0].id,description:'',alt:'',before:'',after:''}:d.jobs[i];
  if(add)d.jobs.unshift(item);
  s.slug='reference';s.anchor='prace-'+item.id;
  s.form.append(p('Stačí fotka hotové práce. Přidejte jen snímky, které smíte zveřejnit.'),
    el('div','fields photos',picker(item,'before','Před (nepovinné)'),picker(item,'after','Po realizaci',true)),
    choice(item,'service','Služba',d.services.map(v=>[v.id,v.name])),
    field(item,'place','Místo zakázky',{max:90,example:'Např. okolí Brna',hint:'Stačí obec nebo oblast, přesnou adresu vynechte.'}),
    area(item,'description','Co jste udělal?',800,'Pár vět o práci a výsledku…'),
    details('Popisek fotek (nepovinné)',field(item,'alt','Co je na fotce vidět?',{max:160,optional:true,hint:'Pomáhá lidem se zrakovým omezením. Když ho vynecháte, použije se název služby a místo.'})));
  if(!add)s.form.append(removeButton('Odebrat realizaci?',item.place,draft=>{
    draft.jobs.splice(i,1);
    return {slug:'reference',label:'Odebrání realizace – '+item.place,goBack:jobs};
  }));
  s.prepare=()=>{
    if(!item.after)throw issue('Doplňte prosím fotku po realizaci.');
    s.label=(add?'Nová realizace – ':'Úprava realizace – ')+item.place;
  };
  draw(s);
}
function serviceForm(i){
  const add=i===undefined;
  const s=edit(add?'Přidat službu':'Upravit službu',services);
  const d=s.content;
  const item=add?{id:'s-'+uid(6),name:'',slug:'',summary:'',points:[],intro:'',cta:'Poptat službu',
    theme:'realizace',cover:'',illustration:'',scope:'Co pro vás zařídím',tasks:[],process:'Jak pracuji',steps:[],
    price:'Co ovlivňuje cenu?',factors:'Cenu upřesním podle rozsahu práce a přístupu na pozemek.',
    closing:'Chcete se domluvit na práci?',brief:'Napište mi, kde máte zahradu a s čím potřebujete pomoct.',faq:[]}:d.services[i];
  if(add)d.services.push(item);
  const themes=[['realizace','Výsadba a zahrady'],['udrzba','Živé ploty a trávník'],['zelen','Řez a péče o zeleň'],['kaceni','Práce na stromech'],['ostatni','Dlažba a práce u domu']];
  const detail=details('Podrobný popis služby',
    field(item,'intro','Úvod stránky služby',{area:true,max:850,optional:add,hint:add?'Bez vyplnění použiju krátký popis.':''}),
    field(item,'scope','Nadpis rozsahu práce',{max:130}),
    pairFields(item.tasks,['Název práce','Podrobnosti'],{min:add?0:1,add:'Přidat podrobnosti'}));
  s.form.append(field(item,'name','Název služby',{max:62,example:'Např. Závlahové systémy'}),
    area(item,'summary','Krátký popis na hlavní stránce',650),lines(item,'points'),
    details('Fotografie a ikona',choice(item,'theme','Typ obrázků a ikony',themes),fine('Vlastní fotografie mají přednost před ilustračními.'),
      el('div','fields photos',picker(item,'cover','Úvodní fotka'),picker(item,'illustration','Druhá fotka'))),
    detail,
    details('Jak práce probíhá',field(item,'process','Nadpis postupu',{max:140}),pairFields(item.steps,['Krok','Popis'],{max:3,add:'Přidat krok'})),
    details('Cena a časté dotazy',field(item,'price','Nadpis k ceně',{max:140}),area(item,'factors','Co ovlivní cenu?',1100),
      pairFields(item.faq,['Otázka','Odpověď'],{add:'Přidat otázku'})),
    details('Tlačítko a poptávka',field(item,'cta','Text tlačítka',{max:65}),field(item,'closing','Nadpis závěru',{max:140}),area(item,'brief','Co má zákazník napsat?')));
  if(!add){
    const linked=d.jobs.filter(j=>j.service===item.id).length;
    if(linked)s.form.append(fine('Chcete službu odebrat? Nejdřív přiřaďte související realizace k jiné službě.'));
    else if(d.services.length>1)s.form.append(removeButton('Odebrat službu?',item.name+' zmizí i z nabídky a poptávky. Změnu ještě uvidíte v náhledu.',draft=>{
      draft.services.splice(i,1);return {slug:'',anchor:'sluzby',goBack:services,label:'Odebrání služby – '+item.name};
    }));
  }
  s.prepare=()=>{
    if(add){
      const slug=item.name.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,'-').slice(0,58).replace(/^-|-$/g,'');
      if(slug.length<2)throw issue('Napište delší název služby.');
      item.slug='sluzba-'+slug;
    }
    s.slug=item.slug;s.homeAnchor=item.id;s.label=(add?'Nová služba – ':'Úprava služby – ')+item.name;
  };
  draw(s);
}

load().catch(err=>{signedOut();report(err)});
