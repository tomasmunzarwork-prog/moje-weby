// Pusťte z této složky příkazem node --test overit.test.mjs.
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initial, validate, renderSite, Problem, photos} from './obsah.mjs';
import {configured, sendNotification} from './posta.mjs';
import {contact} from './spojeni.mjs';
import {today,validDate,requestedDate,dateValue} from './termin.mjs';

const read = file=>readFileSync(new URL('../../zahrada-na-miru/'+file,import.meta.url),'utf8');
const home=read('index.html');
const base=initial(home);
test('Obě stránky nabízejí přímou poptávku včetně fotek',()=>{
  for(const s of [home,read('kontakt/index.html')]){
    assert.match(s,/id="formular" method="post"/);
    assert.match(s,/<input name="termin" type="date"[^>]*>/);
    assert.doesNotMatch(s,/<input name="termin"[^>]*required/);
    assert.match(s,/type="file"[^>]+multiple/);
    assert.match(s,/Odeslat poptávku/);
    assert.doesNotMatch(s,/Připravit e-mail/);
  }
});
test('Termín se řídí českým dnem a musí být skutečným datem',()=>{
  assert.equal(today(new Date('2026-12-31T23:10:00Z')),'2027-01-01');
  assert.equal(today(new Date('2027-06-30T22:15:00Z')),'2027-07-01');
  for(const date of ['2027-01-01','2028-02-29'])assert.ok(validDate(date,'2027-01-01'));
  for(const date of ['2026-12-31','2027-02-29','2027-04-31','2027-13-01','01.01.2027','2027-01-01T10:00',null,{}]){
    assert.equal(validDate(date,'2027-01-01'),false);
  }
  assert.equal(requestedDate('2028-02-29'),'29. 2. 2028');
  assert.equal(requestedDate(null),'dohodou');
  for(const entry of ['9.4.2027','09. 04. 2027','2027-04-09'])assert.equal(dateValue(entry),'2027-04-09');
  assert.equal(dateValue(''),'');
  assert.equal(validDate(dateValue('31. 4. 2027'),'2027-01-01'),false);
});
test('Kontaktem může být e-mail nebo telefon',()=>{
  assert.deepEqual(contact('00420 123 456 789'),{phone:'+420123456789'});
  assert.deepEqual(contact('a+b@example.org'),{email:'a+b@example.org'});
  for(const s of ['123','bez kontaktu','a@example.org\nBcc: b@example.org','a@example.org, b@example.org'])assert.equal(contact(s),null);
});
test('E-mail má pevného příjemce a soukromý odkaz. Bez nastavení zůstane v administraci.',async t=>{
  assert.equal(configured({}),false);
  const env={RESEND_API_KEY:'test',POPTAVKY_OD:'web@example.org'};
  assert.ok(configured(env));
  const item={id:crypto.randomUUID(),sluzba:'Údržba',obec:'Obec',jmeno:'Test',spojeni:'a@example.org',popis:'Posekat.',pocet:2};
  const stub=t.mock.method(globalThis,'fetch',async()=>Response.json({id:'local'}));
  assert.equal(await sendNotification(env,{...item,termin:'2027-04-09'},'https://example.org'),true);
  const [url,options]=stub.mock.calls[0].arguments;
  assert.equal(url,'https://api.resend.com/emails');
  const msg=JSON.parse(options.body);
  assert.deepEqual(msg.to,[base.email]);
  assert.equal(msg.reply_to,item.spojeni);
  assert.ok(msg.text.includes('Požadovaný termín: 9. 4. 2027'));
  assert.ok(msg.text.includes('/admin/#poptavka='+item.id));
  assert.ok(!msg.attachments&&!msg.html);
  assert.equal(options.headers['Idempotency-Key'],'zahrada/'+item.id);
  stub.mock.mockImplementation(async()=>new Response(null,{status:503}));
  assert.equal(await sendNotification(env,{...item,spojeni:'123456789'},'https://example.org'),false);
  const second=JSON.parse(stub.mock.calls[1].arguments[1].body);
  assert.ok(!second.reply_to);
  assert.ok(second.text.includes('Požadovaný termín: dohodou'));
});
const render=d=>renderSite(home,base,validate(d,base));
const page=(site,slug)=>site.html(site.pages.find(p=>p.slug===slug));
test('Výchozí web je shodný s původní statickou verzí',()=>{
  const site=render(base);
  for(const p of site.pages)assert.equal(site.html(p),read((p.slug?p.slug+'/':'')+'index.html'));
  assert.equal(site.html(site.notFound),read('404.html'));
  assert.equal(site.sitemap,read('sitemap.xml'));
});
test('Fotky i zvětšené náhledy fungují v prohlížečích bez AVIF',()=>{
  const site=render(base);
  for(const p of site.pages){
    const html=site.html(p);
    assert.doesNotMatch(html,/<(?:img|a)\b[^>]*\b(?:src|href)="[^"]*\.avif"/i,p.slug);
    for(const [source] of html.matchAll(/<source\b[^>]*\.avif[^>]*>/gi)){
      assert.match(source,/type="image\/avif"/,p.slug);
    }
  }
});
test('Kontaktní údaje jsou jednotné v hlavičce, formuláři a strukturovaných datech',()=>{
  const site=render({...base,phone:'123456789',email:'kontakt@example.org'});
  for(const p of site.pages){
    const html=site.html(p);
    assert.ok(html.includes('href="tel:+420123456789"'));
    assert.ok(html.includes('kontakt@example.org'));
    assert.ok(!html.includes(base.email));
  }
});
test('Správce upravuje pouze text a ověřené identifikátory',()=>{
  for(const update of [
    d=>{d.email='text bez zavináče'}, d=>{d.text.lead='<strong>Nadpis</strong>'},
    d=>{d.services[0].slug='../stranka'}, d=>{d.services[0].id='neexistuje'},
    d=>{d.services[0].cover='https://example.org/fotka'}, d=>{d.services[0].name=''},
    d=>{d.services.push(d.services[0])}, d=>{d.phone='123'}
  ]){
    const copy=structuredClone(base);
    update(copy);assert.throws(()=>validate(copy,base),Problem);
  }
  const d=structuredClone(base);
  d.services[0].name='Trávník & "záhon"';d.services[0].heading='mimo povolená pole';
  const site=render(d);
  assert.match(page(site,''),/Trávník &amp; &quot;záhon&quot;/);
  assert.doesNotMatch(page(site,d.services[0].slug),/mimo povolená pole/);
});
test('Po odebrání služby nezůstává v nabídce, mapě ani v souvisejících odkazech',()=>{
  const data=structuredClone(base);
  const old=data.services.shift();
  const site=render(data);
  assert.ok(!site.sitemap.includes('/'+old.slug+'/'));
  for(const p of site.pages)assert.ok(!site.html(p).includes('href="/'+old.slug+'/'));
});
test('Zachování fotografií v historii a správná vazba na službu',()=>{
  const data=structuredClone(base),id='f'.repeat(64);
  data.jobs=[{id:'a'.repeat(24),service:data.services[0].id,place:'Místo',description:'Popis',before:'',after:id,alt:''}];
  assert.deepEqual(photos(data),[id]);
  assert.match(page(render(data),'reference'),/id="prace-/);
  data.services.shift();
  assert.throws(()=>validate(data,base),Problem);
});
