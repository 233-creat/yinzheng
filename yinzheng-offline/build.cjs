const fs=require('node:fs'),path=require('node:path');
const read=(name,enc='utf8')=>fs.readFileSync(path.join(__dirname,name),enc);
const fixture={png:read('results/issued.png','base64'),spki:read('results/trusted.spki','base64'),json:read('results/record.json')};
const page=read('src/page.html').replace('/*CORE*/',()=>read('src/core.js')).replace('/*DATA*/',()=>JSON.stringify(fixture).replace(/</g,'\\u003c')).replace('/*UI*/',()=>read('src/ui.js'));
fs.writeFileSync(path.join(__dirname,'index.html'),page);
