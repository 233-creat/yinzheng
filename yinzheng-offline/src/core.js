/* 印证 v1. Browser + Node Web Crypto. No network, no storage, no secret in code. */
'use strict';
const Watermark = (() => {
  const enc = new TextEncoder(), utf = x => enc.encode(x);
  const hex = x => Array.from(new Uint8Array(x), b=>b.toString(16).padStart(2,'0')).join('');
  const bytes = x => Uint8Array.from(x.match(/../g), pair=>parseInt(pair,16));
  const digest = async x => hex(await crypto.subtle.digest('SHA-256', x));
  const fail = msg => {throw new Error(msg)};
  const curve={name:'ECDSA',namedCurve:'P-256'}, alg={name:'ECDSA',hash:'SHA-256'};
  const generate = ()=>crypto.subtle.generateKey(curve, false, ['sign','verify']);
  const pub = async keys => new Uint8Array(await crypto.subtle.exportKey('spki',keys.publicKey));
  const validText = x=>typeof x==='string' && x.trim()!=='' && x.length<=48 &&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(x);
  const frameOK = (w,h)=>Number.isInteger(w)&&Number.isInteger(h)&&w>=1&&h>=1&&w<=8192&&h<=8192&&w*h<=6000000;
  // 每个 8 × 8 块仅计算两个正交 DCT 基向量之差，避免完整的二维变换。
  const c=(i,u)=>0.5*Math.cos((2*i+1)*u*Math.PI/16);
  const basis=Float64Array.from({length:64},(_,i)=>{
    const x=i%8, y=i>>3;
    return c(x,2)*c(y,3)-c(x,3)*c(y,2);
  });
  function transform(img, id=null, step=28) {
    const {width:w,height:h}=img, data=id?img.data.slice():img.data;
    const votes=new Int32Array(128);
    let k=0;
    for(let y=0;y+7<h;y+=8) for(let x=0;x+7<w;x+=8,k++){
      let d=0;
      for(let j=0;j<64;j++){
        const i=((y+(j>>3))*w+x+(j&7))*4;
        d+=basis[j]*(0.299*data[i]+0.587*data[i+1]+0.114*data[i+2]);
      }
      // 每 128 块写一轮。轮次偏移让相邻重复落在不同的列。
      const t=(k*73+19*Math.floor(k/128))%128;
      if(id){
        const bit=(id[t>>3]>>(7-(t&7)))&1;
        const q=2*Math.round((d/step-bit)/2)+bit;
        const delta=(q*step-d)/2;
        for(let j=0;j<64;j++){
          const i=((y+(j>>3))*w+x+(j&7))*4, v=basis[j]*delta;
          for(let ch=0;ch<3;ch++) data[i+ch]+=v; // Uint8ClampedArray
        }
      } else {
        votes[t]+=(Math.round(d/step)&1)?1:-1;
      }
    }
    if(id) return {width:w,height:h,data};
    const recovered=new Uint8Array(16);
    votes.forEach((v,t)=>{if(v>0)recovered[t>>3]|=1<<(7-(t&7))});
    return {id:hex(recovered),ties:votes.filter(v=>v===0).length};
  }
  function distance(a,b){
    let n=0;
    for(let i=0;i<32;i++){
      let v=parseInt(a[i],16)^parseInt(b[i],16);
      while(v){n++;v&=v-1}
    }
    return n;
  }
  function psnr(a,b){
    let sum=0;
    for(let i=0;i<a.data.length;i++) if(i%4!==3)sum+=(a.data[i]-b.data[i])**2;
    return 10*Math.log10(255**2*a.width*a.height*3/sum);
  }
  // 固定顺序记录每个块的 SHA-256。前缀包含域标识、作品号及大端位置和尺寸。
  async function hashes(img,id){
    const {width:w,height:h,data}=img, table=[], group=[];
    for(let y=0;y<h;y+=32) for(let x=0;x<w;x+=32){
      const dx=Math.min(32,w-x),dy=Math.min(32,h-y);
      const raw=new Uint8Array(44+4*dx*dy), view=new DataView(raw.buffer);
      raw.set(utf('YZ01'));raw.set(bytes(id),4);
      [w,h,x,y,dx,dy].forEach((v,j)=>view.setUint32(20+4*j,v,false));
      for(let j=0;j<dy;j++){
        const i=((y+j)*w+x)*4;
        raw.set(data.subarray(i,i+dx*4),44+j*dx*4);
      }
      group.push(digest(raw));
      if(group.length===96){table.push(...await Promise.all(group));group.length=0}
    }
    return table.concat(await Promise.all(group));
  }
  const packet = m => utf('YZ-MANIFEST-v1\n'+JSON.stringify(m));
  function parse(s){
    if(typeof s!=='string'||s.length>1600000)fail('清单过大或缺失');
    let doc;
    try{doc=JSON.parse(s)}catch{fail('无法解析清单，请选择导出的 JSON 文件')}
    // 严格要求程序输出的紧凑 JSON，拒绝重复字段、额外字段与非规范编码。
    if(!doc||Object.keys(doc).join()!=='manifest,signature'||s.trim()!==JSON.stringify(doc))fail('清单格式不符合版本约定');
    const m=doc.manifest;
    if(!m||Object.keys(m).join()!=='version,id,author,title,created,width,height,block,step,keyId,hashes'||
      m.version!=='YZ1'||!validText(m.author)||!validText(m.title)||!frameOK(m.width,m.height)||
      typeof m.created!=='string'||m.created.length!==24||!Number.isFinite(Date.parse(m.created))||
      m.block!==32||m.step!==28||!Array.isArray(m.hashes)||m.hashes.length!==Math.ceil(m.width/32)*Math.ceil(m.height/32)||
      ![[m.id,32],[doc.signature,128],[m.keyId,64],...m.hashes.map(x=>[x,64])].every(
        ([v,n])=>typeof v==='string'&&v.length===n&&/^[0-9a-f]+$/.test(v)))fail('清单字段或长度无效');
    return doc;
  }
  async function issue(input,author,title,keys,id=crypto.getRandomValues(new Uint8Array(16))){
    const {width,height,data}=input;
    if(!validText(author)||!validText(title))fail('请填写署名和作品名称，每项不超过 48 个字符');
    if(!frameOK(width,height)||Math.floor(width/8)*Math.floor(height/8)<640)fail('至少需要 640 个完整的 8 × 8 块，请改用更大图片');
    if(!(data instanceof Uint8ClampedArray)||data.length!==width*height*4||id.length!==16)fail('图像或编号格式错误');
    for(let i=3;i<data.length;i+=4)if(data[i]!==255)fail('含透明像素。请先合成到不透明背景再登记');
    const marked=transform(input,id);
    const check=transform(marked);
    if(check.id!==hex(id)||check.ties)fail('水印回读不稳定，请换用曝光正常、纹理较丰富的照片');
    const spki=await pub(keys);
    const manifest={version:'YZ1',id:hex(id),author,title,created:new Date().toISOString(),
      width,height,block:32,step:28,keyId:await digest(spki),hashes:await hashes(marked,hex(id))};
    const signature=hex(await crypto.subtle.sign(alg,keys.privateKey,packet(manifest)));
    return {marked,spki,json:JSON.stringify({manifest,signature}),manifest,psnr:psnr(input,marked)};
  }
  async function verify(img,s,spki){
    const {manifest:m,signature}=parse(s);
    if(await digest(spki)!==m.keyId)fail('公钥指纹不匹配，已停止核验');
    const key=await crypto.subtle.importKey('spki',spki,curve,false,['verify']);
    const ok=await crypto.subtle.verify(alg,key,bytes(signature),packet(m));
    if(!ok)fail('清单验签失败，已停止定位');
    if(m.width!==img.width||m.height!==img.height)fail('清单签名有效，但图像尺寸不符，无法对齐定位');
    const obs=transform(img), errors=distance(m.id,obs.id), list=await hashes(img,m.id), changed=[];
    list.forEach((v,i)=>{if(v!==m.hashes[i]){
      const x=(i%Math.ceil(m.width/32))*32,y=Math.floor(i/Math.ceil(m.width/32))*32;
      changed.push({x,y,w:Math.min(m.width-x,32),h:Math.min(m.height-y,32)});
    }});
    return {validSignature:true,author:m.author,title:m.title,id:m.id,created:m.created,keyId:m.keyId,
      recovered:obs.id,errors,ties:obs.ties,matched:!errors&&!obs.ties,
      width:m.width,height:m.height,total:list.length,changed};
  }
  // 两个确定性实验，每次都从同一份已登记图像开始。
  function edit(img,mode='patch'){
    const {width:w,height:h}=img, data=img.data.slice();
    if(mode==='pixel')data[data.length-4]^=1;
    if(mode==='patch'){
      const x0=Math.floor(w/64)*32-32,y0=Math.floor(h/64)*32-32;
      for(let y=Math.max(0,y0);y<Math.min(h,y0+64);y++)
        for(let x=Math.max(0,x0);x<Math.min(w,x0+96);x++)
          for(let c=0;c<3;c++)data[(y*w+x)*4+c]^=255;
    }
    return {width:w,height:h,data};
  }
  function overlay(ctx,res){
    for(const {x,y,w,h} of res.changed){
      ctx.fillStyle='rgba(255,56,45,.35)';ctx.fillRect(x,y,w,h);
      ctx.lineWidth=2;ctx.strokeStyle='#ff422d';ctx.strokeRect(x+1,y+1,w-2,h-2);
    }
  }
  return {generate,pub,digest,frameOK,transform,distance,psnr,issue,verify,edit,overlay,bytes};
})();
if(typeof module!=='undefined')module.exports=Watermark;
