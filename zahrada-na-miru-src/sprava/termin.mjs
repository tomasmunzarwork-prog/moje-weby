// Kalendářní den v Česku, i když je zákazník v jiném časovém pásmu.
export function today(date=new Date()){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague'}).format(date);
}

// Prohlížeč bez kalendáře zobrazí místo data obyčejné textové pole.
export function dateValue(text){
  const value=text.trim();
  const parts=/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(value);
  return parts?parts[3]+'-'+parts[2].padStart(2,'0')+'-'+parts[1].padStart(2,'0'):value;
}

export function validDate(value,min=today()){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<min)return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

export function requestedDate(value){
  if(!value)return 'dohodou';
  const [year,month,day]=value.split('-');
  return Number(day)+'. '+Number(month)+'. '+year;
}
