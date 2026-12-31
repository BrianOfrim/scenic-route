const $=id=>document.getElementById(id),icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>',storeKey='scenic-studio-v2';
const defaults=[0,1,0,1,1,0,0],pins=[0,1,0,0,0,0,0];
let theme=0,tab='type',choices=data.map((d,i)=>({type:defaults[i],mark:pins[i],palette:0,title:d.route,place:d.place,typeScale:1,markScale:1,line:i,showTitle:true,showMarks:true})),hearts=data.map(()=>({type:[],mark:[]})),saved=data.map(()=>null);
let previousTitles=false
try{const s=JSON.parse(localStorage.getItem(storeKey));previousTitles=s?.simpleTitles!==2;if(s){({theme,tab,choices,hearts,saved}=s);if(s.miniatures!==2){hearts[3].mark=[];choices[3].mark=pins[3];if(saved[3]?.showMarks)saved[3]=null}if(!s.trailMarks){choices[0].mark=0;hearts[0].mark=[];if(saved[0]?.showMarks)saved[0]=null}}
 else{const prev=JSON.parse(localStorage.getItem('scenic-studio-v1'));if(prev){choices=prev.choices;hearts=prev.hearts;saved=prev.saved;choices[3].mark=pins[3];saved[3]=null;hearts[3].mark=[];choices[0].type=0;choices[0].mark=0;hearts[0].mark=[];hearts[0].type=[];saved[0]=null}}}catch{}
