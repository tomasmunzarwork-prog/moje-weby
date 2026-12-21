// Fotku přepočítáme v zařízení. Do úložiště odejde jen zmenšený snímek bez původních metadat.
export async function shrink(file,issue,limit=540000){
  if(file.size>30000000 || !/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type))throw issue('Vyberte fotku JPG, PNG nebo WebP do 30 MB.');
  const url=URL.createObjectURL(file),img=new Image();
  try{
    img.src=url;
    try{await img.decode()}catch{throw issue('Tuto fotku telefon nepřečetl. Zkuste ji uložit jako JPG.')}
    if(img.naturalWidth*img.naturalHeight>65000000)throw issue('Fotka je příliš velká. Vyberte prosím menší.');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
    const light=limit<=140000;
    for(const edge of light?[1000,800,640,480]:[1520,1200,900,720]){
      const scale=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);
      if(canvas.width<24 || canvas.height<24)throw issue('Fotka je příliš malá. Vyberte jinou.');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const photo=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',light?.74:.84));
      if(photo&&photo.size<=limit)return cleanJPEG(new Uint8Array(await photo.arrayBuffer()));
    }
    throw issue('Zkuste prosím menší fotografii.');
  }finally{URL.revokeObjectURL(url)}
}
function cleanJPEG(data){
  const parts=[data.slice(0,2)];
  let i=2;
  while(i+4<data.length && data[i]===255){
    const type=data[i+1];
    if(type===218)break;
    const end=i+2+256*data[i+2]+data[i+3];
    if(end<=i+2||end>data.length)throw issue('Poškozený obrázek.');
    if(type<224 || type>239 && type!==254)parts.push(data.slice(i,end));
    i=end;
  }
  parts.push(data.slice(i));
  return new Blob(parts,{type:'image/jpeg'});
}
