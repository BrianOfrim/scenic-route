// Each illustration is built once at 4×. Its bottom edge meets the GPS endpoint.
const trailIcons=new Map()
const markerNotes=['Pennant and chequered flag','Map pins with a painted rim','Carved timber and new leaves','Pocket-sized enamel badges','Painted pennant and checks','A leaf opening into a flower']
function trailMark(ctx,v,k,x,y,s){
 const key=v*3+k
 if(!trailIcons.has(key)){
 const art=document.createElement('canvas');art.width=art.height=416
 const c=art.getContext('2d');c.scale(4,4);c.translate(52,52);c.lineCap=c.lineJoin='round'
 const d='#213737',iv='#fff7d9',gold='#ffcb5b'
 function p(str,color,edge=d,w=3.3){const z=new Path2D(str);if(color){c.fillStyle=color;c.fill(z)}if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke(z)}}
 function line(str,col=d,w=3){p(str,null,col,w)}
 function o(x,y,r,col,edge,w=3){c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=col;c.fill();if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke()}}
 function at(x,y,scale,angle,fn){c.save();c.translate(x,y);c.rotate(angle);c.scale(scale,scale);fn();c.restore()}
 const face=['#85c799','#f1795e','#f7c85e'][k],shade=['#397862','#b74333','#cd7e32'][k]
 function turn(){
 line('M12 -7A14 14 0 1 0 12 7',d,6)
 p('M15 -18L17 -3L2 -5Z',d,d,2)
 }
 function glyph(){
 if(!k)p('M-10 -15Q-13 -16 -13 -11L-12 13Q-12 17 -8 15L16 1Q18 0 15 -2Z',d,d,2)
 else if(k===1)line('M-15 0L-5 11L15 -12',d,8)
 else turn()
 }
 function leaves(){
 p('M0 0Q-19 5 -25 -15Q-4 -18 0 0Z','#9bbf53',d,2.5)
 p('M0 0Q-3 -21 18 -24Q21 -3 0 0Z','#66a454',d,2.5)
 line('M-13 -8L0 0L10 -14',d,2)
 }
 if(v===0){
 // Soft cloth, with the tip of the flagstaff at the actual GPS point.
 line('M0 39L-4 -34',d,9);line('M0 39L-4 -34','#bb763f',3)
 if(!k){
 p('M-3 -31C12 -41 24 -23 43 -29C36 -12 15 -14 -1 3Z',face)
 p('M-1 -3L-1 1Q9 -8 28 -14L10 -13Z',shade,null)
 line('M3 -27Q9 -30 17 -26',iv,3)
 }else if(k===1){
 let flag='M-3 -31C13 -42 26 -24 41 -31L43 0C24 10 16 -9 -1 3Z'
 p(flag,iv)
 c.save();c.clip(new Path2D(flag))
 for(let row=0;row<3;row++)for(let col=0;col<4;col++)if((row+col)%2===0)at(-4+col*11+row*.7,-32+row*10.7+[0,-3,1,3][col],1,0,()=>p('M0 -2L11 0L12 12L0 10Z','#9f3029',null))
 c.restore();line(flag,d,3)
 }else{p('M-4 -31Q18 -44 42 -30V6Q21 -4 -2 5Z',gold);at(19,-16,.83,0,turn)}
 o(-4,-36,5,gold,d,2)
 }
 if(v===1){
 p('M0 41C-6 30 -33 10 -32 -10C-31 -52 31 -53 32 -11C34 9 8 31 0 41Z',face)
 p('M0 37Q33 2 29 -13Q26 11 5 17Z',shade,null)
 o(0,-10,21,iv,d,2.5);at(0,-10,.88,0,glyph)
 line('M-25 -17Q-22 -27 -12 -31','#ffffd8',3.5)
 }
 if(v===2){
 p('M-6 39L-9 -32L5 -36L8 39Z','#aa653a')
 line('M-2 32V18','#633724',2)
 at(0,35,.68,.32,leaves)
 at(0,-9,1,-.075,()=>{
 p('M-41 -20L22 -22L43 0L22 23L-41 21L-39 10L-43 5Z','#ad6438')
 p('M-41 -25L23 -27L43 -4L23 17L-42 17L-39 4L-42 0Z','#ffda92')
 line('M-32 -19L14 -20M-31 11L-15 10M22 9L31 -1','#bd773e',2.5)
 o(-31,-4,3,d);o(23,-4,3,d)
 at(-4,-4,.88,0,glyph)
 })
 }
 if(v===3){
 // Small enamel buttons with distinct perimeter shapes.
 at(0,11,1,0,()=>{
 if(!k){o(0,0,29,shade,d);o(0,-4,27,face,d)}
 else if(k===1){
 p('M-27 -21Q-27 -30 -17 -30H18Q27 -30 27 -20V19Q27 28 18 28H-17Q-27 28 -27 19Z',shade)
 p('M-27 -24Q-27 -32 -17 -32H18Q27 -32 27 -21V13Q27 22 18 22H-17Q-27 22 -27 13Z',face)
 }else{o(0,0,29,shade,d);o(0,-4,27,face,d)}
 at(0,-4,1,0,glyph);line('M-16 -19L-10 -23',iv,3.3)
 })
 }
 if(v===4){
 p('M-39 -27Q-18 -33 34 -29Q43 -29 42 -19L41 12Q40 22 12 20L0 38L-10 20Q-40 22 -42 13L-43 -16Q-43 -25 -39 -27Z',face)
 line('M-34 -22L-17 -24',iv,3)
 if(!k){p('M-16 -20L20 -13L-15 1Z',iv,d,3);line('M-16 -20L-16 13',d,4)}
 else if(k===1){for(let a=0;a<4;a++)for(let b=0;b<3;b++){c.fillStyle=(a+b)%2?iv:d;c.fillRect(-19+a*10,-20+b*10,10.3,10.3)}}
 else at(0,-5,1,0,turn)
 }
 if(v===5){
 if(!k){
 p('M0 38C-6 22 -35 12 -33 -29Q13 -35 26 -12Q39 10 0 38Z',face)
 line('M0 36L-2 20M-26 -22L-18 -16M21 6L9 11',shade,3)
 }else{
 for(let h=0;h<(k===1?5:8);h++)at(0,-1,1,h*2*Math.PI/(k===1?5:8)+Math.PI,()=>p('M-11 -9Q-25 -36 -2 -39Q18 -39 12 -11Z',face,d,2.6))
 }
 o(0,-1,19,iv,d,2.4);at(0,-1,.8,0,glyph)
 }
 const out=document.createElement('canvas');out.width=out.height=416
 const g=out.getContext('2d')
 for(let j=0;j<16;j++)g.drawImage(art,9*Math.cos(j*Math.PI/8),9*Math.sin(j*Math.PI/8))
 g.globalCompositeOperation='source-in';g.fillStyle=iv;g.fillRect(0,0,416,416);g.globalCompositeOperation='source-over';g.drawImage(art,0,0)
 trailIcons.set(key,out)
 }
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.shadowColor='#09152680';ctx.shadowBlur=3;ctx.shadowOffsetY=2
 ctx.drawImage(trailIcons.get(key),-52,-91,104,104);ctx.restore()
}
