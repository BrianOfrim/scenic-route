const markNames=[
['Breezy flags','Painted pins','Trail signs','Enamel buttons','Race pennants','Leaf & blossom'],
['Sprout & flag','Leaf & apple','Jam jars','Candy buttons','Bakery tags'],
['Trail diamonds','Arrow & star','Park shields','Blaze discs','Ranger signs'],
['Race day','Trailhead & lodge','First bloom','Air mail','End of the line'],
['Paper flags','Sun & pinwheel','Kite tails','Confetti','Cut tags'],
['Folded tabs','Bud & bloom','Paper rosettes','Layered rings','Book tabs'],
['Survey points','North & target','Section heads','Registration','Grid signs']
];
const swatches=[['#163b45','#ffc74a','#f55238','#fff3cb'],['#57311e','#8ed955','#fc6c62','#fff4c8'],['#0a3239','#ffb923','#f25229','#fff2ce'],['#35291e','#67c6a3','#df4127','#ffe1a1'],['#1d1946','#ffd127','#ff6054','#fff2cb'],['#183758','#9dd9e6','#e87a52','#fffefa'],['#082950','#a5ebff','#ffc953','#ffffff']];
function drawMark(c,i,v,k,x,y,s=1){
 if(i===3)return miniature(c,v,k,x,y,s)
 if(i===0)return trailMark(c,v,k,x,y,s)
 if(v===1&&k===2&&[0,1,5,6].includes(i)){
 c.save();c.translate(x,y);c.scale(s,s);c.rotate(-.54);drawMark(c,i,1,0,0,0,.84);c.rotate(1.08);drawMark(c,i,1,1,0,0,.84);c.restore();return
 }
 if(v===0){marker(c,i,k,x,y,s);return}
 c.save();c.translate(x,y);c.scale(s,s);c.lineJoin='round';c.lineCap='round';
 const [d,a,b,p]=swatches[i],finish=k===1,loop=k===2,f=finish?b:a;
 const path=(q,col,edge,w=3)=>{const z=new Path2D(q);if(col){c.fillStyle=col;c.fill(z)}if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke(z)}};
 function r(x,y,w,h,col,t=0){c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,t);c.fill()}
 function o(x,y,r,col,edge,w=3){c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(col){c.fillStyle=col;c.fill()}if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke()}}
 function at(x,y,t,fun){c.save();c.translate(x,y);c.rotate(t);fun();c.restore()}
 function tick(x,y,l,h){for(let j=0;j<4;j++)for(let q=0;q<3;q++)r(x+j*l/4,y+q*h/3,l/4+.25,h/3+.25,(j+q)%2?p:d)}
 function ring(x,y,z,bg=d){o(x,y,z,p,d,2);o(x,y,z-5,bg);o(x,y,z*.38,p)}
 function star(x,y,z,col){at(x,y,0,()=>{c.scale(z,z);path('M0 -1Q.1 -.14 .82 0Q.1 .14 0 1Q-.1 .14 -.82 0Q-.1 -.14 0 -1',col)})}
 function stroke(q,col=p,w=4){path(q,null,col,w)}
 function anchor(){o(0,0,7,d,p,3);o(0,0,3,f)}
 function stick(h){stroke('M0 0V-'+h,d,7);stroke('M0 0V-'+h,p,3)}
 function sign(y,scale=1,color=d){
 at(0,y,0,()=>{
 c.scale(scale,scale)
 if(!k)path('M-9 -12L13 0L-9 12Z',color)
 else if(finish)stroke('M-11 0L-3 8L12 -9',color,5.5)
 else{stroke('M8 -6A10 10 0 1 0 9 5',color,4);path('M11 -13L12 -2L1 -4Z',color)}
 })
 }
 function play(y){path('M-7 '+(y-11)+'l18 11l-18 11Z',d)}
 function symbol(y){if(loop){o(0,y,10,null,d,4);o(0,y,3,d)}else if(finish)tick(-12,y-9,24,18);else play(y)}
 c.shadowColor='#101c2960';c.shadowBlur=3;c.shadowOffsetY=3;
 if(v===1){
 stick(31);c.translate(0,-42);
 if(i===0){
 if(!finish){for(let n=0;n<10;n++)at(0,0,n*.628,()=>{r(-3,-30,6,10,d,3);r(-1.5,-29,3,9,p,2)});o(0,0,18,a,d,6);o(0,0,18,null,p,2)}
 if(k){path('M5 -24A24 24 0 1 0 24 9Q-6 11 5 -24',p,d,4);star(14,-11,11,a);star(27,-22,5,p)}
 }
 if(i===1){
 if(!finish){path('M-1 20Q-36 6 -22 -28Q12 -30 17 1L11 1Q-1 -18 -1 20Z',a,d,5);stroke('M-14 -17L-2 15',p,3)}
 if(k){if(loop)c.translate(10,3);path('M0 -15C-28 -30 -29 16 -9 22L0 20L10 22C31 12 26 -29 0 -15Z',b,d,4);stroke('M0 -13L-3 -25',d,5);path('M0 -18Q0 -37 19 -33Q20 -19 0 -18Z',a,d,3);o(-11,-6,4,p)}
 }
 if(i===2){
 if(loop){o(0,0,25,d,p,4);ring(0,0,16)}
 else if(finish)path('M0 -30L8 -9L30 -9L13 5L19 27L0 14L-19 27L-12 5L-30 -9L-8 -9Z',b,p,4)
 else path('M-25 -10H0V-26L29 0L0 26V10H-25Z',a,d,5)
 }
 if(i===3){path('M0 -29L28 -14V14L0 29L-28 14V-14Z',f,d,4);path('M0 -29L28 -14L0 0L-28 -14Z',p,d,2);path('M0 0V29L28 14V-14Z',d);sign(-14,.72)}
 if(i===4){if(!k){for(let j=0;j<12;j++)at(0,0,Math.PI*j/6,()=>path('M-6 -15L0 -32L6 -15Z',a,d,2));o(0,0,18,a,d,4);sign(0)}
 else {for(let j=0;j<4;j++)at(0,0,j*Math.PI/2,()=>path('M0 0L-21 -25H0Z',j%2?p:b,d,3));o(0,0,14,a,d,3);sign(0,.78)}}
 if(i===5){stroke('M0 0V33',d,6);path('M0 18Q-22 18 -23 4Q-7 1 0 18Z',a,d,2);if(!k)path('M0 9Q-23 -2 -10 -27L0 -17L11 -27Q21 -3 0 9Z',a,p,4);
 else{for(let n=0;n<6;n++)at(0,-5,n*1.047,()=>o(0,-13,11,loop?a:b,p,2));o(0,-5,8,d,p,2)}}
 if(i===6){if(k){o(0,0,23,d,p,3);o(0,0,13,null,f,4);o(0,0,5,p)}if(!finish){path('M0 -32L20 23L0 11L-20 23Z',p,d,5);path('M0 -30V9L18 19Z',a)}}
 c.translate(0,42);anchor()
 }else if(v===2){
 stick(31);c.translate(0,-42);
 if(i===0){r(-13,-29,26,58,d,4);r(-21,-21,42,42,d,14);r(-18,-18,36,36,f,12);for(let l=-11;l<14;l+=7)r(-15,l,30,1,p);if(loop)o(0,0,9,null,d,4);else if(finish){o(0,0,12,p);o(5,-4,10,f)}else star(0,0,13,p)}
 if(i===1){r(-22,-19,44,42,d,9);r(-18,-16,36,35,f,8);r(-17,-9,34,19,p,5);r(-24,-25,48,12,d,4);for(let x=-19;x<=17;x+=9)r(x,-22,6,10,p,2);if(loop)o(0,1,6,null,d,3);else if(finish)tick(-9,-6,18,14);else path("M-5 -6L8 1L-5 8Z",d)}
 if(i===2){const q='M-23 -25L0 -20L23 -25V4Q20 21 0 28Q-20 21 -23 4Z';path(q,d,p,4);r(-15,-13,30,3,f);sign(3,.86,p)}
 if(i===3){let g=c.createRadialGradient(-9,-10,1,0,0,26);g.addColorStop(0,p);g.addColorStop(.35,'#f3cf87');g.addColorStop(1,'#8f5f35');o(0,0,25,g,d,4);o(0,0,19,f,d,2);symbol(0)}
 if(i===4){stroke('M0 14Q-19 30 0 37',p);path('M0 -35L24 -9L0 27L-24 -9Z',f,d,4);path('M-24 -9H24L0 27Z',p);path('M0 -35L24 -9L0 27Z',loop?b:d);o(0,-7,15,p,d,2);sign(-7,.87);path('M0 32L-13 27V38L0 32L12 27V38Z',b,d,2)}
 if(i===5){for(let n=0;n<12;n++)at(0,0,n*Math.PI/6,()=>path('M-8 -21L0 -30L9 -21L0 0Z',n%2?p:f));o(0,0,17,p,d,2);symbol(0)}
 if(i===6){o(0,0,23,d,p,3);path('M-25 -6L0 -36L25 -6Z',f,d,2);r(-22,-6,44,3,p);sign(9,.75,p)}
 c.translate(0,42);anchor()
 }else if(v===3){
 if(i===0){o(0,0,19,d,p,3);if(!k)star(0,0,17,a);else if(loop)ring(0,0,14);else for(let j=0;j<5;j++)at(0,0,j*1.257,()=>o(0,8,5,p))}
 if(i===1){o(0,2,21,d,p,3);o(0,-1,17,f);o(-6,-10,4,p);sign(0,.81)}
 if(i===2){path('M-18 -18H18V18H-18Z',f,d,6);path('M-18 -18H18V18H-18Z',null,p,2);symbol(0)}
 if(i===3){ring(0,0,23,d);for(let z=0;z<4;z++)at(0,0,z*1.571,()=>path('M0 -26L6 -3H-6Z',z===0?f:p,d,1.5));o(0,0,16,p,d,2);sign(0,.94)}
 if(i===4){if(!k)path('M0 -22L21 14L-20 18Z',a,d,4);else if(loop)o(0,0,16,null,b,9);else path('M-18 -14L12 -20L19 14L-14 18Z',p,d,4)}
 if(i===5){o(1,3,22,d,p,2);o(0,0,19,f);o(0,-1,14,p);sign(-1,.85)}
 if(i===6){o(0,0,14,finish?p:d,d,6);o(0,0,15,null,p,2);for(let t=0;t<4;t++)at(0,0,t*Math.PI/2,()=>r(-1.5,-24,3,13,p));sign(0,.77,finish?d:p)}
 }else{
 stick(26);c.translate(0,-39);
 c.save()
 if(i===0){
 c.rotate(-.085);path('M-43 -15Q-26 -24 17 -20L44 -17L40 -10L45 -7L42 11L44 17Q-10 21 -42 16L-39 8L-44 4Z',d,p,2)
 star(-35,0,5,f);star(35,0,5,f)
 }else if(i===1){
 for(let color of [d,p,f]){let size=color===d?13:color===p?10:8
 for(let x=-32;x<=32;x+=16)for(let y of [-10,10])o(x,y,size,color)
 r(-32-size,-11,64+size*2,22,color)}
 }else if(i===2){
 c.scale(finish?-1:1,1);path('M-43 -20H30L48 0L30 20H-43Z',f,d,4);c.scale(finish?-1:1,1)
 }else if(i===3){
 r(-45,-20,90,40,d,5);r(-43,-18,86,36,p,4);r(-41,-16,82,32,d,3)
 for(let x of [-36,36])o(x,0,2.6,p)
 }else if(i===4){
 c.rotate(finish?.08:-.08);path('M-45 -19H37L48 0L37 19H-45L-38 0Z',f,d,4)
 }else if(i===5){
 path('M-43 -19H43V24L0 16L-43 24Z',d,p,3);path('M-42 -18H42V15L0 10L-42 15Z',f)
 }else{r(-40,-21,80,42,d);r(-37,-18,74,36,f)}
 if(i===2||i===4){
 if(finish)tick(-18,-12,36,24)
 else if(loop)sign(0,1.15)
 else path('M-21 -11L-3 0L-21 11H-8L9 0L-8 -11ZM0 -11L17 0L0 11H13L30 0L13 -11Z',d)
 }else sign(i===5?-3:0,i===5?1:1.18,i===3?p:d)
 c.restore()
 c.translate(0,39);anchor()
 }
 c.restore()
}
