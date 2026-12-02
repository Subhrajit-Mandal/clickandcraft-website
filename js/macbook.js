/* =========================================================
   Click & Craft — hero: the laptop that opens and ranks you #1
   Scroll drives window.heroProgress (0..1), set by the home page script.
   ========================================================= */
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const host=document.getElementById('mac');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const small=()=>innerWidth<720;

let renderer;
try{
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
}catch(e){
  document.documentElement.classList.add('no-webgl'); window.CC&&CC.ready(); throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio,small()?2:1.75));
renderer.setSize(host.clientWidth,host.clientHeight);
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.0;
renderer.outputColorSpace=THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);
window.CC&&CC.setProgress(60);

const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(30,host.clientWidth/host.clientHeight,.5,45);
const pmrem=new THREE.PMREMGenerator(renderer);
scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;

/* ---------- lights ---------- */
const key=new THREE.SpotLight(0xfff0e8,90,0,.55,1,1.6); key.position.set(2.4,6.5,4.5); key.target.position.set(0,0,0); scene.add(key,key.target);
const rim=new THREE.PointLight(0xff5a8a,30,14,1.8); rim.position.set(-3.2,2.2,-3); scene.add(rim);
const rim2=new THREE.PointLight(0xff8fb0,16,12,1.8); rim2.position.set(3.4,1.2,-2.4); scene.add(rim2);
const glow=new THREE.PointLight(0xffe9f0,0,6,2); glow.position.set(0,1.1,-.2); scene.add(glow);
scene.add(new THREE.AmbientLight(0xffffff,.18));

/* ---------- textures ---------- */
const loadImg=src=>new Promise(r=>{const i=new Image(); i.onload=()=>r(i); i.onerror=()=>r(null); i.src=src;});
const logoImg=await loadImg('assets/logo.png');

function keyboardTexture(){
  const c=document.createElement('canvas'); c.width=2048; c.height=820; const g=c.getContext('2d');
  g.clearRect(0,0,c.width,c.height);
  const rows=[14,14,14,13,12], pad=18, kh=130;
  g.fillStyle='#1a1719';
  rows.forEach((n,r)=>{
    const w=(c.width-pad*(n+1))/n;
    for(let i=0;i<n;i++){
      let x=pad+i*(w+pad), y=pad+r*(kh+pad), ww=w;
      if(r===4){ // space row
        const sizes=[1,1,1,1.3,5.2,1.3,1,1,1]; const tot=sizes.reduce((a,b)=>a+b,0);
        const unit=(c.width-pad*(sizes.length+1))/tot; let xx=pad;
        g.beginPath(); sizes.forEach(s=>{ g.roundRect(xx,y,unit*s,kh,14); xx+=unit*s+pad; }); g.fill(); return;
      }
      g.beginPath(); g.roundRect(x,y,ww,kh,14); g.fill();
    }
  });
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=8; return t;
}

function radialTexture(stops,size=512){
  const c=document.createElement('canvas'); c.width=c.height=size; const g=c.getContext('2d');
  const gr=g.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2);
  stops.forEach(([o,col])=>gr.addColorStop(o,col)); g.fillStyle=gr; g.fillRect(0,0,size,size);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}

/* ---------- the screen: a living canvas ---------- */
const SW=small()?1280:1600, SH=Math.round(SW*1300/2048);
const sc=document.createElement('canvas'); sc.width=SW; sc.height=SH;
const sg=sc.getContext('2d');
const S=SW/2048; sg.scale(S,S);           // draw in 2048-space, store at 1600
const screenTex=new THREE.CanvasTexture(sc); screenTex.colorSpace=THREE.SRGBColorSpace; screenTex.anisotropy=renderer.capabilities.getMaxAnisotropy();
screenTex.minFilter=THREE.LinearMipmapLinearFilter; screenTex.generateMipmaps=true;

const FONT='"Manrope",system-ui,sans-serif', DISP='"Bricolage Grotesque","Manrope",system-ui,sans-serif';
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const range=(p,a,b)=>clamp((p-a)/(b-a));
const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const easeOut=t=>1-Math.pow(1-t,3);
const lerp=(a,b,t)=>a+(b-a)*t;
function rr(x,y,w,h,r){ sg.beginPath(); sg.roundRect(x,y,w,h,r); }

