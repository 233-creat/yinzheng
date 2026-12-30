'use strict';
const W=Watermark, $=s=>document.getElementById(s);
let demo, builtin, issued, session, active='demo', last, showing=true, mode='base';
const bin=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const labels={base:'登记原图',patch:'局部改图',pixel:'改动一个像素',jpeg:'JPEG 压缩',fake:'改写署名',wrong:'错误公钥'};
function draw(canvas,img){
  canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.putImageData(new ImageData(img.data,img.width,img.height),0,0);return ctx;
}
const encode=(img,type='image/png',q=0.8)=>new Promise((resolve,reject)=>{
  const c=document.createElement('canvas');draw(c,img);
  c.toBlob(b=>b?resolve(b):reject(new Error('编码失败')),type,q);
});
function save(name,b){
  const link=document.createElement('a');
  const url=URL.createObjectURL(b);link.href=url;link.download=name;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function readImage(file){
  if(!file||file.size>20971520)throw Error('请提供不超过 20 MiB 的图片');
  const sig=new Uint8Array(await file.slice(0,8).arrayBuffer());
  if(!((sig[0]===255&&sig[1]===216&&sig[2]===255)||sig.join()==='137,80,78,71,13,10,26,10'))throw Error('仅支持 PNG 或 JPEG');
  const img=await createImageBitmap(file);
  try{
    const {width:w,height:h}=img;
    if(!W.frameOK(w,h))throw Error('图片超过 600 万像素，或单边超过 8192 像素');
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
    return ctx.getImageData(0,0,w,h);
  }finally{img.close()}
}
function reset(){
  last=null;
  for(const id of ['display','detail','notice'])$(id).hidden=true;
  $('fields').textContent='';$('detail').open=false;
}
function field(id,value,kind=''){const x=$(id);x.textContent=value;x.className=kind}
function run(fn){
  return async()=>{
    if(document.body.dataset.busy==='1')return;
    document.body.dataset.busy='1';document.querySelectorAll('button,input').forEach(b=>b.disabled=true);
    $('notice').hidden=true;
    try{
      if(!window.crypto?.subtle)throw Error('请用新版 Chrome 或 Edge 打开本地 HTML 文件，或使用 localhost。');
      await fn();
    }catch(e){reset();field('notice',e.message||'操作失败');$('notice').hidden=false}
    finally{document.body.dataset.busy='0';document.querySelectorAll('button,input').forEach(b=>b.disabled=false)}
  };
}
function paint(){
  const {img,r,label}=last,ctx=draw($('view'),img);
  if(r&&showing)W.overlay(ctx,r);
  field('imageLabel',label+(r?.changed.length&&showing?'　红框内有差异':''));
  field('imageSize',img.width+' × '+img.height+' px');field('toggle',showing?'隐藏标记':'显示标记');
}
async function inspect(img,s,key,label){
  reset();showing=true;let r;
  try{r=await W.verify(img,s,key)}
  catch(e){
    last={img,label};paint();$('display').hidden=false;
    field('headline','已停止核验','bad');field('explain',e.message);
    field('signature',e.message.includes('尺寸不符')?'通过':e.message.includes('验签失败')?'未通过':'未确认','bad');
    for(const name of ['match','count','rate','who'])field(name,'—');
    $('exports').hidden=true;return;
  }
  last={img,r,label};paint();$('display').hidden=false;$('exports').hidden=false;$('detail').hidden=false;
  const n=r.changed.length,k=r.total,ratio=n/k;
  field('headline',n?'发现 '+n+' 个差异块':r.matched?'图像与登记记录一致':'像素一致，编号需复核',n||!r.matched?'bad':'ok');
  field('explain',!n?'全部图像块均与签名清单一致。':ratio>.8?'变化遍及全图，可能经过重新编码。请结合文件来源判断。':'红框圈出像素发生变化的 32 × 32 块，边缘按实际尺寸计算。');
  field('signature','通过','ok');field('match',r.matched?'匹配 · 0 位错误':r.errors+' 位错误，'+r.ties+' 位平票',r.matched?'ok':'bad');
  field('count',n+' / '+k,n?'bad':'ok');field('rate',(ratio*100).toFixed(2)+'%');field('who',r.author);
  $('toggle').hidden=$('saveMap').hidden=!n;
  field('fields',[
    '作品　'+r.title,'登记时间（设备时钟）　'+r.created,'登记编号　'+r.id,'提取编号　'+r.recovered,
    '公钥 SHA-256　'+r.keyId,'差异块左上角 (x, y) 及宽高，原点在左上角',
    ...r.changed.slice(0,100).map(b=>'('+b.x+', '+b.y+')　'+b.w+' × '+b.h),
    n>100?'仅显示前 100 块。完整坐标请导出结果。':''
  ].join('\n'));
}
async function experiment(next){
  mode=next;
  for(const b of document.querySelectorAll('[data-mode]'))b.classList.toggle('on',b.dataset.mode===mode);
  if(!builtin){
    const marked=await readImage(new Blob([bin(fixture.png)],{type:'image/png'}));
    builtin={marked,spki:bin(fixture.spki),json:fixture.json};demo=demo||builtin;
  }
  $('restoreLine').hidden=demo===builtin||active!=='demo';
  let {marked:img,spki:key,json:s}=demo;
  if(mode==='patch'||mode==='pixel')img=W.edit(img,mode);
  if(mode==='jpeg')img=await readImage(await encode(img,'image/jpeg',.8));
  if(mode==='fake'){const obj=JSON.parse(s);obj.manifest.author=obj.manifest.author==='替换署名'?'修改署名':'替换署名';s=JSON.stringify(obj)}
  if(mode==='wrong')key=await W.pub(await W.generate());
  await inspect(img,s,key,(demo===builtin?'内置样例':'个人作品')+'　/　'+labels[mode]);
}
async function select(tab){
  active=tab;reset();
  Object.entries({demo:'lab',reg:'register',audit:'validate'}).forEach(([k,id])=>{
    $(k).classList.toggle('on',tab===k);$(id).hidden=tab!==k;
  });
  $('restoreLine').hidden=true;
  if(tab==='demo')return experiment('base');
  if(tab==='reg'&&issued)await inspect(issued.marked,issued.json,issued.spki,'登记图自检');
}
for(const k of ['demo','reg','audit'])$(k).onclick=run(()=>select(k));
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=run(()=>experiment(b.dataset.mode));
$('restore').onclick=run(async()=>{demo=builtin;await experiment('base')});
$('tryOwn').onclick=run(async()=>{demo=issued;await select('demo')});
for(const k of ['author','title','input'])$(k).oninput=()=>{issued=null;$('signed').hidden=true;reset()};
$('sign').onclick=run(async()=>{
  reset();$('signed').hidden=true;issued=null;
  const img=await readImage($('input').files[0]);session??=await W.generate();
  const data=await W.issue(img,$('author').value.trim(),$('title').value.trim(),session);
  data.png=await encode(data.marked);
  const test=await W.verify(await readImage(data.png),data.json,data.spki);
  if(test.changed.length||!test.matched)throw Error('PNG 回读失败，请检查图片色彩空间');
  issued=data;
  field('quality','已完成 PNG 回读自检　PSNR '+data.psnr.toFixed(2)+' dB');
  field('finger','公钥 SHA-256　'+data.manifest.keyId);$('signed').hidden=false;
  await inspect(data.marked,data.json,data.spki,'登记图自检');
});
$('savePng').onclick=()=>save(issued.manifest.id+'.png',issued.png);
$('saveJson').onclick=()=>save(issued.manifest.id+'.json',new Blob([issued.json],{type:'application/json'}));
$('saveKey').onclick=()=>save(issued.manifest.keyId.slice(0,16)+'.spki',new Blob([issued.spki],{type:'application/octet-stream'}));
for(const id of ['target','record'])$(id).onchange=reset;
$('key').onchange=run(async()=>{
  reset();field('keyID','');const file=$('key').files[0];if(!file||file.size!==91)throw Error('请选择导出的 SPKI 公钥');
  field('keyID','当前公钥 SHA-256　'+await W.digest(await file.arrayBuffer()));
});
$('check').onclick=run(async()=>{
  reset();const f=$('record').files[0],pk=$('key').files[0];
  if(!f||f.size>1600000||!pk||pk.size!==91)throw Error('请检查签名清单与公钥文件');
  await inspect(await readImage($('target').files[0]),await f.text(),new Uint8Array(await pk.arrayBuffer()),'独立核验');
});
$('toggle').onclick=()=>{showing=!showing;paint()};
$('saveMap').onclick=run(async()=>{
  const c=document.createElement('canvas');W.overlay(draw(c,last.img),last.r);
  c.toBlob(b=>b&&save('map.png',b));
});
$('saveReport').onclick=()=>save('result.json',new Blob([JSON.stringify(last.r,null,2)],{type:'application/json'}));
run(()=>select('demo'))();
