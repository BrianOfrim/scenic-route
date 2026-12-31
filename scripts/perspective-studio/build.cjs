const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8'),enc=p=>fs.readFileSync(p).toString('base64');
const { resolve, sep } = require('node:path');
if(!process.argv[2])throw new Error('Pass the local palette study directory as the first argument')
const path=resolve(process.argv[2])+sep
process.chdir(__dirname)
const fonts={Calistoga:'calistoga',Outfit:'outfit:700',Instrument:'instrument-serif',SpaceGrotesk:'space-grotesk:700',Syne:'syne:800',Shoulders:'big-shoulders',DMItalic:'dm-serif-display:400:i',Manrope:'manrope:600',Cin:'cinzel:500',Yu:'yuji-boku',Kai:'kaisei-tokumin:800',Zen:'zen-kaku-gothic-new:300',BoldZen:'zen-kaku-gothic-new:700',JostLight:'jost:300',Fra:'fraunces',Fi:'fraunces:i',Gro:'bricolage-grotesque',DM:'dm-sans',Cave:'caveat-brush',Lob:'lobster',Bowl:'bowlby-one-sc',Bun:'bungee',Beb:'bebas-neue',Pac:'pacifico',Sat:'satisfy',Fred:'fredoka:700',Mono:'space-mono:700',Corm:'cormorant-garamond:600',Ci:'cormorant-garamond:600:i',Arch:'archivo-black',Yell:'yellowtail',Play:'playfair-display:800:i',Bar:'barlow-condensed:800',Lil:'lilita-one',Ultra:'ultra',Type:'special-elite',Mark:'permanent-marker'};
let css='',licenses={};
for(let [alias,s] of Object.entries(fonts)){
let [name,w]=s.split(':'),v=['big-shoulders','fraunces','dm-sans','bricolage-grotesque'].includes(name)
let dir='node_modules/@fontsource'+(v?'-variable':'')+'/'+name+'/',file=dir+'files/'+name+'-latin-'+(v?'wght':w||400)+'-'+(s.endsWith(':i')?'italic':'normal')+'.woff2';
css+='@font-face{font-family:'+alias+';font-weight:'+(v?'100 1000':'400')+';src:url(data:font/woff2;base64,'+enc(file)+') format("woff2")}';
if(alias.endsWith('Zen'))css+='@font-face{font-family:'+alias+';src:url(data:font/woff2;base64,'+enc(file.replace('-latin-','-japanese-'))+') format("woff2");unicode-range:U+3000-9FFF,U+FF00-FFEF}';
licenses[name]=read(dir+'LICENSE')
}
const data=require('./jobs.json').map(({id,r,style,original,name,place,route},i)=>({id,r,style:style.replace('AI Diorama','Diorama').replace('Architectural Illustration','Architectural'),names:[name,original],place,route:route.replace(' and ',' & '),images:['-new.webp','-original.webp','-gps.png'].map(file=>'data:image/'+(file.includes('gps')?'png':'webp')+';base64,'+enc(path+id+file))}))
for(const {id,name} of require('./renderings.json')){
 data[6].names.push(name);data[6].images.splice(-1,0,'data:image/webp;base64,'+enc(path+id+'.webp'))
}
const scenes={}
for(const r of new Set(data.map(d=>d.r)))scenes[r]={images:data.map(d=>d.r===r?null:'data:image/webp;base64,'+enc(path+'studio-source/scenes/'+r+'-'+d.id.split('-')[1]+'.webp'))}
const inks={};
for(const r of new Set(data.map(t=>t.r)))inks[r]=['lantern','stones','blaze','brass','ribbon','inlay','survey','stitch','rails'].map(k=>'data:image/png;base64,'+enc(path+'trails/'+r+'-'+k+'.png'))
const html=read('index.html').replace('/*fonts*/',()=>css).replace('/*styles*/',()=>read('studio.css')).replace('//code',()=>['const data='+JSON.stringify(data)+',scenes='+JSON.stringify(scenes)+',inks='+JSON.stringify(inks)+',licenses='+JSON.stringify(licenses)+';',read('./markers.js'),read('titles.js'),read('ghibli.js'),read('diorama.js'),read('marks.js'),read('ui.js')].join('\n'))
fs.writeFileSync(path+'Studio.html',html);console.log('Studio',Math.round(html.length/1e6),'MB')