const QUERY='your brand here';
const RESULTS=[
  {f:'A',t:'Generic Agency — Websites & More',u:'genericagency.com'},
  {f:'B',t:'Business Directory: Top 50 Listings',u:'directory.example.com'},
  {f:'C',t:'Marketplace — Compare Prices',u:'marketplace.example'},
  {f:'D',t:'Forum thread from 2019',u:'forum.example.net'},
  {f:'E',t:'Old blog post: 10 tips',u:'blog.example.org'},
];

function drawScreen(p,time){
  const SW=2048, SH=1300;
  const boot=range(p,.09,.22), toSearch=range(p,.22,.28), typing=range(p,.28,.40), toResults=range(p,.40,.46), climb=ease(range(p,.47,.78)), win=range(p,.78,.86);
  /* --- boot screen --- */
  if(toSearch<1){
    const gr=sg.createRadialGradient(SW/2,SH*.45,0,SW/2,SH*.45,SW*.7);
    gr.addColorStop(0,'#4a1328'); gr.addColorStop(.55,'#1E0812'); gr.addColorStop(1,'#0c0306');
    sg.fillStyle=gr; sg.fillRect(0,0,SW,SH);
    const wake=easeOut(range(p,.07,.16));
    if(wake<1){ sg.fillStyle=`rgba(0,0,0,${1-wake})`; sg.fillRect(0,0,SW,SH); }
    sg.globalAlpha=boot;
    if(logoImg){ const w=230, h=w*logoImg.height/logoImg.width; sg.drawImage(logoImg,SW/2-w/2,SH*.42-h/2-30*(1-boot),w,h); }
    sg.fillStyle='#F4EEE8'; sg.font=`700 64px ${DISP}`; sg.textAlign='center'; sg.fillText('click&craft',SW/2,SH*.42+200);
    sg.fillStyle='rgba(244,238,232,.18)'; rr(SW/2-180,SH*.42+260,360,8,4); sg.fill();
    sg.fillStyle='#E66A8C'; rr(SW/2-180,SH*.42+260,360*boot,8,4); sg.fill();
    sg.globalAlpha=1;
  }
  if(toSearch<=0) return;
  /* --- search engine --- */
  sg.globalAlpha=toSearch;
  sg.fillStyle='#FBF8F5'; sg.fillRect(0,0,SW,SH);
  // top bar
  sg.fillStyle='#ECE3DC'; sg.fillRect(0,0,SW,64);
  ['#E66A8C','#d8ccc6','#d8ccc6'].forEach((c,i)=>{sg.fillStyle=c; sg.beginPath(); sg.arc(40+i*36,32,11,0,7); sg.fill();});
  sg.fillStyle='#fff'; rr(SW/2-420,14,840,36,18); sg.fill();
  sg.fillStyle='#75636B'; sg.font=`600 22px ${FONT}`; sg.textAlign='center'; sg.fillText('search.example',SW/2,40);

  const t=easeOut(toResults);
  const barW=lerp(1240,1100,t), barH=lerp(118,96,t), barX=lerp(SW/2-barW/2,150,t), barY=lerp(SH*.46,110,t);
  // big title on home
  if(t<1){
    sg.globalAlpha=toSearch*(1-t);
    sg.fillStyle='#1B0B11'; sg.font=`800 150px ${DISP}`; sg.textAlign='center';
    sg.fillText('Search',SW/2,SH*.36);
    sg.globalAlpha=toSearch;
  }
  // bar
  sg.save(); sg.shadowColor='rgba(90,15,38,.18)'; sg.shadowBlur=40; sg.shadowOffsetY=12;
  sg.fillStyle='#fff'; rr(barX,barY,barW,barH,barH/2); sg.fill(); sg.restore();
  sg.strokeStyle='rgba(90,15,38,.12)'; sg.lineWidth=2; rr(barX,barY,barW,barH,barH/2); sg.stroke();
  // magnifier
  const mx=barX+barH*.55, my=barY+barH/2; sg.strokeStyle='#8C1C3C'; sg.lineWidth=7; sg.lineCap='round';
  sg.beginPath(); sg.arc(mx,my-4,17,0,7); sg.stroke(); sg.beginPath(); sg.moveTo(mx+12,my+9); sg.lineTo(mx+24,my+21); sg.stroke();
  // typed query
  const n=Math.round(QUERY.length*typing), q=QUERY.slice(0,n);
  sg.fillStyle='#1B0B11'; sg.font=`600 ${Math.round(barH*.38)}px ${FONT}`; sg.textAlign='left'; sg.textBaseline='middle';
  sg.fillText(q,barX+barH*1.05,my+2);
  const tw=sg.measureText(q).width;
  if(Math.floor(time*2)%2===0 && toResults<1){ sg.fillStyle='#E66A8C'; sg.fillRect(barX+barH*1.05+tw+6,my-barH*.22,4,barH*.44); }
  sg.textBaseline='alphabetic';
  if(toResults<=0){ sg.globalAlpha=1; return; }

  /* --- results --- */
  sg.globalAlpha=toSearch*toResults;
  // tabs
  sg.font=`700 26px ${FONT}`; sg.textAlign='left';
  ['All','Images','Videos','Shopping','News'].forEach((tb,i)=>{ sg.fillStyle=i===0?'#8C1C3C':'#75636B'; sg.fillText(tb,170+i*170,262); });
  sg.fillStyle='#8C1C3C'; sg.fillRect(170,276,44,5);
  sg.fillStyle='rgba(90,15,38,.1)'; sg.fillRect(150,281,SW-300,2);
  sg.fillStyle='#75636B'; sg.font=`500 24px ${FONT}`; sg.fillText('About 2,40,000 results (0.31 seconds)',170,330);

  const top=372, rowH=150, f=lerp(5,0,climb);
  const ry=slot=>top+slot*rowH+(1-toResults)*40;
  // other results
  RESULTS.forEach((r,i)=>{
    const slot=i+clamp(i+1-f,0,1); const y=ry(slot);
    sg.fillStyle='#ECE3DC'; sg.beginPath(); sg.arc(205,y+52,26,0,7); sg.fill();
    sg.fillStyle='#75636B'; sg.font=`800 24px ${FONT}`; sg.textAlign='center'; sg.fillText(r.f,205,y+61);
    sg.textAlign='left'; sg.fillStyle='#4a3f44'; sg.font=`700 38px ${FONT}`; sg.fillText(r.t,256,y+50);
    sg.fillStyle='#9a8a90'; sg.font=`500 24px ${FONT}`; sg.fillText(r.u,256,y+86);
    sg.fillStyle='rgba(90,15,38,.07)'; rr(256,y+104,820,12,6); sg.fill();
    sg.fillStyle='#b9aab0'; sg.font=`700 30px ${DISP}`; sg.textAlign='right'; sg.fillText('#'+(Math.round(slot)+1),SW-170,y+60); sg.textAlign='left';
  });
  // your brand
  const y=ry(f), glowA=win*(.6+.4*Math.sin(time*3));
  sg.save();
  sg.shadowColor=`rgba(230,106,140,${.25+.45*glowA})`; sg.shadowBlur=40+50*win; sg.shadowOffsetY=14;
  sg.fillStyle='#fff'; rr(150,y-14,SW-300,rowH-8,26); sg.fill(); sg.restore();
  sg.strokeStyle=`rgba(230,106,140,${.35+.5*win})`; sg.lineWidth=3; rr(150,y-14,SW-300,rowH-8,26); sg.stroke();
  if(logoImg){ const w=54,h=w*logoImg.height/logoImg.width; sg.drawImage(logoImg,205-w/2,y+52-h/2,w,h); }
  sg.fillStyle='#8C1C3C'; sg.font=`800 42px ${FONT}`; sg.fillText('Your Brand — Premium Digital Experiences',256,y+48);
  sg.fillStyle='#2E9E5B'; sg.font=`600 25px ${FONT}`; sg.fillText('https://www.yourbrand.com',256,y+86);
  sg.fillStyle='#75636B'; sg.font=`500 24px ${FONT}`; sg.fillText('Modern websites, stronger brands, and measurable growth.',256,y+120);
  const rank=Math.round(f)+1;
  sg.fillStyle=rank===1?'#8C1C3C':'#E66A8C'; rr(SW-310,y+18,140,64,32); sg.fill();
  sg.fillStyle='#fff'; sg.font=`800 36px ${DISP}`; sg.textAlign='center'; sg.fillText('#'+rank,SW-240,y+62); sg.textAlign='left';
  if(win>0){
    sg.globalAlpha=win*toSearch;
    sg.fillStyle='#1B0B11'; rr(SW-600,y+28,250,44,22); sg.fill();
    sg.fillStyle='#7CF0A6'; sg.beginPath(); sg.arc(SW-575,y+50,7,0,7); sg.fill();
    sg.fillStyle='#fff'; sg.font=`700 22px ${FONT}`; sg.fillText('Top result',SW-558,y+58);
  }
  sg.globalAlpha=1;
}

