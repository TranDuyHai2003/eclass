/* Bốn cảnh Việt Nam vẽ bằng SVG, mỗi dạng một cảnh: Hạ Long, cầu Long Biên, Sa Pa, sân trường mùa phượng.
   Trả về ruột svg, khung 1200x200. Nhóm .xe chạy theo số câu đã làm (data-k là độ dốc). */
export function sceneSvg(i: number): string {let sd=57+i*131,o='';const r=()=>(sd=(Math.imul(1664525,sd)+1013904223)>>>0)/4294967296,a=(t:string)=>{o+=t},n1=(x:number)=>(+x).toFixed(1),
re=(x:number,y:number,w:number,h:number,f:string,e='')=>a(`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${f}" ${e}/>`),ci=(x:number,y:number,k:number,f:string,e='')=>a(`<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(k)}" fill="${f}" ${e}/>`),pa=(d:string,f:string,e='')=>a(`<path d="${d}" fill="${f}" ${e}/>`),
net=(d:string,c:string,w:number,e='')=>a(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${e}/>`),
gr=(id:string,c:[string,number?,number?][],ng?:number)=>a(`<linearGradient id="tranh-${id}${i}" ${ng?'':'x2="0" y2="1"'}>${c.map((q,j)=>`<stop offset="${q[1]??j/(c.length-1)}" stop-color="${q[0]}" stop-opacity="${q[2]??1}"/>`).join('')}</linearGradient>`),
ha=(id:string,c:string)=>a(`<radialGradient id="tranh-${id}${i}"><stop stop-color="${c}" stop-opacity=".9"/><stop offset=".3" stop-color="${c}" stop-opacity=".4"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`),
u=(id:string)=>`url(#tranh-${id}${i})`,
dai=(x:number,y:number,w:number,f:string,op:number)=>{for(let j=0;j<3;j++){const k=w*(1-j*.24),dx=(r()-.5)*w*.5;re(x+dx,y+j*5.5,k,4.6,f,`rx="2.300" opacity="${op}"`)}},
sao=(n:number,h:number)=>{for(let j=0;j<n;j++)ci(r()*1200,r()*h,.45+r()**3*1.4,'#fff',`opacity="${(.3+.7*r()).toFixed(2)}"`)};
a('<defs>');
if(i==0){
 gr('t',[['#40479f',0],['#9a66b8',.26],['#f08a8f',.5],['#ffc98a',.68]]);gr('b',[['#ffb48c'],['#b56fa6',.35],['#454a97']]);ha('h','#fff0bd');
 gr('d',[['#5f7f7a'],['#4b4f86',.6],['#6b5a97']]);gr('e',[['#3f6a63'],['#2f3b70',.7],['#4a4584']]);a('</defs>');
 re(0,0,1200,142,u('t'));a('<g class="mat">');ci(720,124,140,u('h'));ci(720,120,25,'#fff6d8');a('</g>');
 for(const q of [[420,34,120],[620,58,90],[860,36,130],[1090,56,110]] as [number,number,number][])dai(...q,'#ffd3bd',.55);
 const dao=(x:number,w:number,h:number,f:string,op=1)=>{const y=142;let d=`M${n1(x)} ${y}`,p=x;const so=2+Math.floor(r()*2);for(let j=0;j<so;j++){const b=w/so*(.85+.3*r()),c=h*(j==1||so<2?1:.55+.35*r());d+=`C${n1(p+b*.04)} ${n1(y-c*.75)} ${n1(p+b*.18)} ${n1(y-c)} ${n1(p+b*.46)} ${n1(y-c)}S${n1(p+b*.9)} ${n1(y-c*.7)} ${n1(p+b)} ${n1(j<so-1?y-h*.22:y)}`;p+=b}
  pa(d+'Z',f,`opacity="${op}"`);a(`<g transform="translate(0 284) scale(1 -1)" opacity="${op*.28}"><path d="${d}Z" fill="${f}"/></g>`)};
 for(let j=0;j<9;j++)dao(300+j*105+r()*40,60+r()*55,18+r()*26,'#c58aab',.55);
 for(const q of [[250,120,44],[440,80,36],[850,120,58],[1000,90,40],[1130,110,52]] as [number,number,number][])dao(...q,'#8a6aa8',.85);
 re(0,142,1200,58,u('b'));
 for(const q of [[250,120,44],[850,120,58],[1000,90,40]] as [number,number,number][])pa(`M${q[0]+8} 142h${q[1]-16}l-22 ${q[2]*.6}h-${q[1]*.4}z`,'#6f5a9c','opacity=".2"');
 a('<g class="mat">');for(let j=0;j<30;j++){const t=j/30,w=(8+t*46)*(.4+r());re(720-w/2+(r()-.5)*(8+44*t),145+t*52,w,1.3+t,'#fff3cf',`rx="1" opacity="${(.95-.6*t).toFixed(2)}"`)}a('</g>');
 for(let j=0;j<46;j++)re(r()*1200,148+r()*48,16+r()*46,1.2,'#ffe0cf',`rx=".6" opacity="${(.12+.25*r()).toFixed(2)}"`);
 dao(1010,150,104,u('e'));dao(1118,130,70,u('d'));
 re(1000,141,200,2.4,'#ffd9b8','opacity=".5"');
 a('<g class="xe" data-d="480" data-x="430"><g transform="translate(0 146)">');
 pa('M-46 0Q0 7 48-3L38 11Q0 16-36 11Z','#5b2f3c');pa('M-46 0Q0 7 48-3L46 0Q0 10-44 3Z','#a5563f');
 const buom=(x:number,h:number,w:number,f:string,g:string)=>{pa(`M${x} 0V${-h}Q${x+w*.95} ${-h*.86} ${x+w} ${-h*.12}Q${x+w*.5} ${-h*.02} ${x} -5Z`,f);for(let k=1;k<5;k++)net(`M${x} ${n1(-h+k*h*.19)}Q${n1(x+w*.55)} ${n1(-h*.93+k*h*.19)} ${n1(x+w*(.62+k*.09))} ${n1(-h*.78+k*h*.17)}`,g,1.100);net(`M${x} 2V${-h-4}`,'#5b2f3c',1.800)};
 buom(-30,38,22,'#e4684f','#a53f42');buom(-6,58,34,'#f17d58','#b5484a');buom(26,32,16,'#e4684f','#a53f42');
 re(-26,14,54,2,'#5b2f3c','opacity=".35" rx="1"');re(-16,18,34,1.600,'#f17d58','opacity=".4" rx="1"');a('</g></g>');
 for(const[x,y,k]of[[560,34,1],[584,44,.8],[606,31,.7]])net(`M${x-9*k} ${y}q${5*k}-${6*k} ${9*k} 0q${4*k}-${6*k} ${9*k} 0`,'#59407f',1.800,'stroke-linecap="round"')}
if(i==1){
 gr('t',[['#2f3a92',0],['#7a58b4',.28],['#e6799a',.52],['#ffb988',.7]]);gr('k',[['#ffd98a'],['#ffab6b']]);ha('h','#ffe3a8');gr('b',[['#f29a8c'],['#8a5aa6',.45],['#3a3c86']]);gr('p',[['#ffe7a3',0,.65],['#ffe7a3',1,0]],1);a('</defs>');
 re(0,0,1200,160,u('t'));sao(60,40);ci(980,132,120,u('h'));ci(980,128,22,'#fff2cd');for(const q of [[520,30,120],[760,52,110],[1080,32,120],[330,56,90]] as [number,number,number][])dai(...q,'#ffc0b4',.45);
 let x=0;while(x<1200){const w=16+r()*30,h=8+r()**2*34;re(x,150-h,w,h,r()<.5?'#a8629f':'#8f5aa0','opacity=".8"');for(let p=x+4;p<x+w-5;p+=7)for(let q=154-h;q<146;q+=8)if(r()<.35)re(p,q,3,3.500,'#ffd98a','opacity=".85"');x+=w+r()*8}
 re(0,150,1200,50,u('b'));for(let j=0;j<70;j++)re(r()*1200,154+r()*44,14+r()*50,1.300,r()<.6?'#ffd0b4':'#6d5cae',`rx=".6" opacity="${(.2+.35*r()).toFixed(2)}"`);
 for(let j=0;j<14;j++){const t=j/14;re(980-(12+t*30)*(.5+r()*.5),153+t*44,(14+t*50)*(.5+r()*.6),1.600,'#fff0c4',`rx=".8" opacity="${(.9-.6*t).toFixed(2)}"`)}
 a('<g class="xe" data-d="560" data-x="450">');for(let j=0;j<4;j++){const v=-j*74;re(v-71,112,71,24,'#eef0ff','rx="5"');re(v-71,125,71,11,'#d8504f','rx="3"');for(let q=0;q<5;q++)re(v-65+q*12.600,115.500,9,8,u('k'),'rx="1.600"')}pa('M-7 112q17 2 20 24H-7Z','#d8504f');pa('M-4 115.500q10 2 13 9H-4Z','#ffe3a0');pa('M13 128L140 110V138Z',u('p'));a('</g>');
 // giàn thép cầu Long Biên
 const T='#2b2a63',S=200;let tr='',du='',db='';const ca='';for(let k=-1;k<7;k++){const c=k*S+40;tr+=`${k<0?'M':'L'}${c} 70`;for(let j=1;j<=10;j++){const q=j/10,y=70+38*Math.sin(Math.PI*q)**.8;tr+=`L${n1(c+q*S)} ${n1(y)}`}for(let j=0;j<10;j++){const q=j/10,y=70+38*Math.sin(Math.PI*q)**.8,q2=(j+1)/10,y2=70+38*Math.sin(Math.PI*q2)**.8;du+=`M${n1(c+q*S)} ${n1(y)}V138`;db+=j<5?`M${n1(c+q*S)} ${n1(y)}L${n1(c+q2*S)} 138`:`M${n1(c+q*S)} 138L${n1(c+q2*S)} ${n1(y2)}`}}
 net(tr,T,3.200,'stroke-linejoin="round"');net(du,T,1.700);net(db,T,1.100,'opacity=".8"');re(0,136,1200,6,T);re(0,142,1200,2,'#8f86d8');
 for(let k=0;k<7;k++){const c=k*S+40;net(`M${c} 70V138`,T,4);pa(`M${c-3} 70L${c} 58L${c+3} 70Z`,T);pa(`M${c-11} 144h22l5 56h-32z`,'#3a3a78');pa(`M${c-11} 144h9l-2 56h-12z`,'#5a57a0');ci(c,57,2,'#ffe3a0')}}
if(i==2){
 gr('t',[['#0b1346',0],['#22398f',.5],['#5b7fd0',.86],['#93b8ea',1]]);ha('h','#fff3cf');ha('l','#ffb45c');gr('n',[['#6f95d8'],['#35559f']]);gr('m',[['#3b5fae'],['#1f3a80']]);gr('r',[['#8fb6ec',0,.95],['#3f66b8',1,.95]],1);a('</defs>');
 re(0,0,1200,200,u('t'));sao(230,120);ci(700,46,82,u('h'));ci(700,46,21,'#fff6da');ci(693,41,4,'#efdcae','opacity=".7"');ci(706,52,3,'#efdcae','opacity=".7"');ci(703,38,2,'#efdcae','opacity=".7"');
 net('M250 24l66 19','#fff',1.600,'opacity=".6" stroke-linecap="round"');ci(317,43.500,2,'#fff');
 pa('M0 128L90 104L170 120L290 84L380 112L470 92L560 118L660 100L760 76L830 48L868 34L902 56L960 80L1040 66L1110 92L1200 72V200H0Z',u('n'));
 pa('M868 34L830 48L800 60L822 62L838 58L852 68L866 60L884 70L892 62L912 61L902 56Z','#eaf2ff');pa('M868 34L902 56L912 61L892 62L884 70L872 60Z','#c3d6f5');pa('M290 84L262 93L280 95L292 92L306 97L318 93Z','#dce9ff','opacity=".85"');
 for(const[q,y,w]of[[180,116,260],[620,108,300],[960,104,260]])a(`<ellipse cx="${q}" cy="${y}" rx="${w/2}" ry="7" fill="#cfe0fb" opacity=".32"/>`);
 pa('M0 156Q140 126 300 146T600 134T860 128T1200 118V200H0Z',u('m'));
 // cáp treo
 net('M300 118L1200 40','#c9d8f6',1.300,'opacity=".8"');for(const q of[520,1010]){const y=118-(q-300)*78/900;net(`M${q} ${n1(y)}L${q-6} 150M${q} ${n1(y)}L${q+6} 150M${q-7} ${n1(y)}h14`,'#9fb7e6',2)}
 // ruộng bậc thang
 for(let j=0;j<9;j++){const y=134+j*8.200;pa(`M${560-j*46} 200C${640-j*40} ${n1(y+16)} ${760-j*16} ${n1(y+17)} ${860} ${n1(y+6)}S${1040} ${n1(y-4)} 1200 ${n1(y-9)}V200Z`,j%2?u('r'):'#1c3678');net(`M${560-j*46} 200C${640-j*40} ${n1(y+16)} ${760-j*16} ${n1(y+17)} ${860} ${n1(y+6)}S${1040} ${n1(y-4)} 1200 ${n1(y-9)}`,'#142a63',1.600)}
 for(let j=0;j<10;j++){const h=20+r()*22,q=r()<.5?r()*420:1150+r()*50;pa(`M${n1(q)} ${n1(200-h)}l${n1(h*.17)} ${n1(h*.36)}h-${n1(h*.07)}l${n1(h*.15)} ${n1(h*.32)}h-${n1(h*.08)}l${n1(h*.13)} ${n1(h*.4)}h-${n1(h*.6)}l${n1(h*.13)}-${n1(h*.4)}h-${n1(h*.08)}l${n1(h*.15)}-${n1(h*.32)}h-${n1(h*.07)}z`,'#0d1c4d')}
 // nhà sàn
 a('<g transform="translate(1040 146)">');ci(0,2,58,u('l'));pa('M-40-2L-24-28H24L40-2Z','#3a2b4a');pa('M-24-28H24L40-2H8Z','#54395a');re(-29,-2,58,20,'#7b4a45');re(-29,-2,58,3,'#4a2f45');for(const q of[-22,-5,12])re(q,3,11,11,'#ffd67c','rx="1"');for(const q of[-27,-10,8,25])re(q-1.500,18,3,13,'#4a2f45');re(-34,17,68,3,'#5c3b46');a('</g>');
 a('<g class="xe" data-d="600" data-x="430" data-k="-.0867"><g transform="translate(0 144)"><path d="M0 0V11" stroke="#e8eefc" stroke-width="2"/><rect x="-5" y="-2.500" width="10" height="4" rx="2" fill="#e8eefc"/><path d="M-16 13Q-15 10-11 10H11Q15 10 16 13L18 26Q18 33 11 33H-11Q-18 33-18 26Z" fill="#ff7062"/><path d="M-13 14H-2V24H-15ZM2 14H13L15 24H2Z" fill="#ffe9a8"/></g></g>')}
if(i==3){
 gr('t',[['#5b9be6',0],['#a9d3f5',.45],['#ffeccb',.85]]);ha('h','#fff6d0');gr('d',[['#f3d6a4'],['#e2b57c']]);gr('w',[['#ffd772'],['#f6bd4e']]);a('</defs>');
 re(0,0,1200,200,u('t'));ci(560,70,130,u('h'));for(const q of [[360,34,120],[600,50,100],[780,28,120]] as [number,number,number][])dai(...q,'#fff',.8);
 pa('M0 150Q100 128 220 140T460 132T700 140V200H0Z','#a5cfc0');for(let j=0;j<34;j++)ci(j*24+r()*10,152-r()*6,9+r()*9,j%3?'#67ab8c':'#7dbb98');
 re(0,158,1200,42,u('d'));for(let j=0;j<40;j++)re(r()*1200,166+r()*32,12+r()*34,1.300,'#c9945c',`rx=".6" opacity="${(.15+.25*r()).toFixed(2)}"`);
 // dãy nhà hai tầng tường vàng
 a('<g transform="translate(700 0)">');re(0,72,420,88,u('w'));pa('M-10 74L14 50H406L430 74Z','#c9553f');for(let j=0;j<34;j++)net(`M${20+j*11.600} 50l${n1((j-16)*.6)} 24`,'#a9412f',1,'opacity=".5"');re(-10,72,440,4,'#fff3d6');re(0,112,420,5,'#fff3d6');
 for(let f=0;f<2;f++){const y=78+f*41;re(0,y,420,33,'#c98a34','opacity=".35"');for(let j=0;j<8;j++){const q=8+j*52;if(j==3||j==4)continue;re(q+4,y+5,15,20,'#3f7fa6','rx="1"');re(q+24,y+5,15,20,'#3f7fa6','rx="1"');net(`M${q+11.500} ${y+5}v20M${q+31.500} ${y+5}v20M${q+4} ${y+12}h15M${q+24} ${y+12}h15`,'#e9f6fb',1.300)}
  for(let j=0;j<=8;j++)re(j*52-2,y-4,5,41,'#ffe9b8');re(0,y+23,420,2,'#fff3d6');for(let j=0;j<70;j++)re(j*6,y+25,1.300,9,'#fff3d6')}
 re(160,40,104,120,'#ffdf8c');pa('M150 42L212 14L274 42Z','#d9634a');pa('M166 40L212 20L258 40Z','#ffe9b8');ci(212,58,13,'#a9412f');ci(212,58,10.500,'#fff');net('M212 51v7l5 3','#3a2b4a',1.800);pa('M186 160v-40a26 24 0 0 1 52 0v40z','#a9682f');pa('M190 160v-39a22 21 0 0 1 44 0v39z','#5a3a4a');re(168,78,88,13,'#fff7e2','rx="2"');for(let j=0;j<9;j++)re(174+j*8.700,82.500,j%4==3?0:6,4,'#c9553f');a('</g>');
 // cột cờ
 re(652,34,3.500,132,'#f4f7ff');re(640,162,28,5,'#d9634a');pa('M655.500 36q14-6 26 0t26 0v32q-14 6-26 0t-26 0z','#e2322f');a('<path transform="translate(681.500 52) scale(1.050)" d="M0-9l2.100 6.200h6.500l-5.300 3.900 2 6.300L0 3.600-5.300 7.400l2-6.300-5.300-3.900h6.500z" fill="#ffdf3d"/>');
 // cây phượng
 a('<g transform="translate(1140 0)">');net('M4 172Q-2 130 6 104M4 128Q-22 108-46 92M5 118Q30 98 52 84','#6b4436',8,'stroke-linecap="round"');
 const tan=(m:number,c:string[],kx:number,ky:number,cy:number)=>{for(let j=0;j<m;j++){const g=r()*6.283,q=Math.sqrt(r());ci(2+Math.cos(g)*q*kx,cy+Math.sin(g)*q*ky,5+r()*8,c[Math.floor(r()*c.length)])}};
 tan(60,['#2f7f55','#3c9563'],92,34,74);tan(120,['#e8412f','#f45c3c','#d42f2f'],96,34,66);tan(34,['#ff8455','#ff9d5c'],80,22,54);a('</g>');
 for(let j=0;j<46;j++)a(`<ellipse cx="${n1(1010+r()*190)}" cy="${n1(172+r()*24)}" rx="3" ry="1.500" fill="#e8412f" opacity=".8"/>`);
 // xe đạp dưới gốc cây
 a('<g transform="translate(1062 172)" fill="none" stroke="#34406e" stroke-width="1.900"><circle cx="-15" cy="4" r="9.500"/><circle cx="15" cy="4" r="9.500"/><path d="M-15 4L-6-10H9L0 4H-15M-6-10L0 4M9-10L15 4M9-10L7-15H13M-9-12h7" stroke="#2b50e3"/></g>');
 a('<g class="xe" data-d="150" data-x="430"><g transform="translate(0 62) scale(.36)"><path d="M-103-5L110-78-15 22Z" fill="#fff"/><path d="M-15 22L110-78-27 71Z" fill="#82aeff"/><path d="M-27 71L9 38 110-78Z" fill="#4a68c4"/><path d="M-6 30L110-78 54 66Z" fill="#ffce57"/></g></g>')}
return o}
