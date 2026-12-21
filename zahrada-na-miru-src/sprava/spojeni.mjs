export function contact(value){
  if(typeof value!=='string'||value.length>160)return null;
  const text=value.trim(),phone=text.replace(/[ ()-]/g,'');
  if(/^(?:\+|00)?[0-9]{9,15}$/.test(phone))return {phone:phone.replace(/^00/,'+')};
  if(/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i.test(text))return {email:text};
  return null;
}
