'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const C=require('@napi-rs/canvas'), W=require('../src/core.js');
const dir=path.join(__dirname,'..');
const out=path.join(dir,process.argv.includes('--fixtures')?'results':'retest');
fs.mkdirSync(out,{recursive:true});
const save=(name,data)=>fs.writeFileSync(path.join(out,name),data);
const canvas = a=>{
  const c=C.createCanvas(a.width,a.height);
  c.getContext('2d').putImageData(new C.ImageData(a.data,a.width,a.height),0,0);
  return c;
};
async function decode(b){
  const img=await C.loadImage(b);
  const {width:w,height:h}=img, ctx=C.createCanvas(w,h).getContext('2d');
  ctx.drawImage(img,0,0);return ctx.getImageData(0,0,w,h);
}
const png=im=>canvas(im).toBuffer('image/png');
const jpg=(im,q)=>canvas(im).toBuffer('image/jpeg',q);
const fixed='132f9d074a66f18533de970c6f8b10a2';
(async()=>{
  let checks=0;
  const key=await W.generate(), other=await W.pub(await W.generate());
  const rows=['sample,case,expected_blocks,changed_blocks,total_blocks,bit_errors,ties,psnr_dB'];
  const f=['sample,step,psnr_dB,jpeg_quality,bit_errors,ties'];
  for(const name of ['china','flower']){
    const img=await decode(path.join(dir,'samples',name+'.jpg'));
    const {marked,spki,json,psnr}=await W.issue(img,'课程演示（非原作者）',name,key,W.bytes(fixed));
    assert.equal(key.privateKey.extractable,false);checks++;
    const result=async (mode,im,n)=>{
      const r=await W.verify(im,json,spki);
      if(n!==null){assert.equal(r.changed.length,n);checks++}
      if(mode==='pixel'){assert.deepEqual(r.changed,[{x:608,y:416,w:32,h:11}]);checks++}
      if(mode==='patch'){
        const expected=[160,192].flatMap(y=>[288,320,352].map(x=>({x,y,w:32,h:32})));
        assert.deepEqual(r.changed,expected);checks++;
      }
      if(['png','patch','pixel'].includes(mode)){assert.equal(r.matched,true);checks++}
      rows.push([name,mode,n??'NA',r.changed.length,r.total,r.errors,r.ties,psnr.toFixed(4)].join(','));
      if(name==='china'){
        save(mode+'.json',JSON.stringify(r,null,2));
        if(mode==='patch'||mode==='jpeg80'||mode==='pixel'){
          const c=canvas(im);W.overlay(c.getContext('2d'),r);save(mode+'-map.png',c.toBuffer('image/png'));
        }
      }
    };
    const data=png(marked), base=await decode(data);
    await result('png',base,0);
    for(const mode of ['patch','pixel']){
      const buf=png(W.edit(base,mode));await result(mode,await decode(buf),mode==='patch'?6:1);
      if(name==='china')save(mode+'.png',buf);
    }
    for(const q of [95,80,50,20]){
      const buf=jpg(base,q);
      await result('jpeg'+q,await decode(buf),null);
      if(q===80&&name==='china')save('jpeg80.jpg',buf);
    }
    const fake=JSON.parse(json);fake.manifest.author='另一个署名';
    const bad=JSON.stringify(fake);
    if(name==='china'){
      save('issued.png',data);save('record.json',json);save('trusted.spki',spki);
      save('wrong.spki',other);save('edited-record.json',bad);
      save('fingerprint.txt',await W.digest(spki));
    }
    for(const [image,record,pk,re] of [
      [base,bad,spki,/验签失败/],[base,json,other,/指纹不匹配/],
      [{...base,width:639},json,spki,/尺寸不符/],[base,'{',spki,/无法解析/],
      [base,json.replace('"version":','"version":"YZ1","version":'),spki,/格式/],
      [base,json.replace('"step":28','"step":2'),spki,/字段/]
    ]){await assert.rejects(W.verify(image,record,pk),re);checks++}
    const alpha=W.edit(img,'none');alpha.data[3]=254;
    await assert.rejects(W.issue(alpha,'甲','乙',key),/透明/);checks++;
    await assert.rejects(W.issue({width:32,height:32},'甲','乙',key),/640/);checks++;
    // 参数比较实验只比较水印，不改动正式协议的固定步长。
    for(const step of [8,16,28,40]){
      const a=W.transform(img,W.bytes(fixed),step);
      for(const q of [80,50,20]){
        const b=W.transform(await decode(jpg(a,q)),null,step);
        f.push([name,step,W.psnr(img,a).toFixed(4),q,W.distance(fixed,b.id),b.ties].join(','));
      }
    }
  }
  save('metrics.csv',rows.join('\n')+'\n');save('steps.csv',f.join('\n')+'\n');
  const summary={node:process.version,os:process.platform,arch:process.arch,canvas:require('@napi-rs/canvas/package.json').version,checks,fixed,passed:true};
  save('test-summary.json',JSON.stringify(summary,null,2));console.log(summary,rows,f);
})().catch(e=>{console.error(e);process.exitCode=1});
