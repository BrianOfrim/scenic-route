const variants=['lantern','stones','blaze','brass','ribbon','inlay','survey','stitch','rails','original','none']
const labels=['Lantern light','Candy enamel','Trail blazes','Brass wire','Folded ribbon','Recessed channel','Survey ticks','Running stitch','Twin rails','Current line','No line']
const details=['A warm, glowing trail and silk pennants.','A smooth enamel stripe between a sprouting leaf and a race flag.','A strip of trail blazes with diamond-shaped trail signs.','Polished wire anchored by two enamel map pins.','Folded golden card and angular paper flags with ink shadows.','A recessed strip with bevelled paper tabs at either end.','A dashed centre and cross ticks with a survey triangle and target.']
const positions={beehive:[[160,511],[1266,745]],camrose:[[700,114],[373,542]],rideau:[[180,177],[1346,916]],cabot:[[614,209]]}
function marker(c,i,who,x,y,scale=1){
c.save();c.translate(x,y);c.scale(scale,scale);c.lineCap='round';c.lineJoin='round'
const dark=['#382333','#503022','#103440','#462e25','#161337','#34485f','#092e4e'][i],paper='#fff5d8',gold='#ffbf38',red='#e7472b',white='#fff',finish=who===1,loop=who===2
function path(d,fill,border,w=2){let p=new Path2D(d);if(fill){c.fillStyle=fill;c.fill(p)}if(border){c.strokeStyle=border;c.lineWidth=w;c.stroke(p)}}
function circle(x,y,r,f,s,w=2){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=f;c.fill();if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke()}}
function rect(x,y,w,h,f){c.fillStyle=f;c.fillRect(x,y,w,h)}
function grid(x,y,w,h,n=4,m=3){rect(x,y,w,h,paper);for(let a=0;a<n;a++)for(let b=0;b<m;b++)if(!((a+b)%2))rect(x+a*w/n,y+b*h/m,w/n+.3,h/m+.3,dark)}
function star(x,y,r){c.save();c.translate(x,y);c.scale(r,r);path('M0 -1 Q.14 -.14 .84 0 Q.15 .12 0 1 Q-.14 .14 -.84 0 Q-.16 -.16 0 -1',paper);c.restore()}
function flag(end,angle){
c.save();c.rotate(angle)
path('M0 0V-58',null,dark,7);path('M0 0V-58',null,paper,3)
let d=end?'M0 -56H39V-28H0Z':i===0?'M0 -56 Q14 -64 30 -55 T55 -56 Q42 -39 26 -40 T0 -30Z':i===4?'M0 -56H47L34 -43L47 -29H0Z':'M0 -56L42 -42L0 -28Z';
if(i===4){c.save();c.translate(4,5);path(d,dark,dark,5);c.restore()}
path(d,i===4?gold:red,dark,7);path(d,i===4?gold:red,paper,3)
if(end)grid(1,-55,37,26)
else if(i===0)star(13,-47,7)
else if(i===4)path('M0 -56L15 -29H0Z','#e38821');
circle(0,-58,3.8,gold,dark,1.8);c.restore()
}
c.shadowColor='#0006';c.shadowBlur=4;c.shadowOffsetY=3
if(i===0||i===1||i===4){
if(i===1&&!finish){
if(loop)flag(true,.78);
 path('M0 0Q-2 -27 7 -47',null,dark,8);path('M0 0Q-2 -27 7 -47',null,paper,3)
 path('M2 -29Q-35 -28 -31 -59Q-4 -60 2 -29 M5 -41 Q8 -78 39 -72 Q39 -42 5 -41','#8ec844',dark,8)
 path('M2 -29Q-35 -28 -31 -59Q-4 -60 2 -29 M5 -41 Q8 -78 39 -72 Q39 -42 5 -41','#85c448',paper,3)
 path('M-18 -48L2 -29 M6 -41L25 -59',null,'#467032',3)
}else if(loop){c.save();c.scale(-1,1);flag(false,.30);c.restore();flag(true,.30)}
else flag(finish,-.08)
circle(0,0,8,dark,paper,3);circle(0,0,3.6,gold)
}else if(i===2){
path('M0 0V-42',null,dark,10);path('M0 0V-42',null,paper,4)
path('M0 -81L33 -48L0 -15L-33 -48Z',gold,dark,8);path('M0 -81L33 -48L0 -15L-33 -48Z',gold,paper,3)
if(loop){path('M-13 -41A15 15 0 1 1 12 -39',null,dark,5);path('M2 -42L8 -29L20 -38Z',dark)}
else if(finish)grid(-14,-59,28,22)
else path('M-8 -62L13 -48L-8 -34Z',dark)
circle(0,0,6,dark,paper,2)
}else if(i===3){
path('M0 0L8 -39',null,dark,9);path('M0 0L8 -39',null,'#ffeab9',4)
circle(9,-44,26,'#ac753b',dark,4);circle(8,-47,24,gold,paper,2)
let g=c.createRadialGradient(2,-56,0,9,-46,23);g.addColorStop(0,finish?'#ff956b':'#7ed6c7');g.addColorStop(.49,finish?'#d83021':'#14776e');g.addColorStop(1,dark);circle(8,-47,20,g)
if(loop)circle(8,-47,10,dark,paper,4);else if(finish)grid(-4,-56,24,18);else path('M2 -58L19 -47L2 -36Z',paper)
circle(-2,-60,3,'#ffffffbb')
}else if(i===5){
let d='M-24 -68H24V-19L0 0L-24 -19Z'
c.save();c.translate(3,5);path(d,'#506982');c.restore()
path(d,finish?'#a83a20':'#2e5971',white,4)
path('M-22 -20L0 -37L22 -20L0 -3Z','#ffffff40')
if(loop)circle(0,-44,11,dark,white,4);else if(finish)grid(-14,-56,28,22);else path('M-7 -58L12 -45L-7 -32Z',white)
}else{
c.shadowColor='transparent'
for(let n of [0,1]){
let col=n?white:dark,w=n?3:8
if(!finish)path('M0 -31L29 20H-29Z',n?null:dark,col,w)
if(finish||loop){circle(0,0,21,n?'transparent':dark,col,w);path('M-32 0H32M0 -32V32',null,col,w)}
}
circle(0,0,7,gold,dark,2)
}
c.restore()
}
