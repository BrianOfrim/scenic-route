const miniatureNotes=['Play triangle and chequered flag','Green pennant and chequered flag','Play and stop','Forward arrows and checkmark','Go arrow and finish tape']
function miniature(c,v,k,x,y,s){
 c.save();c.translate(x,y);c.scale(s,s);c.lineCap='round';c.lineJoin='round'
 const stops=(g,colors)=>{colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g}
 const grad=(x,y,a,b,...colors)=>stops(c.createLinearGradient(x,y,a,b),colors)
 const metal=(l,r)=>grad(l,0,r,0,'#432513','#bb7832','#fff2af','#edb759','#81502a','#3f2719')
 function oval(x,y,w,h,col,rot=0){c.beginPath();c.ellipse(x,y,w,h,rot,0,Math.PI*2);c.fillStyle=col;c.fill()}
 function fill(p,col){c.fillStyle=col;c.fill(new Path2D(p))}
 function shadow(x,y,w,h,a=0){c.save();c.translate(x,y);c.rotate(a);c.scale(w,h);oval(0,0,1,1,stops(c.createRadialGradient(0,0,0,0,0,1),['#0e100ee0','#110f0d63','#14090600']));c.restore()}
 function ball(x,y,r,palette){
 const g=stops(c.createRadialGradient(x-.37*r,y-.51*r,0,x,y,r),palette)
 oval(x,y,r,r,g);oval(x-r*.35,y-r*.52,r*.29,r*.16,'#ffffffc9',-.52)
 }
 const glaze=[['#e3ffdb','#7cefad','#1b9d67','#00513b','#092520'],['#fff2bd','#ff9572','#ec3e23','#a01d10','#490e0c'],['#ffffea','#ffeb96','#e9a238','#97521c','#502c13']]
 function mast(check,rot,z=1){
 c.save();c.rotate(rot);c.scale(z,z)
 fill('M-2 1L-3 -75H3L2 1Z',metal(-3,3))
 ball(0,-75,4.6,glaze[2])
 const fabric=check?'M2 -72C18 -83 30 -63 47 -74L46 -43C28 -34 21 -54 2 -41Z':'M2 -72C21 -78 32 -61 52 -68C32 -58 18 -62 2 -39Z'
 c.save();c.clip(new Path2D(fabric));c.fillStyle=check?'#fffef2':'#25ea87';c.fillRect(0,-89,57,60)
 if(check)for(let i=0;i<4;i++)for(let j=-1;j<4;j++)if((j+i)%2===0){
 c.fillStyle='#101822';c.fillRect(2+i*11.3,-73+j*10.5+[1,-1,3,4][i],11.6,10.9)
 }
 c.fillStyle=grad(2,0,48,0,'#4a240885','#ffffff37','#000f094a','#fffdd21c','#20191554');c.fillRect(0,-89,57,60)
 c.restore();c.strokeStyle='#fff4d7';c.lineWidth=2.4;c.stroke(new Path2D(fabric));c.restore()
 }
 const play='M-19 -24L24 0L-19 24Z',stop='M-19 -19H19V19H-19Z'
 const forward='M-31 -21L-17 -21L3 0L-17 21H-31L-12 0ZM-6 -21H8L29 0L8 21H-6L13 0Z'
 const check='M-28 0L-18 -10L-6 2L18 -23L28 -13L-6 22Z'
 const arrow='M-30 -9H1V-23L31 0L1 23V9H-30Z'
 const loop='M15 -15A22 22 0 1 0 21 6L10 4A11 11 0 1 1 7 -8L0 -2L24 0L22 -22Z'
 function cast(path,tone,dx,dy,z=1){
 c.save();c.translate(dx,dy);c.scale(z,z)
 shadow(6,14,35,14,.17)
 c.lineWidth=3.6;c.lineJoin='round'
 const shape=new Path2D(path)
 for(let h=8;h>=0;h-=2){
 c.save();c.translate(0,h)
 c.strokeStyle=h>0?'#462d20':'#fff4d2';c.stroke(shape)
 c.fillStyle=h>0?metal(-22,22):grad(-9,-23,2,28,...glaze[tone].slice(1));c.fill(shape)
 c.restore()
 }
 c.restore()
 }
 function signal(){shadow(21,7,32,5,.3);mast(true,-.13)}
 if(v===0){
 if(k)signal()
 if(k!==1)cast(play,0,k===2?-7:0,k===2?-12:-9,k===2?.78:1.08)
 }else if(v===1){
 shadow(21,7,32,5,.3)
 if(k===2){c.save();c.scale(-1,1);mast(false,.22,.8);c.restore();mast(true,.22,.8)}
 else mast(k===1,-.1)
 }else if(v===2||v===3){
 cast(k===2?loop:v===2?(k?stop:play):(k?check:forward),k,0,-8,1.05)
 }else{
 if(k){
 shadow(5,2,53,8)
 for(let x of [-36,36]){
 c.fillStyle=metal(x-4,x+4);c.fillRect(x-4,-60,8,61)
 ball(x,-60,5,glaze[2])
 }
 c.save();c.translate(0,-52)
 c.fillStyle='#fff7de';c.fillRect(-39,-2,78,31)
 for(let i=0;i<6;i++)for(let j=0;j<2;j++)if((i+j)%2===0){c.fillStyle='#121920';c.fillRect(-39+i*13,-1+j*14,13,14)}
 c.fillStyle='#bf3624';c.fillRect(-40,28,80,5);c.restore()
 }
 if(k!==1)cast(arrow,0,0,k?-2:-9,k?.74:1.04)
 }
 c.restore()
}
