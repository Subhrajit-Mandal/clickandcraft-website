/* =========================================================
   Click & Craft — contact: the phone dials us, then the page opens
   ========================================================= */
(function(){
  const sec=document.getElementById('call'); if(!sec) return;
  const $=s=>sec.querySelector(s), $$=s=>[...sec.querySelectorAll(s)];
  const phone=$('.phone'), num=$('.num .v'), keys=$$('.key'), callBtn=$('.callbtn');
  const dial=$('.ph-dial'), calling=$('.ph-calling'), chat=$('.ph-chat'), st=$('.ph-calling .st'), who=$('.ph-dial .who');
  const status=document.getElementById('callStatus'), statusText=status&&status.querySelector('span');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NUMBER='+91 90071 90194';

  // live clock in the status bar
  const clock=$('.ph-status .tm'); const tick=()=>{const d=new Date(); clock.textContent=d.getHours()+':'+String(d.getMinutes()).padStart(2,'0');}; tick(); setInterval(tick,20000);

  if(!window.gsap||reduce){
    num.textContent=NUMBER; dial.style.opacity=0; calling.style.opacity=1; st.textContent='Connected'; status&&status.classList.add('live');
    return;
  }
  gsap.set(phone,{rotationY:-28,rotationX:14,rotationZ:4,y:80,opacity:0});

  let timer=null;
  function startTimer(){ let s=0; timer=setInterval(()=>{s++; st.textContent='00:'+String(s).padStart(2,'0');},1000); }

  const tl=gsap.timeline({paused:true});
  tl.to(phone,{y:0,opacity:1,rotationY:-16,rotationX:8,rotationZ:2,duration:1.4,ease:'expo.out'});
  // dial each character
  let shown='';
  [...NUMBER].forEach(ch=>{
    const k=keys.find(k=>k.dataset.k===ch||k.dataset.alt===ch);
    tl.add(()=>{ shown+=ch; num.textContent=shown; if(k){ k.classList.add('hit'); setTimeout(()=>k.classList.remove('hit'),140);} },ch===' '?'+=.02':'+=.13');
  });
  tl.to(who,{opacity:1,duration:.3},'+=.15')
    .to(callBtn,{scale:.86,duration:.12,yoyo:true,repeat:1},'+=.35')
    .add(()=>{ statusText&&(statusText.textContent='Calling Click & Craft…'); })
    .to(dial,{opacity:0,scale:.96,duration:.35})
    .fromTo(calling,{opacity:0,scale:1.04},{opacity:1,scale:1,duration:.5,ease:'expo.out'},'<.1')
    .to({}, {duration:1.8})
    .add(()=>{ st.textContent='00:00'; startTimer(); status&&status.classList.add('live'); statusText&&(statusText.textContent="Connected — we're listening"); })
    .to(phone,{rotationY:-8,rotationX:4,rotationZ:0,duration:1.2,ease:'power2.inOut'},'<');

  CC.onIntro(()=>tl.play());

  /* scroll: the call turns into a chat and the phone steps aside for the form */
  const bubbles=$$('.ph-chat .bub'), typing=$('.ph-chat .typing');
  const mob=innerWidth<1025;
  const st2=gsap.timeline({scrollTrigger:{trigger:sec,start:'top top',end:()=>'+='+innerHeight*(mob?.9:1.3),pin:true,scrub:.8,anticipatePin:1}});
  st2.to(phone,{rotationY:12,rotationX:-4,scale:mob?.92:1.06,duration:1,ease:'none'})
    .to(calling,{opacity:0,duration:.3},.25)
    .to(chat,{opacity:1,duration:.3},.3)
    .to(typing,{opacity:1,duration:.1},.35).to(typing,{opacity:0,duration:.1},.5)
    .to(bubbles[0],{opacity:1,y:0,duration:.15},.5)
    .to(bubbles[1],{opacity:1,y:0,duration:.15},.62)
    .to(bubbles[2],{opacity:1,y:0,duration:.15},.76)
    .to('.call-copy',{opacity:.25,duration:.4},.6)
    .to({}, {duration:.1});
  addEventListener('pagehide',()=>clearInterval(timer));
})();
