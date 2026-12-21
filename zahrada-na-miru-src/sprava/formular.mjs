import {shrink} from './fotka.mjs';
import {contact} from './spojeni.mjs';
import {today,dateValue,validDate} from './termin.mjs';
const form=document.querySelector('#formular');
const {sluzba,obec,popis,termin,jmeno,spojeni}=form.elements;
const file=form.querySelector('#fotky'),add=form.querySelector('#priloz'),list=form.querySelector('#snimky');
const submit=form.querySelector('[type=submit]'), feedback=form.querySelector('[role=status]');
const photos=[];
const lite=document.documentElement.classList.contains('lite');
let busy=false,id=null;
const defaultHint=popis.placeholder;
function checkDate(){
  const value=dateValue(termin.value);
  termin.setCustomValidity(!value||validDate(value,termin.min)?'':
    'Zadejte platné datum od dneška ve tvaru den. měsíc. rok, nebo pole nechte prázdné.');
}
if(termin){
  const updateMin=()=>{termin.min=today()};
  updateMin();
  termin.addEventListener('focus',updateMin);
  if(termin.type!=='date'){
    termin.placeholder='DD. MM. RRRR';
    termin.maxLength=14;
    termin.addEventListener('input',checkDate);
  }
}
form.hidden=false;
function invalidateDraft(){
  id=null;
  feedback.textContent='';
  popis.placeholder=sluzba.selectedOptions[0]?.dataset.hint||defaultHint;
}
const requested = new URLSearchParams(location.search).get("sluzba");
if (requested && [...sluzba.options].some(option => option.value === requested)) {
  sluzba.value = requested;
  invalidateDraft();
}
form.addEventListener("input", invalidateDraft);
sluzba.addEventListener("change", invalidateDraft);
for (const link of document.querySelectorAll("[data-service]")) {
  link.addEventListener("click", () => {
    sluzba.value = link.dataset.service;
    invalidateDraft();
  });
}

function status(text,error=false){
  feedback.classList.toggle('error',error);
  feedback.textContent=text;
}
function lock(on){
  busy=on;
  form.setAttribute('aria-busy',String(on));
  for(const field of form.elements)field.disabled=on;
  add.disabled=on||photos.length===3;
}
function redraw(){
  list.replaceChildren();
  photos.forEach(({url},i)=>{
    const b=document.createElement('button'),img=new Image();
    b.type='button'; b.setAttribute('aria-label','Odebrat fotku '+(i+1));
    img.alt='';img.src=url;b.append(img,'Odebrat');
    b.onclick=()=>{
      URL.revokeObjectURL(url);photos.splice(i,1);invalidateDraft();redraw();
    };
    list.append(b);
  });
  add.disabled=photos.length===3;
}
add.onclick=()=>file.click();
file.onchange=async()=>{
  const files=[...file.files];file.value='';
  if(busy||!files.length)return;
  if(photos.length+files.length>3)return status('Přiložte nejvýše tři fotografie.',true);
  lock(true);
  try{
    for(const f of files){
      status('Zmenšuji fotky…');
      const blob=await shrink(f,msg=>({msg}),lite?140000:280000);
      photos.push({blob,url:URL.createObjectURL(blob)});
    }
    status('Fotky jsou připravené k odeslání.');
  }catch(e){status(e.msg||'Fotku se nepodařilo načíst. Zkuste jiný snímek.',true)}
  finally{lock(false);redraw()}
};
for(const field of [obec,popis,jmeno,spojeni])field.oninput=()=>field.setCustomValidity('');
form.onsubmit=async event=>{
  event.preventDefault();
  if(busy)return;
  if(termin?.value){
    termin.min=today();
    if(termin.type!=='date')checkDate();
    if(!termin.reportValidity())return;
  }
  for(const field of [obec,popis,jmeno,spojeni]){
    field.setCustomValidity(!field.value.trim()?'Vyplňte prosím toto pole.':
      field===spojeni&&!contact(field.value)?'Zadejte platný telefon nebo e-mail.':'');
    if(!field.reportValidity())return;
  }
  const data=new FormData(form);
  if(termin && termin.type!=='date')data.set('termin',dateValue(termin.value));
  id??=crypto.randomUUID();data.set('id',id);
  for(const photo of photos)data.append('foto',photo.blob,'zahrada.jpg');
  lock(true);status('Odesílám poptávku…');
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),photos.length?120000:45000);
  try{
    const response=await fetch('/api/poptavka',{method:'POST',headers:{'X-Zahrada':'1'},body:data,
      credentials:'omit',signal:controller.signal,redirect:'error'});
    const result=await response.json();
    if(!response.ok||!result.ok)throw {msg:result.error};
    for(const photo of photos)URL.revokeObjectURL(photo.url);
    form.reset();form.replaceChildren(feedback);
    status('Děkuji, poptávku jsem obdržel. Ozvu se vám na uvedený kontakt.');
    feedback.focus();
  }catch(e){
    lock(false);status(e.msg||'Odeslání se nepodařilo potvrdit. Zkuste to znovu nebo mi zavolejte.',true);
    feedback.focus();
  }finally{clearTimeout(timeout)}
};
