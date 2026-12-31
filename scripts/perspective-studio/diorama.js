const miniatures=new Map()
const miniatureNotes=['Open gate and finish tape','Trail post and lodge','Seedling and flower','Paper plane and mailbox','Locomotive and buffer stop']
function miniature(ctx,v,k,x,y,s){
 const key=3*v+k
 if(!miniatures.has(key)){
 const art=document.createElement('canvas');art.width=art.height=480
 const c=art.getContext('2d');c.scale(4,4);c.translate(60,105);c.lineJoin=c.lineCap='round'
 const ink='#332a29',milk='#fff1cb',red='#df4430',wine='#8c2825',coral='#ff8360',pine='#155549',leaf='#4ba777',mint='#a5e79a',oak='#94502e',sand='#d79452',honey='#ffbc3f'
 function P(str,col,edge=ink,w=2.5){let q=new Path2D(str);if(col){c.fillStyle=col;c.fill(q)}if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke(q)}}
 function L(q,col=ink,w=2){P(q,null,col,w)}
 function O(x,y,r,col,edge=ink,w=2.5){c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=col;c.fill();if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke()}}
 function at(x,y,z,fn,a=0){c.save();c.translate(x,y);c.scale(z,z);c.rotate(a);fn();c.restore()}
 function post(x,y){
 at(x,y,1,()=>{P('M-5 0V-60L5 -57V2Z',sand);P('M5 2L10 -2V-61L5 -57Z',oak);P('M-5 -60L0 -64L10 -61L5 -57Z',milk);L('M-2 -10V-24','#ffe2a2')})
 }
 function gate(){
 for(const sign of [-1,1]){
 c.save();c.scale(sign,1)
 post(29,-5)
 if(k!==1){
 P('M22 -43L35 -47L48 -78L38 -84Z',leaf)
 P('M22 -43L29 -48L42 -80L38 -84Z',mint,null)
 L('M34 -71L43 -66M30 -60L39 -55',milk,5)
 O(29,-45,7,pine);O(28,-46,2.7,honey,null)
 }
 c.restore()
 }
 L("M-37 -3L37 -3",ink,6);L("M-37 -3L37 -3",milk,3)
 if(k!==0){
 const cloth='M-37 -60Q0 -48 37 -60V-36Q0 -24 -37 -36Z'
 P('M-36 -58L-49 -51L-43 -42L-48 -31L-32 -36Z',wine)
 P('M36 -58L49 -51L43 -42L48 -31L32 -36Z',red)
 P(cloth,milk)
 c.save();c.clip(new Path2D(cloth))
 for(let j=0;j<6;j++)for(let r=0;r<2;r++)if((j+r)%2===0){
 const h=t=>-60+24*t*(1-t)+r*12
 const a=j/6,b=(j+1)/6,m=a*74-37,n=b*74-37
 P('M'+m+' '+h(a)+'L'+n+' '+h(b)+'v12L'+m+' '+(h(a)+12)+'Z',k===2?pine:red,null)
 }
 c.restore();L(cloth,ink,2.5)
 }
 }
 function arrow(){
 at(-3,-3,1,()=>{post(0,0);P('M-32 -70L14 -76L15 -86L44 -68L16 -43L16 -52L-32 -45Z',pine)
 P('M-32 -70L14 -76L15 -86L44 -68L39 -64L15 -79L15 -71L-32 -64Z',mint,null)
 P('M-32 -64L14 -71L15 -79L39 -64L16 -48L16 -56L-32 -50Z',leaf,null)
 L('M-26 -60L-11 -62M10 -63L24 -65',mint);O(1,-61,3,milk,ink,1.7)})
 }
 function house(){
 P('M-33 -41L-8 -69L35 -45V-14L-5 -1L-33 -12Z',sand)
 P('M-5 -1L-5 -37L-18 -62L-33 -41V-12Z','#ffe4a4')
 P('M5 -5V-34L35 -42V-14Z',oak,null)
 for(let z of [9,23]){at(z,-19,1,()=>{P('M0 0V-11L8 -14V-3Z',honey);L('M2 -9L5 -10',milk)})}
 P('M-26 -9V-31L-13 -26V-4Z',pine);O(-17,-16,1.8,honey,null)
 P('M-43 -37L-20 -76L19 -85L44 -46L-3 -33L-21 -63L-37 -33Z',wine)
 P('M-20 -76L19 -85L44 -46L-3 -36Z',red)
 L('M-17 -74L17 -82M-16 -70L-2 -43',coral,3)
 P('M12 -65V-87L24 -89V-68L19 -64Z',oak);L('M10 -87L25 -90',ink,5)
 }
 function plant(bloom){
 L('M0 -2Q-5 -26 1 -45',ink,9);L('M0 -2Q-5 -26 1 -45',leaf,4)
 function frond(){P('M0 0Q-34 6 -39 -30Q-3 -32 0 0Z',leaf);P('M-36 -28Q-11 -29 -2 -3Z',mint,null);L('M-2 -2L-27 -21',pine,2)}
 at(-2,bloom?-15:-29,bloom?.7:1,frond)
 c.save();c.scale(-1,1);at(2,bloom?-8:-22,bloom?.62:1.05,frond,.18);c.restore()
 if(bloom){
 for(let j=0;j<6;j++)at(0,-54,1,()=>{P('M0 0Q-27 -27 -10 -36Q3 -43 12 -32Q20 -17 0 0Z',red);P('M-10 -21Q-13 -39 6 -35Q-5 -34 -10 -21Z',coral,null)},j*Math.PI/3+.18)
 O(0,-54,14,honey);O(-4,-58,6,milk,null)
 }else P('M0 -43Q-20 -60 -3 -76Q14 -62 0 -43Z',mint)
 }
 function plane(){
 P('M-45 -46L43 -78L14 -5L-9 -26L-23 -10L-25 -35Z',milk)
 P('M-25 -35L43 -78L-15 -31L-23 -10Z',leaf)
 P('M-14 -31L43 -78L14 -5Z','#bde9ce')
 P('M-23 -10L-14 -31L-8 -25Z',pine)
 L('M-35 -45L17 -65','#fff',3);L('M-10 -31L14 -10',milk,3)
 }
 function mail(){
 post(-1,-3)
 P('M-39 -22V-51Q-39 -70 -20 -73L15 -81Q36 -83 36 -61V-39L-8 -23Z',red)
 P('M-39 -22V-53Q-39 -73 -23 -73Q-6 -73 -6 -50V-22Z',wine)
 L('M-34 -54Q-27 -67 -15 -57',ink,5)
 P('M-40 -48L-8 -45L-11 -23L-42 -26Z',milk)
 L('M-40 -47L-26 -34L-9 -44',oak,1.8)
 L('M-6 -68L21 -74',coral,4)
 P('M11 -49V-91L33 -94V-79L18 -77V-50Z',honey)
 O(14,-48,5,ink);O(14,-48,2,milk,null)
 }
 function engine(){
 P('M-37 -30L39 -35V-16L-35 -10Z',pine)
 P('M-37 -27V-72H-2V-30Z',leaf)
 P('M-42 -71L-39 -80H2L7 -71Z',wine)
 P('M-29 -63H-11V-47H-29Z',milk)
 P('M8 -45L3 -68H28L23 -45Z',ink)
 L('M5 -67H26',honey,5)
 P('M-5 -49H28Q46 -45 39 -25L-5 -22Z',leaf)
 L('M0 -44H27',mint,4);L('M-36 -26L39 -30',sand,4)
 for(let z of [-20,17]){O(z,-16,14,ink);O(z,-16,10,red);O(z,-16,4,milk,null)}
 L('M-21 -16H17',milk,3)
 }
 function buffers(){
 for(let x of [-24,24])at(x,-4,1,()=>{P('M-19 0L2 -43H12L1 0Z',oak);P('M-9 0L3 -41H12L2 0Z',red);L('M-20 0H14',ink,6)})
 P('M-41 -58L35 -67L42 -61V-36L-35 -27L-41 -33Z',wine)
 P('M-41 -58L35 -67V-42L-41 -33Z',red)
 for(let x of [-34,-8,18])at(x,-34-(x+34)*.12,1,()=>P('M0 0L9 -26L19 -27L10 -1Z',milk,null))
 for(let x of [-26,21]){O(x,-47-x*.12,10,ink);O(x-2,-49-x*.12,6,'#807769',null)}
 }
 if(v===0)gate()
 else{
 const [start,finish]=[[arrow,house],[()=>plant(false),()=>plant(true)],[plane,mail],[engine,buffers]][v-1]
 if(k===0)start()
 else if(k===1)finish()
 else{at(12,-10,.86,finish);at(-20,0,.64,start)}
 }
 const out=document.createElement('canvas');out.width=out.height=480
 const g=out.getContext('2d')
 for(let n=0;n<16;n++)g.drawImage(art,7*Math.cos(n*.393),7*Math.sin(n*.393))
 g.globalCompositeOperation='source-in';g.fillStyle=milk;g.fillRect(0,0,480,480)
 g.globalCompositeOperation='source-over';g.drawImage(art,0,0)
 miniatures.set(key,out)
 }
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.shadowColor='#1d15169c';ctx.shadowBlur=4;ctx.shadowOffsetY=3
 ctx.drawImage(miniatures.get(key),-60,-105,120,120);ctx.restore()
}