if(previousTitles)for(const i of [3,6]){
 choices[i].type=defaults[i]
 hearts[i].type=[]
 if(saved[i]?.showTitle)saved[i]=null
 else if(saved[i])saved[i].type=defaults[i]
}
for(const j of [...choices,...saved])if(j)delete j.jp
const names=()=>tab==='type'?typeNames:markNames,opts=()=>choices[theme],label=()=>tab==='type'?'title':'marker';
function persist(){try{localStorage.setItem(storeKey,JSON.stringify({theme,tab,choices,hearts,saved,trailMarks:true,miniatures:2,simpleTitles:2}))}catch{$('storage').textContent='Browser storage is unavailable. Export picks before closing.'}}
let timer;function tell(t){$('notice').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('notice').textContent='',2500)}
function btn(txt,fn,cl=''){let b=document.createElement('button');b.className=cl;b.innerHTML=txt;b.onclick=fn;return b}
const cv=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
const loadImage=async src=>{let img=new Image();img.src=src;await img.decode();return img};
function poster(canvas,i,j,d=data[i]){
 const ctx=canvas.getContext('2d');ctx.reset();ctx.scale(canvas.width/1536,canvas.height/1024);ctx.drawImage(d.art[j.palette],0,0);
 function drawRoute(){
 ctx.save()
 if(j.line!==10){let img=j.line===9?d.art.at(-1):inks[d.r][j.line];ctx.drawImage(img,0,0)}
 if(j.showMarks){let pts=positions[d.r];pts.forEach(([x,y],k)=>drawMark(ctx,i,j.mark,pts.length===1?2:k,x,y,1.04*j.markScale))}
 ctx.restore()
 }
 if(j.showTitle)typeLayer(ctx,i,j.type,j,false,drawRoute);else drawRoute()
}
function status(){
 const count=saved.filter(Boolean).length;$('count').textContent=count+' / 7';
 const done=JSON.stringify(opts())===JSON.stringify(saved[theme]);$('save').classList.toggle('done',done);$('save').innerHTML=done?icon('tick')+'Pairing saved':saved[theme]?'Update pick':'Save pairing';
 $('likes').textContent=hearts[theme][tab].length+' liked';
}
function themeNav(){
 $('themes').replaceChildren(...data.map((j,i)=>{const b=btn(j.style+(saved[i]?icon('tick'):''),()=>go(i));b.ariaPressed=String(i===theme);return b}))
 const nav=$('themes'),on=nav.querySelector('[aria-pressed=true]');if(on.offsetLeft+on.offsetWidth>nav.scrollLeft+nav.clientWidth||on.offsetLeft<nav.scrollLeft)nav.scrollLeft=on.offsetLeft-nav.offsetLeft-nav.clientWidth/2+on.offsetWidth/2
}
function show(){
 const j=opts();poster($('art'),theme,j);$('route').textContent=j.title||data[theme].route;$('loc').textContent=j.place;
 $('key').replaceChildren(...['Start','Finish','Loop'].map((str,k)=>{let div=document.createElement('div'),q=cv(166,150);let mid=(theme!==0&&theme!==3&&j.mark===3||(j.mark===0&&theme===6));drawMark(q.getContext('2d'),theme,j.mark,k,83,mid?76:119,1.25);div.append(q,str);return div}));
 status();persist();if($('zoom').open)zoomArt()
}
function toggle(i,kind,k){
 const a=hearts[i][kind],idx=a.indexOf(k);if(idx<0)a.push(k);else a.splice(idx,1);persist();list();status();if($('zoom').open)zoomArt()
}
function fav(i,kind,k,board=false){
 const liked=hearts[i][kind].includes(k),text=(kind==='type'?typeNames:markNames)[i][k];
 const b=btn(icon('heart'),()=>{toggle(i,kind,k);if(board)compare()},board?(liked?'liked':''):'heart');
 b.setAttribute('aria-label','Like '+text);b.ariaPressed=String(liked);b.title=liked?'Remove from shortlist':'Add to shortlist';return b
}
function list(){
 const j=opts(),title=tab==='type';
 $('types').ariaPressed=String(title);$('marks').ariaPressed=String(!title);
 $('hint').textContent=title?'Choose a title':'Start   /   Finish   /   Loop';
 $('options').replaceChildren(...names()[theme].map((name,k)=>{
 const row=document.createElement('div');row.className='choice';if(!theme&&!title)row.title=markerNotes[k];if(theme===3&&!title)row.title=miniatureNotes[k];const b=btn('',()=>pick(k),'item');const c=cv(840,260),ctx=c.getContext('2d');
 if(title)typeLayer(ctx,theme,k,j,true);else{c.className='symbols';for(let n=0;n<3;n++){let mid=theme!==0&&theme!==3&&k===3||k===0&&theme===6;drawMark(ctx,theme,k,n,140+n*280,mid?130:195,1.92)}}
 const text=document.createElement('span');text.innerHTML='<i></i>'+name;b.append(c,text);b.ariaPressed=String(j[tab]===k);b.setAttribute('aria-label',name);row.append(b,fav(theme,tab,k));return row;
 }))
}
function pick(k){
 const j=opts();j[tab]=k;const key=tab==='type'?'showTitle':'showMarks';j[key]=true;$(key).checked=true;
 document.querySelectorAll('.item').forEach((b,i)=>b.ariaPressed=String(k===i));show()
}
function changeTab(v){tab=v;list();status();persist()}
function go(i){
 theme=i;const j=opts();themeNav();const menu=$('palette');menu.replaceChildren()
 let parent=menu
 data[i].names.forEach((n,k)=>{if(i===6&&(k===0||k===2)){parent=document.createElement('optgroup');parent.label=k?'Renderings':'Drawings';menu.append(parent)}parent.append(new Option(n,k))})
 for(const key of Object.keys(j)){
 if(!$(key))continue;
 if(key.startsWith('show'))$(key).checked=j[key];else $(key).value=key.endsWith('Scale')?Math.round(100*j[key]):j[key]
 }
 list();show()
}
function zoomArt(){
 const j=opts();$('large').getContext('2d').drawImage($('art'),0,0);$('zlabel').textContent=data[theme].style+'   /   '+names()[theme][j[tab]]+'   ·   '+(j[tab]+1)+' of '+names()[theme].length;$('zheart').innerHTML=icon('heart')+(hearts[theme][tab].includes(j[tab])?'Liked':'Like '+label());
}
function move(sign){const count=names()[theme].length;pick((opts()[tab]+sign+count)%count)}
function board(title){
 $('heading').textContent=title;$('tiles').replaceChildren();$('tools').replaceChildren();if(!$('board').open){$('board').showModal();$('board').scrollTop=0}
}
async function compareRoutes(){
 const i=theme,d=data[i],j=opts()
 board(d.style+' across four routes')
 const tools=$('tools'),tiles=$('tiles')
 const desc=document.createElement('p');desc.textContent='Original palette · '+d.names[1]+' · Sample names and locations';desc.style.gridColumn='1/-1';tiles.append(desc)
 for(const kind of ['type','mark']){
 const menu=document.createElement('select');menu.setAttribute('aria-label',kind==='type'?'Title design':'Marker set')
 ;(kind==='type'?typeNames:markNames)[i].forEach((n,k)=>menu.add(new Option(n,k)))
 menu.value=j[kind];menu.onchange=()=>{j[kind]=+menu.value;j.showTitle=j.showMarks=true;go(i);paint()}
 tools.append(menu)
 }
 tools.append(btn('Save pairing',()=>{$('save').click();$('board').close()},'primary'))
 const previews=Object.keys(scenes).map(key=>{
 const ref=data.find(v=>v.r===key),box=document.createElement('div'),canvas=cv(1152,768),cap=document.createElement('div');
 cap.className='caption';cap.textContent=ref.route;box.append(canvas,cap);tiles.append(box)
 return {canvas,ref,art:key===d.r?d.art[1]:null}
 })
 function paint(){for(const {canvas,ref,art} of previews)if(art)poster(canvas,i,{...j,palette:1,title:ref.route,place:ref.place,showTitle:true,showMarks:true},{r:ref.r,art:[null,art,ref.art.at(-1)]})}
 paint()
 await Promise.all(previews.filter(p=>!p.art).map(async p=>{p.art=await loadImage(scenes[p.ref.r].images[i]);paint()}))
}
function palettes(){
 board('Compare palettes')
 data[theme].names.forEach((name,k)=>{
 if(theme===6&&(k===0||k===2)){const h=document.createElement('h3');h.style.gridColumn='1/-1';h.textContent=k?'Architectural renderings':'Architectural drawings';$('tiles').append(h)}
 const entry=document.createElement('div'),canvas=cv(1152,768),cap=document.createElement('div')
 poster(canvas,theme,{...opts(),palette:k});cap.className='caption';cap.innerHTML='<b>'+name+'</b>'
 cap.append(btn(k===opts().palette?'Selected':'Use this',()=>{opts().palette=k;go(theme);$('board').close()}))
 entry.append(canvas,cap);$('tiles').append(entry)
 })
}
function compare(){
 board('Compare '+(tab==='type'?'titles':'markers'));
 let a=hearts[theme][tab];$('tools').append(btn('All '+names()[theme].length,()=>compareMode(false)),btn('Liked ('+a.length+')',()=>compareMode(true)),btn(tab==='type'?'Compare markers':'Compare titles',()=>{changeTab(tab==='type'?'mark':'type');compare()}))
 function compareMode(short){
 $('tiles').replaceChildren();if(short&&!a.length){$('tiles').textContent='Heart a design to add it to your shortlist.';return}
 names()[theme].forEach((name,k)=>{
 if(short&&!a.includes(k))return;
 const entry=document.createElement('div'),canvas=cv(1152,768),j={...opts(),[tab]:k,[tab==='type'?'showTitle':'showMarks']:true};poster(canvas,theme,j);
 const cap=document.createElement('div');cap.className='caption';cap.innerHTML='<b>'+name+'</b>';cap.append(fav(theme,tab,k,true),btn(k===opts()[tab]?'Selected':'Use this',()=>{pick(k);$('board').close()},k===opts()[tab]?'primary':''));
 entry.append(canvas);if(tab==='mark'){let strip=cv(1152,170);let ctx=strip.getContext('2d');ctx.fillStyle='#e2e7de';ctx.fillRect(0,0,1152,170);for(let n=0;n<3;n++){drawMark(ctx,theme,k,n,384*n+100,(theme!==0&&theme!==3&&k===3||k===0&&theme===6)?85:136,1.45);ctx.fillStyle=pine;ctx.font='600 29px DM';ctx.fillText(['Start','Finish','Loop'][n],384*n+207,96)}entry.append(strip)}
 entry.append(cap);$('tiles').append(entry)
 })
 }
 $('tools').append(btn('Compare palettes',palettes),btn('Compare routes',compareRoutes));compareMode(false)
}
function download(name,url){let a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove()}
function file(name,contents,mime){let url=URL.createObjectURL(new Blob([contents],{type:mime}));download(name,url);setTimeout(()=>URL.revokeObjectURL(url),5000)}
function summary(){
 return data.map((d,i)=>{let j=saved[i]||choices[i];return {theme:d.style,status:saved[i]?'Saved':'Preview',titleDesign:j.showTitle?typeNames[i][j.type]:'None',markers:j.showMarks?markNames[i][j.mark]:'None',palette:d.names[j.palette],line:labels[j.line],title:j.title,caption:j.place,titleScale:j.typeScale,markerScale:j.markScale,likedTitles:hearts[i].type.map(n=>typeNames[i][n]).join(' | '),likedMarkers:hearts[i].mark.map(n=>markNames[i][n]).join(' | ')}})
}
function csv(){
 const rows=summary(),fields=Object.keys(rows[0]);let content=[fields,...rows.map(Object.values)].map(row=>row.map(v=>'"'+String(v).replace(/^[=+@\-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')
 file('Scenic-Route-picks.csv','\ufeff'+content,'text/csv')
}
function contact(){
 const q=cv(2100,3320),c=q.getContext('2d');c.fillStyle='#f8f7f2';c.fillRect(0,0,2100,3320);
 c.fillStyle=pine;c.font='800 72px Gro';c.fillText('Scenic Route    /    Selected designs',65,106);
 summary().forEach((r,i)=>{let x=i===6?570:60+i%2*1020,y=180+Math.floor(i/2)*782;const im=cv(960,640);poster(im,i,saved[i]||choices[i]);c.drawImage(im,x,y);c.font='700 36px Gro';c.fillText(r.theme+(saved[i]?'':'   ·   Preview'),x,y+689);c.font='500 29px DM';c.fillText([r.titleDesign,r.markers,r.palette].join('    /    '),x,y+728,945)});
 download('Scenic-Route-contact-sheet.jpg',q.toDataURL('image/jpeg',.95))
}
function review(){
 board('Your picks');$('tools').append(btn(icon('download')+'Export picks · CSV',csv,'primary'),btn(icon('download')+'Contact sheet',contact))
 const intro=document.createElement('p');intro.style.gridColumn='1/-1';intro.textContent='Saved pairings take priority. Unsaved themes are marked Preview. The CSV includes every hearted option.';$('tiles').append(intro);
 summary().forEach((r,i)=>{
 const entry=document.createElement('div'),canvas=cv(960,640),cap=document.createElement('div'),note=document.createElement('p');
 poster(canvas,i,saved[i]||choices[i]);cap.className='caption';cap.innerHTML='<b>'+r.theme+' · '+r.status+'</b>';
 cap.append(btn('Edit',()=>{if(saved[i])choices[i]={...saved[i]};go(i);$('board').close();window.scrollTo(0,0)}));
 if(saved[i])cap.append(btn('Unsave',()=>{saved[i]=null;themeNav();status();persist();review()}));else cap.append(btn('Save',()=>{saved[i]={...choices[i]};themeNav();status();persist();review()},'primary'))
 note.textContent=r.titleDesign+'   /   '+r.markers+'   /   '+r.palette;entry.append(canvas,cap,note);
 if(r.likedTitles||r.likedMarkers){let likes=document.createElement('p');likes.textContent='♥ '+[r.likedTitles,r.likedMarkers].filter(Boolean).join('   /   ');entry.append(likes)}$('tiles').append(entry)
 })
}
$('marks').onclick=()=>changeTab('mark');$('types').onclick=()=>changeTab('type');
$('save').onclick=()=>{saved[theme]={...opts()};themeNav();status();persist();tell(data[theme].style+' pairing saved')};
$('line').replaceChildren(...labels.map((n,i)=>new Option(n,i)))
for(const k of ['palette','title','place','line','typeScale','markScale','showTitle','showMarks'])$(k).oninput=()=>{
 let el=$(k);opts()[k]=k.startsWith('show')?el.checked:k.endsWith('Scale')?el.value/100:['title','place'].includes(k)?el.value:+el.value;
 if(['palette','title','place'].includes(k))list();show()
}
$('png').onclick=()=>download(data[theme].id+'-'+typeNames[theme][opts().type]+'.png',$('art').toDataURL('image/png'));
$('poster').onclick=()=>{zoomArt();$('zoom').showModal()};$('zclose').onclick=()=>$('zoom').close();$('large').onclick=$('zclose').onclick;
$('zheart').onclick=()=>toggle(theme,tab,opts()[tab]);$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
$('routes').onclick=compareRoutes;$('compare').onclick=compare;$('review').onclick=review;$('close').onclick=()=>$('board').close();
$('credits').onclick=()=>{board('Study notes');$('tiles').innerHTML='<div class="wide">Seven themes on four archived aerial views. Position estimates use the route masks and tracks. Cabot Trail uses the loop marker. Line textures and ticks are illustrative. The lettering is designed for the sample titles and places. Use the arrows to switch designs and H to shortlist in full screen.<br><br>Artwork generated with Muse Image 2 from Alpine views. Mapzen Terrain · AWS · NRCan &amp; other sources · Parks Canada (Big Beehive, OGL Canada) · OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors · World Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community.<br><br>Fonts via Fontsource</div>';for(const [k,v] of Object.entries(licenses)){const d=document.createElement('details');d.className='wide';d.innerHTML='<summary>'+k+'</summary><pre></pre>';d.querySelector('pre').textContent=v;$('tiles').append(d)}}
window.onkeydown=e=>{if($('board').open||e.ctrlKey||e.altKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
 if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
 if(e.key.toLowerCase()==='h')toggle(theme,tab,opts()[tab]);
 if(/^[1-7]$/.test(e.key)&&+e.key<=names()[theme].length)pick(+e.key-1)
}
Promise.all([...[...document.fonts].map(f=>f.load()),...data.map(async d=>{d.art=await Promise.all(d.images.map(loadImage))}),...Object.keys(inks).map(async key=>{inks[key]=await Promise.all(inks[key].map(loadImage))})]).then(()=>{go(theme);$('loader').remove()}).catch(e=>{$('loader').textContent='Could not load the study. '+e.message;console.error(e)})
