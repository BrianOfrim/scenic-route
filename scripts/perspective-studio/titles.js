const typeNames=[
['Piano collection','Studio signature','End credits','Ink edition','Field recording','Spirit titles','Forest feature'],
['Peach soda','Café awning','Fruit stickers','Day trip','Club patch','Wooden signs','Sunny morning'],
['Park service','Motor tour','Pacific sunset','Block print','Trail pass'],
['Field specimen','Model shop','Brass & enamel','Expedition log','The observatory','Trail diary','Scout patch'],
['Offcuts','Letterpress','Sun stack','Ransom notes','Folded strip','Invitation','Paper fan'],
['Deckle edge','Quiet luxury','Layer cake','Blind emboss','Paper seal','Concertina','Ribbon script'],
['Plan view','The monograph','Transit type','Survey stamp','Elevation','Design annual','City index']
];
const paper='#fff2cf',porcelain='#fffaf1',pine='#102f2d',marine='#102d46',ink='#1b202e',orange='#f55b34',lemon='#ffcf58',rose='#ff9bad',sky='#a9d9ec',mint='#b3ead3',ultra='#242565';
function typeLayer(c,i,n,j,thumb=false,drawRoute=null){
 const t=j.title.trim()||data[i].route,u=t.toUpperCase(),sub=j.place.toUpperCase(),parts=t.split(/\s+/),idx=Math.max(1,Math.floor(parts.length/2)),[a,b]=[parts.slice(0,idx).join(' '),parts.slice(idx).join(' ')],old=j.palette;
 const width=n>=5?[830,706,530,775,665,790,757][i]:[888,586,530,864,530,700,735][i],center=(i===0&&n>=5)||(i===3&&n!==3)||(i===0&&[1,3].includes(n));
 const dark=[pine,'#5a2825',pine,'#242b22',ultra,'#264662',old?'#382e29':'#0a3557'][i];
 const inset=[2,4,4,0,4,3,1][i]===n;
 const W=840,H=260;
 const shadow=(col='transparent',blur=0,dx=0,dy=0)=>{c.shadowColor=col;c.shadowBlur=blur;c.shadowOffsetX=dx;c.shadowOffsetY=dy};
 function path(d,f,s,w=2){const p=new Path2D(d);if(f){c.fillStyle=f;c.fill(p)}if(s){c.lineWidth=w;c.strokeStyle=s;c.stroke(p)}}
 function r(x,y,w,h,f,rad=0,s,sw=2){c.beginPath();c.roundRect(x,y,w,h,rad);if(f){c.fillStyle=f;c.fill()}if(s){c.lineWidth=sw;c.strokeStyle=s;c.stroke()}}
 function circ(x,y,z,f,s,w=2){c.beginPath();c.arc(x,y,z,0,7);if(f){c.fillStyle=f;c.fill()}if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke()}}
 function at(x,y,ang,fn){c.save();c.translate(x,y);c.rotate(ang);fn();c.restore()}
 function font(face,size,gap=0){let [family,weight='400']=face.split('/');c.font=weight+' '+size+'px '+family+', '+(Number(weight)>=500?'BoldZen':'Zen')+', sans-serif';c.letterSpacing=gap+'px'}
 // Use ink bounds rather than baselines so script flourishes share the optical centre.
 function tx(str,face,x,y,w,h,col,gap=0,align='center',stroke,sw=0,fit=0.65){
 if(!str)return; font(face,100,gap);
 const m=c.measureText(str),w0=m.actualBoundingBoxLeft+m.actualBoundingBoxRight,h0=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
 const sx=Math.min(w/Math.max(w0,1),h/h0*1.28),sy=Math.min(h/h0,sx/fit);
 let left=x+(align==='center'?(w-w0*sx)/2:align==='right'?w-w0*sx:0);
 c.save();c.translate(left+m.actualBoundingBoxLeft*sx,y+h/2+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)*sy/2);c.scale(sx,sy);
 if(stroke){c.lineWidth=sw/sx;c.strokeStyle=stroke;c.strokeText(str,0,0)}
 c.fillStyle=col;c.fillText(str,0,0);c.restore()
 }
 function sparkle(x,y,z,f){at(x,y,0,()=>{c.scale(z,z);path('M0 -1 Q.09 -.1 .74 0 Q.09 .1 0 1 Q-.09 .1 -.74 0 Q-.09 -.1 0 -1',f)})}
 function emblem(x,y,k,col){at(x,y,0,()=>{c.scale(k,k);for(let x of [-44,0,44])path('M'+x+' -21l22 21l-22 21l-22 -21Z',col,dark,3)})}
 function sun(x,y,z,color){for(let k=0;k<14;k++)at(x,y,k*Math.PI/7,()=>r(-2,-z-14,4,10,color,2));circ(x,y,z,color)}
 function tag(x,y,w,col=paper,f='DM/800',ls=15,h=24){tx(sub,f,x,y,w,h,col,ls)}
 function base(col){tag(40,213,760,col)}
 function script(face,fill,edge,offset=7){tx(t,face,29,42+offset,782,144,edge,0,'center',edge,13);tx(t,face,29,42,782,144,fill)}
 function loose(word,x,y,w,h,colors,faces,chip=false){
 let ws=[...word].map((v,k)=>{font(faces[k%faces.length],100);return (c.measureText(v).width+(chip?12:0))}),total=ws.reduce((p,q)=>p+q,0);
 ;[...word].forEach((v,k)=>{let z=w*ws[k]/total;at(x+z/2,y+h/2+[1,-6,4,-2,6,-3][k%6],[-.068,.055,-.04,.033,.09,-.07][k%6],()=>{
 if(v!==' '){let color=colors[k%colors.length];if(chip){r(-z/2,-h/2+6,z,h,'#131330');r(-z/2,-h/2,z,h,color,2)}
 let q=chip?z*.80:z*.99;tx(v,faces[k%faces.length],-q/2,-h*.38,q,h*.76,chip?dark:color,0,'center',chip?null:dark,8,.42)}
 });x+=z})}
 c.save();c.lineJoin='round';c.lineCap='round';
 let factor=width/W*(j.typeScale||1);
 if(thumb){c.scale(c.canvas.width/W,c.canvas.height/H);c.translate(420,130);c.scale(.90,.90);c.translate(-420,-130)}
 else if(i!==0||n>=5){
 const x= center?(1536-width*(j.typeScale||1))/2:44,y=1024-36-H*factor;
 if((i===6&&n!==0&&n!==2)||(!inset&&!([1,3,5,6].includes(i)&&n===2))){
 const fade=c.createLinearGradient(0,1024,0,y-90);fade.addColorStop(0,'#041825db');fade.addColorStop(.65,i===6?'#081721ac':'#08172154');fade.addColorStop(1,'#04182500');r(0,y-90,1536,1114-y,fade)
 }
 drawRoute?.();c.translate(x,y);c.scale(factor,factor)
 }
  const light=old?'#fff0cb':'#e7f3fc',med=old?'#567f64':'#36658b';
 const white=porcelain;
  if(n>=5){
 const o=n===5;
 shadow('#08192570',8,0,4)
 if(i===0&&o){
 const book=u.length>1?u[0]+u.slice(1,-1).toLowerCase()+u.slice(-1):u
 tx(book,'Cin',12,50,816,120,white,-3);tx(sub,'DM/500',68,199,704,25,white,14)
 }
 if(i===0&&!o){
 tx(b?a:'','Kai',40,6,760,55,white,-3)
 tx((b||t).toUpperCase(),'Fra/900',25,b?68:42,790,b?119:145,white,-6)
 tx(sub,'DM/600',50,215,740,23,paper,15)
 }
 if(i===1&&o){
 path('M24 100Q23 39 71 42L552 25L530 114L818 110L800 216L289 240L295 166L38 175Z','#ac6645','#5d351f',7)
 for(let x of [52,501,327,775])circ(x,x<300||x===501?98:170,7,paper)
 tx((b?a:t),'Fred',74,54,400,81,paper,-1);tx(b||sub,'Fred',346,126,406,79,lemon,-3)
 if(b)tx(sub,'Fred',25,193,245,24,paper,5)
 }
 if(i===1&&!o){
 circ(116,118,86,lemon);circ(96,113,6,dark);circ(139,113,6,dark);path('M102 135Q116 151 132 135',null,dark,5)
 for(let k=0;k<12;k++)at(116,118,k*Math.PI/6,()=>r(-4,-110,8,16,paper,4))
 tx(t,'Cave',245,44,568,130,white,0,'left');tx(sub,'Fred',247,200,560,29,lemon,6,'left')
 }
 if(i===3&&o){
 tx(t,'Sat',22,30,791,147,paper,0,'left')
 path('M25 202Q313 180 430 198L38 212Z',paper);tx(sub,'Type',448,193,365,26,paper,2,'right')
 }
 if(i===3&&!o){
 r(62,21,714,219,'#292e24',11);r(70,29,698,203,null,7,'#b5c69c',4)
 for(let k=0;k<92;k++){for(let y of [38,221])r(78+7.4*k,y,4,2,paper)}
 for(let x of [115,165,215]){r(x,72,40,108,paper,3);r(x,85,40,7,'#789674');r(x,157,40,7,'#789674')}
 tx(u,'Bar',295,69,444,75,paper,0,'left');tx(sub,'Mono',296,165,440,22,lemon,6,'left')
 }
 if(i===4&&o){
 path('M31 27L797 41L808 196L24 181Z',paper);path('M30 28L134 28L27 126Z',orange);path('M797 41L692 40L804 140Z',mint)
 tx(t,'Ci',84,53,664,106,dark,-2);tx(sub,'Arch',75,216,690,25,paper,10)
 }
 if(i===4&&!o){
 for(let k=-6;k<=6;k++)at(420,960,k*.071,()=>r(-32,-930,64,166,k%2?orange:mint))
 tx(u,'Beb',34,66,772,116,paper,6,'center',dark,7);tx(sub,'Gro/800',32,219,776,25,paper,14)
 }
 if(i===5&&o){
 for(let k=0;k<14;k++)at(32+k*55,121,0,()=>path('M0 0L27 -20L55 0V61L27 41L0 61Z',k%2?med:light,light,2))
 tx(u,'JostLight',33,12,774,75,white,4);tx(sub,'DM/600',62,219,716,22,light,24)
 }
 if(i===5&&!o){
 for(let j=3;j>=0;j--)tx(t,'Yell',23+j*3,17+j*6,786,143,[white,light,med,dark][j])
 r(152,199,536,51,light,25);tx(sub,'Gro/700',183,212,474,23,dark,9)
 }
 if(i===6&&o){
 tx(t,'Corm',12,28,816,137,white,-5)
 r(24,190,790,2,white);tx(sub,'DM/400',29,210,780,26,white,17,'right')
 }
 if(i===6&&!o){
 tx((b?a:t).toUpperCase(),'Gro/900',26,12,528,109,white,-7,'left')
 if(b)tx(b.toUpperCase(),'Gro/900',26,130,528,109,white,-7,'left')
 r(566,17,5,221,orange)
 sub.split(',').slice(0,3).forEach((v,k)=>tx(v.trim(),'Mono',598,55+46*k,220,32,white,3,'left'))
 }
 c.restore();return
 }
 if(i===0){
 const black=n===0||n===3,fg=black?'#122326':'#fffdf4';
 const size=[461,640,600,508,720][n]*(j.typeScale||1),scale=size/W;
 if(thumb){
 c.canvas.style.background=black?'#e9f1ec':'#203d34';
 if(black)r(-60,-30,960,320,'#e9f1ec')
 }else{
 const x=[(1536-size)/2,60,(1536-size)/2,60,65][n],y=[29,1024-54-H*scale,1024-54-H*scale,48,1024-58-H*scale][n];
 c.save();c.translate(x+size*.5,y+scale*117);c.scale(1,n===0?.43:.55);
 let fog=c.createRadialGradient(0,0,0,0,0,size*.98);
 let tone=black?'242,248,238':'3,26,36';
 for(let [v,alpha] of [[0,.91],[.36,.8],[.57,.57],[.8,.16],[1,0]])fog.addColorStop(v,'rgba('+tone+','+alpha+')');
 r(-size,-size,size*2,size*2,fog);c.restore();drawRoute?.();c.translate(x,y);c.scale(scale,scale)
 }
 if(n===0){
 tx(u,'DM/300',44,sub?41:68,752,111,fg,-2);
 tx(sub,'DM/300',51,172,738,46,fg,4)
 }else if(n===1){
 tx(u,'DM/550',42,sub?32:69,756,116,fg,-4);
 if(sub){r(42,162,756,4,fg);tx(sub,'DM/400',42,180,756,46,fg,14)}
 }else if(n===2){
 tx(u,'JostLight',13,sub?44:73,814,114,fg,2);
 tx(sub,'DM/400',30,196,780,29,fg,24)
 }else if(n===3){
 tx(sub,'DM/500',40,39,760,33,fg,15,'left');
 if(sub)r(40,89,760,2,fg)
 tx(u,'JostLight',40,sub?106:69,760,117,fg,3,'left')
 }else{
 tx(t,'DM/300',15,sub?46:65,810,130,fg,-4,'left');
 tx(sub,'DM/400',20,201,800,29,fg,15,'left')
 }
 c.restore();return
 }

 if(i===1){
 if(n===0){at(420,132,-.05,()=>{c.translate(-420,-132);tx(t,'Lil',29,54,782,123,dark,-1,'center',dark,33);tx(t,'Lil',29,43,782,123,'#ff7a75',-1,'center',paper,22);sparkle(49,28,22,lemon);sparkle(791,182,25,white);r(150,190,540,55,dark,28);tag(172,205,496,paper,'Fred',10,25)})}
 if(n===1){shadow('#44221d88',8,1,8);r(47,44,746,194,'#fff4d9',40,dark,6);shadow();for(let k=0;k<13;k++)r(49+k*57,21,57,54,k%2?'#ffddd0':'#e74b42',[8,8,27,27]);tx(t,'Lob',73,85,693,88,dark);tag(69,191,702,'#ae4032','Fred',12,24)}
 if(n===2){loose(t,30,62,780,126,[lemon,rose,mint,white],['Lil','Fred','Bowl']);r(132,195,576,54,paper,30);tag(151,210,538,dark,'Fred',8,24);for(let x of [90,750]){circ(x,35,23,'#ef6150',paper,5);at(x,13,.52,()=>r(0,-18,28,16,'#659646',8,paper,3))}}
 if(n===3){shadow('#381b2b',4,0,8);script('Pac',lemon,dark);tag(70,214,700,white,'Fred',16,25);sparkle(32,49,21,white);sparkle(793,31,16,white)}
 if(n===4){r(30,21,780,218,'#194d43',102,paper,10);r(45,36,750,188,null,90,'#ace1a6',3);tx(t,'Fred',80,61,675,89,lemon,-3);tag(110,167,620,white,'Fred',7,25);for(let x of [105,735])sparkle(x,175,14,paper)}
 }
 if(i===2){
 if(n===0){sun(86,46,24,lemon);r(138,46,658,5,paper);tx(u,'Bar',29,85,783,113,dark,0,'left');tx(u,'Bar',21,78,783,113,paper,0,'left');tx(sub,'DM/800',24,214,780,27,lemon,11,'left')}
 if(n===1){at(416,139,-.075,()=>{c.translate(-416,-139);script('Lob',lemon,'#172e36',9);path('M23 204L795 181L772 233L52 249Z',orange);tx(sub,'Bar',63,199,690,32,white,10)})}
 if(n===2){let o=['#f5b339','#ed783a','#c84629'];for(let k=0;k<3;k++)r(25,40+k*16,765,12,o[k]);tx(u,'Beb',18,107,793,94,white,4,'left',null,0,.9);tx(sub,'Mono',22,220,766,24,paper,7,'left')}
 if(n===3){tx(a.toUpperCase(),'Arch',23,b?11:55,455,b?105:137,paper,0,'left');tx(b.toUpperCase(),'Arch',23,132,455,105,lemon,0,'left');r(505,17,5,220,paper);emblem(658,83,1.42,white);tx(sub.split(',')[0],'Bar',542,139,247,37,white,4);tx(sub.split(',').slice(1).join(','),'Bar',542,190,247,31,white,4)}
 if(n===4){r(23,21,787,222,paper,9);r(34,32,765,200,null,4,dark,4);r(49,46,117,171,orange);emblem(107,145,.8,paper);circ(104,87,21,lemon);tx(u,'Beb',189,54,580,107,dark,3);r(190,171,572,4,dark);tx(sub,'Bar',191,185,573,29,dark,5)}
 }
 if(i===3){
 if(n===0){shadow('#151a15aa',14,1,9);r(50,67,740,167,'#f2e6c6',3);shadow();r(64,80,712,140,null,0,'#836646',1.7);r(193,79,1.5,141,'#836646');tx('01','Type',83,118,90,56,'#a74129');tx(t,'Fra/630',215,93,530,73,dark,-3,'left');tx(sub,'Mono',219,178,511,22,'#754431',7,'left')}
 if(n===1){shadow('#071606',7,0,3);emblem(420,51,.98,lemon);tx(u,'Bun',30,90,780,86,paper,2);r(62,214,107,3,lemon);r(671,214,107,3,lemon);tag(187,200,466,paper,'Bar',14,28)}
 if(n===2){const brass=c.createLinearGradient(100,0,690,260);['#af7842','#ffda88','#c58c4c','#f6cf79'].forEach((s,k)=>brass.addColorStop(k/3,s));shadow('#130d09bb',13,0,9);r(49,50,742,179,brass,22);shadow();r(59,60,722,159,'#142f29',15);r(65,66,710,147,null,12,'#dab47a',2);for(let x of [89,751]){circ(x,139,9,brass);path('M'+(x-5)+' 143l10 -8',null,dark,2)}tx(u,'Fra/800',119,87,602,68,brass,0);tag(121,171,598,paper,'DM/800',18,19)}
 if(n===3){shadow('#101d0e',7,0,3);tx(sub,'Mono',33,32,659,26,lemon,14,'left');tx(t,'Play',20,88,760,123,white,-3,'left');r(23,238,735,3,white);for(let q=0;q<=40;q++)r(23+q*18.3,q%5?231:219,2,q%5?9:21,white)}
 if(n===4){shadow('#01191d',9,0,3);let hue='#ffecc8';for(let k=0;k<19;k++)at(420,127,(k-9)*.1,()=>r(-1,-117,2,k%3?6:13,hue));emblem(420,79,.71,hue);tx(t,'Corm',40,106,760,91,white,-3);tag(70,219,700,hue,'DM/700',23,19)}
 }
 if(i===4){
 const colors=old?['#ff816e',mint,lemon,paper]:[lemon,paper,'#ff7856',mint];
 if(n===0){loose(u,32,44,775,155,colors,['Arch','Bowl','Bun']);path('M42 195L777 189L758 233L25 244Z',ultra);tag(50,205,696,white,'Gro/800',10,25)}
 if(n===1){for(let k=4;k>=0;k--)tx(u,'Bowl',23+k*5,45+k*9,760,91,[paper,orange,'#cd3055',ultra,dark][k],-3,'left');tx(sub,'Mono',25,207,755,28,white,4,'left')}
 if(n===2){for(let k=0;k<4;k++)circ(127,135+k*6,93,['#22114d','#ef5127',orange,lemon][k]);path('M24 165L116 136L212 158L225 199L132 236L28 210Z',ultra);tx(a.toUpperCase(),'Arch',236,b?15:42,558,b?81:130,paper,-4,'left');tx(b.toUpperCase(),'Arch',234,107,558,84,lemon,-4,'left');tx(sub,'Gro/900',237,214,564,26,white,6,'left')}
 if(n===3){loose(u,24,60,783,119,colors,['Bar','Bowl','Ultra','Arch'],true);tx(sub,'Mono',45,210,755,24,paper,8)}
 if(n===4){path('M16 80L789 18L816 152L35 218Z',dark);path('M6 71L781 12L808 141L25 203Z',lemon);path('M617 26L712 150L805 141L783 12Z','#ff9343');at(402,103,-.08,()=>tx(t,'Mark',-357,-51,718,102,ultra,-2));path('M146 189L716 155L754 223L136 250Z',paper);at(443,202,-.06,()=>tx(sub,'Gro/900',-270,-15,539,31,dark,6))}
 }
 if(i===5){

 if(n===0){shadow('#031e3b55',12,3,10);path('M4 66L104 48L290 56L443 34L660 49L806 40L821 220L621 228L504 220L270 244L14 237Z',light);shadow();tx(t,'Fi/550',39,76,740,84,med,-3);tag(69,182,694,dark,'DM/700',20,23)}
 if(n===1){shadow('#18333e',9,0,5);tx(t,'Ci',20,49,790,129,white,-1);r(352,195,130,2,paper);tag(80,216,680,white,'DM/600',24,19)}
 if(n===2){for(let k=4;k>=0;k--)tx(t,'Fra/900',24+6*k,52+k*7,756,102,[light,'#97c3cf','#609db1',med,dark][k],-4,'left',k===4?dark:null,5);tx(sub,'DM/800',31,211,743,22,white,16,'left')}
 if(n===3){shadow('#10253375',18,2,7);r(18,39,793,197,light,3);shadow();r(30,51,769,173,null,2,white,4);tx(t,'Fra/770',45,77,736,83,white,-2);tx(t,'Fra/770',42,73,736,83,med,-2);tag(62,184,717,dark,'Gro/700',19,18)}
 if(n===4){shadow('#132d3b88',8,0,6);r(81,70,708,147,light,12);circ(123,141,101,light);shadow();circ(123,141,88,med);circ(123,141,78,med,light,2);for(let k=0;k<8;k++)at(123,141,k*Math.PI/4,()=>path('M0 0L-18 -41L0 -65L16 -44Z',light,med,2));tx(t,'Corm',236,90,521,70,dark,-1);tag(240,176,509,med,'DM/800',12,17)}
 }
 if(i===6){
 const chalk=['#e6f7ff','#fff6db','#fffbe9','#fff6dd','#deedff'][old],accent=['#a2e6ff','#ffdb99','#e3ffcb','#ffdb94','#ffcd84'][old];
 if(n===0){r(21,39,790,188,dark);r(33,50,766,166,null,0,chalk,2);r(608,50,2,166,chalk);r(33,158,766,2,chalk);tx(u,'Beb',49,66,538,78,chalk,4,'left');tx(sub,'Mono',52,178,516,22,chalk,10,'left');tx('01','Gro/700',633,74,140,69,accent);tx('SHEET','Mono',622,179,161,20,chalk,10)}
 if(n===1){r(12,43,23,191,orange);tx(t,'Gro/650',62,40,751,113,white,-6,'left');tx(sub,'Mono',66,185,593,28,accent,2,'left');path('M740 212L794 158M748 158H794V205',null,white,6)}
 if(n===2){r(21,50,788,161,chalk,3);r(21,50,153,161,old?'#c45123':'#2358a4');circ(96,131,54,null,white,5);tx(u[0],'Gro/800',55,101,80,60,white);tx(t,'DM/900',195,72,589,72,dark,-5,'left');tx(sub,'Mono',200,165,585,23,dark,6,'left')}
 if(n===3){shadow('#162740',7,0,2);for(let x of [26,795])for(let y of [47,201]){r(x-17,y,34,2,chalk);r(x,y-17,2,34,chalk)}tx(u,'Mono',54,82,703,76,white,-3);tag(129,195,566,accent,'Mono',9,23)}
 if(n===4){tx(u,'Bar',20,42,754,121,chalk,1,'left');r(20,177,761,3,white);for(let x of [23,780])path('M'+(x-12)+' 192l24 -27',null,white,4);tx(sub,'Mono',21,202,730,24,accent,14,'left');r(664,202,114,24,chalk);for(let x=668;x<778;x+=12)r(x,202,5,24,dark)}
 }
 c.restore()
}
