// HTML 内联脚本集成测试。模拟 DOM 事件及图片编解码，不测试浏览器布局。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),C=require('@napi-rs/canvas');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const ids={},modes=[],make=()=>({classList:{toggle(){}},dataset:{},hidden:false,files:[],value:''});
for(const [,id] of html.matchAll(/ id="([^"]+)"/g))ids[id]=make();
for(const [,m] of html.matchAll(/data-mode="([^"]+)"/g))modes.push({...make(),dataset:{mode:m}});
function create(){
  const c=C.createCanvas(1,1);
  c.toBlob=(fn,t,q)=>fn(new Blob([c.toBuffer(t,Math.round(100*(q||.8)))],{type:t}));
  return c;
}
const downloads=[],urls=new Map();ids.view=create();
const document={body:{...make(),append(){}},getElementById:x=>ids[x],querySelectorAll:q=>q==='[data-mode]'?modes:[],
createElement:t=>t==='canvas'?create():{click(){downloads.push(urls.get(this.href))},remove(){}}};
const scope=vm.createContext({document,crypto,window:{crypto},ImageData:C.ImageData,console,atob,TextEncoder,Uint8Array,
Uint8ClampedArray,Blob,URL:{createObjectURL(x){urls.set(urls.size,x);return urls.size-1},revokeObjectURL(){}},setTimeout(){},
async createImageBitmap(b){const i=await C.loadImage(Buffer.from(await b.arrayBuffer()));i.close=()=>{};return i}});
const file=f=>new Blob([fs.readFileSync(path.join(root,f))]);
(async()=>{
  for(const [,js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))await vm.runInContext(js,scope);
  const expect=(id,txt)=>{assert.equal(ids[id].textContent,txt,JSON.stringify([id,txt,ids[id].textContent,ids.notice.textContent]))};
  expect('count','0 / 280');
  for(const [i,n] of [[1,'6 / 280'],[2,'1 / 280'],[3,'280 / 280'],[4,'—'],[5,'—'],[0,'0 / 280']]){
    await modes[i].onclick();expect('count',n);if(i===1){ids.toggle.onclick();expect('toggle','显示标记');ids.toggle.onclick();expect('toggle','隐藏标记')}
    if(i===4)expect('signature','未通过');if(i===5)expect('signature','未确认');
  }
  await ids.reg.onclick();ids.input.files=[file('samples/flower.jpg')];ids.author.value='测试用署名';ids.title.value='花';
  await ids.sign.onclick();expect('who','测试用署名');expect('count','0 / 280');
  for(const key of ['savePng','saveJson','saveKey'])ids[key].onclick();
  assert.equal(downloads.length,3);
  await ids.tryOwn.onclick();await modes[1].onclick();expect('count','6 / 280');
  await ids.restore.onclick();expect('who','课程演示（非原作者）');
  await ids.audit.onclick();
  for(const [i,name] of ['target','record','key'].entries())ids[name].files=[downloads[i]];
  await ids.key.onchange();await ids.check.onclick();expect('count','0 / 280');expect('who','测试用署名');
  ids.key.files=[file('results/wrong.spki')];await ids.check.onclick();expect('headline','已停止核验');assert(ids.exports.hidden);
  console.log('PASS: embedded HTML scripts, demo, toggle, register, download, re-import, verify, reject.');
})().catch(e=>{console.error(e);process.exitCode=1});