/* ---------- the laptop ---------- */
const W=3.0, D=2.08, H=.1, LT=.055, HINGE_Y=H/2+.006;
const alu=new THREE.MeshPhysicalMaterial({color:0xd8d0cc,metalness:1,roughness:.3,clearcoat:.25,clearcoatRoughness:.35,envMapIntensity:1.1});
const aluDark=new THREE.MeshPhysicalMaterial({color:0x8c8486,metalness:1,roughness:.38});
const black=new THREE.MeshPhysicalMaterial({color:0x040203,metalness:0,roughness:.55,envMapIntensity:.15});

const laptop=new THREE.Group(); scene.add(laptop);
const base=new THREE.Mesh(new RoundedBoxGeometry(W,H,D,6,.045),alu); laptop.add(base);
// keyboard well
const well=new THREE.Mesh(new THREE.PlaneGeometry(W*.88,D*.42),new THREE.MeshStandardMaterial({color:0x9b9396,metalness:.9,roughness:.55}));
well.rotation.x=-Math.PI/2; well.position.set(0,H/2+.0008,-D*.17); laptop.add(well);
const keys=new THREE.Mesh(new THREE.PlaneGeometry(W*.86,D*.40),new THREE.MeshStandardMaterial({map:keyboardTexture(),transparent:true,roughness:.6,metalness:.1}));
keys.rotation.x=-Math.PI/2; keys.position.set(0,H/2+.0016,-D*.17); laptop.add(keys);
// trackpad
const pad=new THREE.Mesh(new RoundedBoxGeometry(W*.4,.004,D*.3,3,.02),new THREE.MeshPhysicalMaterial({color:0xcfc7c4,metalness:.9,roughness:.18,clearcoat:.6}));
pad.position.set(0,H/2+.0005,D*.25); laptop.add(pad);
// hinge
const hinge=new THREE.Mesh(new THREE.CylinderGeometry(.04,.04,W*.86,24),aluDark); hinge.rotation.z=Math.PI/2; hinge.position.set(0,H/2,-D/2+.02); laptop.add(hinge);
// feet shadow
const shadow=new THREE.Mesh(new THREE.PlaneGeometry(W*2.1,D*2.1),new THREE.MeshBasicMaterial({map:radialTexture([[0,'rgba(0,0,0,.75)'],[.45,'rgba(0,0,0,.35)'],[1,'rgba(0,0,0,0)']]),transparent:true,depthWrite:false}));
shadow.rotation.x=-Math.PI/2; shadow.position.y=-H/2-.002; laptop.add(shadow);
const pool=new THREE.Mesh(new THREE.PlaneGeometry(12,12),new THREE.MeshBasicMaterial({map:radialTexture([[0,'rgba(140,28,60,.35)'],[.4,'rgba(90,15,38,.12)'],[1,'rgba(0,0,0,0)']]),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
pool.rotation.x=-Math.PI/2; pool.position.y=-H/2-.004; laptop.add(pool);

// lid on a hinge pivot
const lid=new THREE.Group(); lid.position.set(0,HINGE_Y,-D/2); laptop.add(lid);
const lidShell=new THREE.Mesh(new RoundedBoxGeometry(W,LT,D-.02,6,.04),alu); lidShell.position.set(0,LT/2,(D-.02)/2); lid.add(lidShell);
const bezel=new THREE.Mesh(new THREE.PlaneGeometry(W-.06,D-.08),black); bezel.rotation.x=Math.PI/2; bezel.position.set(0,-.002,(D-.02)/2); lid.add(bezel);
const SCR_W=W-.2, SCR_H=SCR_W*SH/SW;
const display=new THREE.Mesh(new THREE.PlaneGeometry(SCR_W,SCR_H),new THREE.MeshBasicMaterial({map:screenTex,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}));
display.rotation.x=Math.PI/2; display.position.set(0,-.006,(D-.02)/2+.02); display.renderOrder=2; lid.add(display);
const cam=new THREE.Mesh(new THREE.CircleGeometry(.012,16),new THREE.MeshBasicMaterial({color:0x111111})); cam.rotation.x=Math.PI/2; cam.position.set(0,-.006,D-.06); lid.add(cam);
// logo on the lid (brand mark, glowing)
if(logoImg){
  const lt=new THREE.Texture(logoImg); lt.colorSpace=THREE.SRGBColorSpace; lt.needsUpdate=true;
  const lw=.46, lh=lw*logoImg.height/logoImg.width;
  const logo=new THREE.Mesh(new THREE.PlaneGeometry(lw,lh),new THREE.MeshBasicMaterial({map:lt,transparent:true,toneMapped:false}));
  logo.rotation.x=-Math.PI/2; logo.position.set(0,LT+.0015,(D-.02)/2); lid.add(logo);
  var logoGlow=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.5),new THREE.MeshBasicMaterial({map:radialTexture([[0,'rgba(230,106,140,.55)'],[.5,'rgba(230,106,140,.12)'],[1,'rgba(0,0,0,0)']]),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
  logoGlow.rotation.x=-Math.PI/2; logoGlow.position.set(0,LT+.003,(D-.02)/2); lid.add(logoGlow);
}

/* ---------- dust in the light ---------- */
const N=small()?160:360, dpos=new Float32Array(N*3), dsp=new Float32Array(N);
for(let i=0;i<N;i++){ dpos[i*3]=(Math.random()-.5)*9; dpos[i*3+1]=Math.random()*5-.5; dpos[i*3+2]=(Math.random()-.5)*7-1; dsp[i]=.05+Math.random()*.12; }
const dgeo=new THREE.BufferGeometry(); dgeo.setAttribute('position',new THREE.BufferAttribute(dpos,3));
const dust=new THREE.Points(dgeo,new THREE.PointsMaterial({size:.025,map:radialTexture([[0,'rgba(255,220,230,1)'],[1,'rgba(255,220,230,0)']],64),transparent:true,opacity:.7,depthWrite:false,blending:THREE.AdditiveBlending,color:0xffc3d3}));
scene.add(dust);

/* ---------- camera choreography: one continuous spline ---------- */
const OPEN=-1.9;
const K=[
  {p:0,   pos:[0,6.8,7.0],  look:[0,1.55,0],    ry:-.5},
  {p:.06, pos:[0,6.0,6.6],  look:[0,1.15,0],    ry:-.32},
  {p:.26, pos:[0,2.0,6.0],  look:[0,.72,-.6],   ry:0},
  {p:.36, pos:[0,1.35,4.7], look:[0,.74,-1.25], ry:0},
  {p:.86, pos:[0,1.18,3.95],look:[0,.72,-1.35], ry:0},
  {p:1,   pos:[2.6,2.6,6.4],look:[0,.7,-.6],    ry:.38},
];
const posC=new THREE.CatmullRomCurve3(K.map(k=>new THREE.Vector3(...k.pos)),false,'centripetal');
const lookC=new THREE.CatmullRomCurve3(K.map(k=>new THREE.Vector3(...k.look)),false,'centripetal');
const ryC=new THREE.CatmullRomCurve3(K.map((k,i)=>new THREE.Vector3(k.ry,i*.001,0)),false,'catmullrom',.5);
const smoother=t=>t*t*t*(t*(t*6-15)+10);
function sample(p){
  let i=0; while(i<K.length-2 && p>K[i+1].p) i++;
  const f=range(p,K[i].p,K[i+1].p), u=(i+f)/(K.length-1);
  return {pos:posC.getPoint(u).toArray(),look:lookC.getPoint(u).toArray(),ry:ryC.getPoint(u).x,lid:OPEN*smoother(range(p,.06,.26))};
}
const portrait=()=>host.clientWidth/host.clientHeight<.8;
function fit(s){
  if(portrait()){
    const lift=(1-range(curP,.04,.2))*1.25;          // early frames only: push the laptop lower on the screen
    s={...s,look:[s.look[0],s.look[1]+lift,s.look[2]]};
  }
  // pull the camera back on narrow screens so the laptop still fits
  const aspect=host.clientWidth/host.clientHeight; let k=clamp(1.5/aspect,1,2.5);
  const lk=new THREE.Vector3(...s.look), ps=new THREE.Vector3(...s.pos);
  if(portrait()){
    const need=(SCR_W/2)/(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*aspect*.94), tight=Math.max(1,need/ps.distanceTo(lk));
    const w=range(curP,.27,.36)*(1-range(curP,.86,.95));
    k=lerp(k,Math.min(k,tight),w);
  }
  return {pos:lk.clone().add(ps.sub(lk).multiplyScalar(k)),look:lk};
}

const mouse={x:0,y:0}, sm={x:0,y:0};
addEventListener('pointermove',e=>{mouse.x=e.clientX/innerWidth-.5; mouse.y=e.clientY/innerHeight-.5;},{passive:true});
let cur=reduce?.9:0, lastDrawn=-1, lastCaret=-1, frameN=0, visible=true, onScreen=true;
document.addEventListener('visibilitychange',()=>visible=!document.hidden);
new IntersectionObserver(es=>onScreen=es[0].isIntersecting).observe(host);
const lookV=new THREE.Vector3();
let curP=0;

function frame(now){
  requestAnimationFrame(frame);
  if(!visible||!onScreen) return;
  const t=now/1000;
  const target=reduce?.9:(window.heroProgress||0);
  cur+=(target-cur)*(small()?.16:.075);
  if(Math.abs(target-cur)<.0004) cur=target;
  curP=cur; const s=sample(cur), f=fit(s);
  sm.x+=(mouse.x-sm.x)*.04; sm.y+=(mouse.y-sm.y)*.04;
  camera.position.copy(f.pos).add(new THREE.Vector3(sm.x*.5,-sm.y*.3,0));
  lookV.copy(f.look); camera.lookAt(lookV);
  lid.rotation.x=s.lid;
  laptop.rotation.y=s.ry+(reduce?0:Math.sin(t*.4)*.015);
  laptop.position.y=reduce?0:Math.sin(t*.8)*.012;
  const on=range(cur,.09,.24);
  glow.intensity=on*2.2;
  if(logoGlow) logoGlow.material.opacity=(1-range(cur,.05,.14))*(.75+.25*Math.sin(t*2));
  // dust drifts up
  const a=dgeo.attributes.position.array;
  for(let i=0;i<N;i++){ a[i*3+1]+=dsp[i]*.004; if(a[i*3+1]>4.5) a[i*3+1]=-.5; }
  dgeo.attributes.position.needsUpdate=true;
  // redraw the screen when it changes (and for the caret/glow)
  const caret=Math.floor(t*2)%2, typingNow=cur>.27&&cur<.47, glowNow=cur>.78&&cur<.97;
  frameN++;
  const needs=Math.abs(cur-lastDrawn)>.0004 || (typingNow&&caret!==lastCaret) || (glowNow&&frameN%4===0);
  if(needs && cur>.07){ drawScreen(cur,t); screenTex.needsUpdate=true; lastDrawn=cur; lastCaret=caret; }
  renderer.render(scene,camera);
}

let lastW=host.clientWidth, lastH=host.clientHeight;
addEventListener('resize',()=>{
  if(host.clientWidth===lastW&&host.clientHeight===lastH) return;
  lastW=host.clientWidth; lastH=host.clientHeight;
  renderer.setSize(host.clientWidth,host.clientHeight);
  camera.aspect=host.clientWidth/host.clientHeight; camera.updateProjectionMatrix();
});

await (document.fonts?document.fonts.ready:Promise.resolve());
drawScreen(0,0); screenTex.needsUpdate=true;
renderer.compile(scene,camera);
requestAnimationFrame(frame);
window.CC&&CC.ready();
