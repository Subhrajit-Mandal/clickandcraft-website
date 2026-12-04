/* =========================================================
   Click & Craft — shared behaviour for every page
   ========================================================= */
const CONFIG = {
  phone: '+91 90071 90194',
  phoneRaw: '919007190194',
  email: 'clickandcraft@gmail.com',
  /* Paste a Calendly / Cal.com link here to use it for "Free consultation"
     instead of the built-in request form, e.g. 'https://cal.com/clickandcraft/30min' */
  bookingUrl: ''
};

window.CC = (function(){
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer:fine)').matches;
  const hasGsap = !!(window.gsap && window.ScrollTrigger);
  const $ = (s,r=document)=>r.querySelector(s), $$ = (s,r=document)=>[...r.querySelectorAll(s)];
  const arrow = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12L12 4M6 4h6v6"/></svg>';

  /* ---------- split headlines into words ---------- */
  $$('.split').forEach(el=>{
    const walk=node=>{
      [...node.childNodes].forEach(n=>{
        if(n.nodeType===3){
          const frag=document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(part=>{
            if(!part) return;
            if(/^\s+$/.test(part)){ frag.appendChild(document.createTextNode(' ')); return; }
            const w=document.createElement('span'); w.className='w';
            const i=document.createElement('span'); i.textContent=part; w.appendChild(i); frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if(n.nodeType===1 && !n.classList.contains('w')) walk(n);
      });
    };
    walk(el);
    $$('.w>span',el).forEach((s,i)=>s.style.transitionDelay=(i*.05)+'s');
  });

  /* ---------- booking modal (injected once) ---------- */
  const book=document.createElement('div');
  book.className='book'; book.id='book'; book.setAttribute('data-lenis-prevent',''); book.setAttribute('role','dialog'); book.setAttribute('aria-modal','true'); book.setAttribute('aria-labelledby','bookTitle');
  const dn=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const MODES=[['meet','Google Meet'],['phone','Phone call'],['whatsapp','WhatsApp call']];
  const waLink=`https://wa.me/${CONFIG.phoneRaw}`;
  book.innerHTML=`<div class="scrim" data-close></div>
  <form class="card" id="bookForm" novalidate>
    <button type="button" class="x" data-close aria-label="Close"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l10 10M13 3L3 13"/></svg></button>
    <h3 id="bookTitle">Book a free consultation</h3>
    <p class="sub">30 minutes on Google Meet, phone or WhatsApp. We look at your brand and your current site, and tell you honestly what would help most.</p>
    <div id="bookSlots"><p class="note">Loading available times…</p></div>
    <span class="lab">How can we call you? <small style="font-weight:600;color:var(--mute)">Pick one or more</small></span>
    <div class="pills">${MODES.map(([v,l],i)=>`<input type="checkbox" name="via" id="bv${i}" value="${v}"${i===0?' checked':''}><label for="bv${i}">${l}</label>`).join('')}</div>
    <div class="frow" style="margin-top:18px">
      <div class="field"><label for="bn">Your name</label><input id="bn" name="name" autocomplete="name" required></div>
      <div class="field"><label for="be">Email</label><input id="be" name="email" type="email" autocomplete="email" required></div>
    </div>
    <div class="frow">
      <div class="field"><label for="bp">Phone / WhatsApp <small id="bpReq" style="font-weight:600;color:var(--mute)">(optional)</small></label><input id="bp" name="phone" type="tel" autocomplete="tel"></div>
      <div class="field"><label for="bb">Brand / website (optional)</label><input id="bb" name="brand" placeholder="yourbrand.com"></div>
    </div>
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <p class="err" id="bookErr" role="alert" hidden></p>
    <button class="btn big" type="submit" id="bookGo">Request this slot ${arrow}</button>
    <p class="note">Free, no obligation. We email you as soon as your slot is confirmed. Prefer WhatsApp? <a href="${waLink}" target="_blank" rel="noopener">Message us on ${CONFIG.phone}</a>.</p>
    <div class="done" id="bookDone" aria-live="polite"><div><div class="ck"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L19 7"/></svg></div><h3>Request sent.</h3><p>We have emailed you a copy. Once the studio confirms your slot you will get a confirmation with the exact call time. Nothing in your inbox? Check spam, or message us on ${CONFIG.phone}.</p><button type="button" class="btn sm" data-close style="width:auto;margin-top:22px">Close</button></div></div>
  </form>`;
  document.body.appendChild(book);

  let lastFocus=null, cal=null, rebookTok=null;
  const setErr=m=>{ const e=$('#bookErr'); e.textContent=m||''; e.hidden=!m; };
  const syncPhone=()=>{ const need=$$('[name=via]:checked',book).some(c=>c.value!=='meet'); $('#bpReq').textContent=need?'(needed for calls)':'(optional)'; };
  const openDay=d=>d.slots.some(s=>s.state==='open');

  function drawTimes(day,preSlot){
    const box=$('#bookTimes'); if(!day){ box.innerHTML=''; return; }
    const pick=(day.slots.find(s=>s.id===preSlot&&s.state==='open')||day.slots.find(s=>s.state==='open')||{}).id;
    box.innerHTML=day.slots.map(s=>`<input type="radio" name="slot" id="bt${s.id}" value="${s.id}"${s.id===pick?' checked':''}${s.state==='open'?'':' disabled'}><label for="bt${s.id}">${s.label}${s.state==='taken'?' · booked':''}</label>`).join('');
  }
  function drawSlots(pre){
    const box=$('#bookSlots'), go=$('#bookGo');
    if(!cal){ go.disabled=true; box.innerHTML=`<p class="note" style="margin:0 0 18px">Online booking isn’t available at the moment. <a href="${waLink}" target="_blank" rel="noopener">Message us on WhatsApp</a> and we will book you in.</p>`; return; }
    const sel=(pre&&cal.days.find(d=>d.date===pre.date&&openDay(d)))||cal.days.find(openDay);
    if(!sel){ go.disabled=true; box.innerHTML=`<p class="note" style="margin:0 0 18px">Every slot in the next ten days is taken or too close to start. <a href="${waLink}" target="_blank" rel="noopener">Message us on WhatsApp</a> and we will find you a time.</p>`; return; }
    go.disabled=false;
    box.innerHTML=`<span class="lab">Pick a day</span><div class="days">${cal.days.map((d,i)=>{ const [n,num,m]=d.label.split(' '); return `<input type="radio" name="day" id="bd${i}" value="${d.date}"${d===sel?' checked':''}${openDay(d)?'':' disabled'}><label for="bd${i}"><small>${n}</small><b>${num}</b><small>${m}</small></label>`; }).join('')}</div>
    <span class="lab">Pick a time (IST)</span><div class="pills" id="bookTimes"></div>`;
    drawTimes(sel,pre&&pre.slot);
    $$('[name=day]',box).forEach(r=>r.addEventListener('change',()=>drawTimes(cal.days.find(d=>d.date===r.value))));
  }
  async function loadSlots(pre){
    $('#bookSlots').innerHTML='<p class="note" style="margin:0 0 18px">Loading available times…</p>';
    try{ const r=await fetch('/api/slots',{cache:'no-store'}); if(!r.ok) throw 0; cal=await r.json(); }catch(_){ cal=null; }
    drawSlots(pre);
  }

  const openBook=(pre)=>{
    if(CONFIG.bookingUrl){ const a=document.createElement('a'); a.href=CONFIG.bookingUrl; a.target='_blank'; a.rel='noopener'; a.click(); return; }
    lastFocus=document.activeElement; setErr(''); book.classList.add('open'); $('#bookDone').classList.remove('show');
    lenis&&lenis.stop(); loadSlots(pre&&pre.date?pre:null); setTimeout(()=>$('#bn').focus(),300);
  };
  const closeBook=()=>{ book.classList.remove('open'); lenis&&lenis.start(); lastFocus&&lastFocus.focus(); };
  document.addEventListener('click',e=>{ const t=e.target.closest('[data-book]'); if(t){e.preventDefault(); openBook();} });
  $$('[data-close]',book).forEach(b=>b.addEventListener('click',closeBook));
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&book.classList.contains('open')) closeBook(); });
  $$('[name=via]',book).forEach(c=>c.addEventListener('change',syncPhone));

  $('#bookForm').addEventListener('submit',async e=>{
    e.preventDefault(); const f=e.target; setErr('');
    const val=n=>f.elements[n].value.trim();
    const via=$$('[name=via]:checked',f).map(c=>c.value);
    const day=(f.querySelector('[name=day]:checked')||{}).value, slot=(f.querySelector('[name=slot]:checked')||{}).value;
    let ok=true;
    const flag=(id,bad)=>{ const i=$('#'+id); i.parentElement.classList.toggle('bad',bad); if(bad&&ok){ i.focus(); ok=false; } };
    flag('bn',!val('name')); flag('be',!/^\S+@\S+\.\S+$/.test(val('email'))); flag('bp',via.some(v=>v!=='meet')&&!val('phone'));
    if(!ok) return;
    if(!via.length) return setErr('Pick at least one way for us to call you.');
    if(!day||!slot) return setErr('Please pick a day and a time.');
    const go=$('#bookGo'), label=go.innerHTML; go.disabled=true; go.textContent='Sending…';
    try{
      const r=await fetch('/api/book',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
        name:val('name'),email:val('email'),phone:val('phone'),brand:val('brand'),modes:via,date:day,slot:+slot,website:val('website'),rebook:rebookTok})});
      const j=await r.json().catch(()=>({}));
      if(r.ok){ $('#bookDone').classList.add('show'); return; }
      setErr(j.error||'Something went wrong. Please try again, or message us on WhatsApp.');
      if(r.status===409) loadSlots({date:day,slot:+slot});
    }catch(_){ setErr('Could not reach the server. Check your connection, or message us on WhatsApp.'); }
    finally{ go.disabled=!cal; go.innerHTML=label; }
  });

  /* "Pick another time" links in apology emails: /?rebook=TOKEN&date=YYYY-MM-DD&slot=N */
  (function(){
    const q=new URLSearchParams(location.search), t=q.get('rebook'); if(!t) return;
    const pre={date:q.get('date'),slot:+q.get('slot')};
    history.replaceState(null,'',location.pathname);
    setTimeout(()=>{
      fetch('/api/rebook?t='+encodeURIComponent(t)).then(r=>r.ok?r.json():null).then(p=>{
        if(p){ rebookTok=t; const f=$('#bookForm');
          f.elements['name'].value=p.name||''; f.elements['email'].value=p.email||''; f.elements['phone'].value=p.phone||''; f.elements['brand'].value=p.brand||'';
          $$('[name=via]',f).forEach(c=>c.checked=(p.modes||[]).includes(c.value)); syncPhone(); }
        openBook(pre);
      }).catch(()=>openBook(pre));
    },700);
  })();

  /* ---------- browser tab: call visitors back, welcome them when they return ---------- */
  (function(){
    const title0=document.title;
    let link=document.querySelector('link[rel="icon"]');
    if(!link){ link=document.createElement('link'); link.rel='icon'; document.head.appendChild(link); }
    const icon0=link.href;
    const lines=['👋 Come back!','✨ Your brand is waiting…','👀 Still here for you'];
    const img=new Image(); img.src='assets/logo-sm.png';
    const cv=document.createElement('canvas'); cv.width=cv.height=64; const g=cv.getContext('2d');
    function badge(on){
      g.clearRect(0,0,64,64);
      if(img.complete&&img.naturalWidth){ const h=56, w=h*img.naturalWidth/img.naturalHeight; g.drawImage(img,(64-w)/2-4,4,w,h); }
      g.beginPath(); g.arc(50,14,on?13:10,0,7); g.fillStyle=on?'#E66A8C':'#8C1C3C'; g.fill();
      g.lineWidth=4; g.strokeStyle='#fff'; g.stroke();
      try{ link.href=cv.toDataURL('image/png'); }catch(e){}
    }
    let timer=null, t=0, leftAt=0;
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){
        leftAt=Date.now(); t=0;
        timer=setInterval(()=>{ document.title=lines[t%lines.length]; badge(t%2===0); t++; },1500);
        document.title=lines[0]; badge(true);
      } else {
        clearInterval(timer); document.title=title0; link.href=icon0;
        if(Date.now()-leftAt>2500 && !reduce) welcome();
      }
    });
    let toast;
    function welcome(){
      if(!toast){
        toast=document.createElement('div'); toast.className='tabback'; toast.setAttribute('role','status');
        toast.innerHTML='<i></i><span>Welcome back — right where you left off.</span>';
        document.body.appendChild(toast);
      }
      if(!window.gsap){ toast.classList.add('show'); setTimeout(()=>toast.classList.remove('show'),2600); return; }
      const dot=toast.querySelector('i'), txt=toast.querySelector('span');
      gsap.killTweensOf([toast,dot,txt]);
      gsap.timeline()
        .set(toast,{autoAlpha:1,y:0,xPercent:-50,width:46})
        .fromTo(dot,{x:-innerWidth/2,rotation:-360},{x:0,rotation:0,duration:.55,ease:'expo.out'})
        .to(toast,{width:()=>txt.scrollWidth+74,duration:.5,ease:'expo.out'},'-=.1')
        .fromTo(txt,{opacity:0,x:-8},{opacity:1,x:0,duration:.3},'-=.3')
        .to(toast,{y:-20,autoAlpha:0,duration:.4,ease:'power2.in'},'+=1.8');
    }
  })();

  /* ---------- nav: burger sheet ---------- */
  const nav=$('#nav'), burger=$('#burger'), sheet=$('#sheet');
  const closeSheet=()=>{ if(!sheet) return; sheet.classList.remove('open'); burger.classList.remove('open'); burger.setAttribute('aria-expanded','false'); lenis&&lenis.start(); };
  burger&&burger.addEventListener('click',()=>{
    const open=!sheet.classList.contains('open');
    sheet.classList.toggle('open',open); burger.classList.toggle('open',open); burger.setAttribute('aria-expanded',open);
    if(lenis) open?lenis.stop():lenis.start();
  });
  $$('#sheet a,#sheet [data-book]').forEach(a=>a.addEventListener('click',closeSheet));

  /* ---------- static fallback ---------- */
  let lenis=null;
  if(!hasGsap){
    document.body.classList.add('static'); document.documentElement.classList.remove('ball-in');
    $('#loader')&&$('#loader').classList.add('done');
    const nd=()=>{nav.classList.toggle('solid',scrollY>40); let d=false; $$('[data-nav="dark"]').forEach(z=>{const r=z.getBoundingClientRect(); if(r.top<=40&&r.bottom>=40) d=true;}); nav.classList.toggle('on-dark',d);};
    addEventListener('scroll',nd,{passive:true}); nd();
    $$('[data-count]').forEach(el=>el.textContent=(el.dataset.prefix||'')+el.dataset.count+(el.dataset.suffix||''));
    return {reduce,fine,hasGsap,$,$$,ready(){},onIntro(fn){fn()}};
  }
  gsap.registerPlugin(ScrollTrigger);

  /* ---------- smooth scroll ---------- */
  if(!reduce && window.Lenis){
    lenis=new Lenis({lerp:.085,wheelMultiplier:.95,smoothWheel:true});
    lenis.on('scroll',ScrollTrigger.update);
    gsap.ticker.add(t=>lenis.raf(t*1000));
    gsap.ticker.lagSmoothing(0);
  }
  const scrollTo=el=>{ lenis?lenis.scrollTo(el,{offset:-70,duration:1.4}):el.scrollIntoView({behavior:'smooth'}); };

  /* ---------- links: smooth anchors + page curtain ---------- */
  /* a ball rolls in from the left, swells to cover the page, then rolls out to the right on the next page */
  /* page change: a glowing ball shoots left → right drawing a light trail; the page sinks back and blurs,
     the next page rises into focus while the trail runs off to the right */
  const ball=$('#ball'), dot=ball&&$('i',ball), trail=ball&&document.createElement('b');
  if(trail) ball.appendChild(trail);
  const main=$('main');
  // moving <main> would shift pinned (fixed) sections, so only add depth when nothing is pinned
  const depth=()=>!ScrollTrigger.getAll().some(t=>t.pin&&t.isActive);
  const ballIn=document.documentElement.classList.contains('ball-in');
  try{ sessionStorage.removeItem('ccball'); }catch(e){}
  const st={head:0,tail:0};
  const draw=()=>{ gsap.set(dot,{x:st.head}); gsap.set(trail,{x:st.tail,scaleX:Math.max(0,st.head-st.tail)/100}); };
  function leaveTo(a){
    try{ sessionStorage.setItem('ccball','1'); }catch(e){}
    const W=innerWidth;
    st.head=-30; st.tail=-30; draw();
    gsap.timeline({onComplete:()=>{ a.dataset.go='1'; a.click(); setTimeout(()=>{delete a.dataset.go;},50); }})
      .to(ball,{opacity:1,duration:.28,ease:'power2.out'},0)
      .to(depth()?main:{},{scale:.97,y:-10,duration:.36,ease:'power3.out',transformOrigin:'50% 40vh'},0)
      .to(st,{head:W*.62,duration:.36,ease:'expo.out',onUpdate:draw},0)
      .to(st,{tail:W*.12,duration:.36,ease:'power2.out',onUpdate:draw},.04)
      .fromTo(dot,{scale:.6},{scale:1,duration:.3,ease:'back.out(3)'},0);
    setTimeout(()=>{ if(document.visibilityState==='visible'){ gsap.to(ball,{opacity:0,duration:.3}); gsap.to(main,{scale:1,y:0,duration:.3}); } },4000);
  }
  function arrive(){
    if(!ballIn) return;
    const W=innerWidth;
    st.head=W*.62; st.tail=W*.12; draw();
    gsap.timeline({onComplete:()=>{document.documentElement.classList.remove('ball-in'); gsap.set([ball,main],{clearProps:'opacity,transform'}); }})
      .fromTo(depth()?main:{},{scale:1.03,y:14,transformOrigin:'50% 40vh'},{scale:1,y:0,duration:.5,ease:'expo.out',clearProps:'transform'},0)
      .to(st,{head:W+80,duration:.34,ease:'power3.in',onUpdate:draw},0)
      .to(st,{tail:W+80,duration:.4,ease:'power3.in',onUpdate:draw},.02)
      .fromTo(ball,{opacity:1},{opacity:0,duration:.32,ease:'power1.out'},.06);
  }
  function isInternalPage(a){
    try{
      const u=new URL(a.href,location.href);
      if(u.origin!==location.origin) return false;
      if(/^(mailto|tel):/.test(a.getAttribute('href'))) return false;
      const strip=p=>p.replace(/\/index(\.html)?$/,'/').replace(/\.html$/,'');
      return strip(u.pathname)!==strip(location.pathname) || !u.hash;
    }catch(e){ return false; }
  }
  $$('a[href]').forEach(a=>{
    const href=a.getAttribute('href');
    if(href.startsWith('#')&&href.length>1){
      a.addEventListener('click',e=>{const el=$(href); if(el){e.preventDefault(); scrollTo(el);}});
    } else if(!a.target && isInternalPage(a)){
      // plain, instant page change (like switching a browser tab); only the nav pill slides to the clicked link
      a.addEventListener('click',()=>slidePill(a));
    }
  });
  addEventListener('pageshow',e=>{ if(e.persisted&&ball) gsap.set(ball,{opacity:0}); });

  /* nav: a pill slides under the link you point at, and to the one you click */
  const menu=$('.menu'), pill=menu&&document.createElement('span');
  function slidePill(a,instant){
    if(!pill||!a||!menu.contains(a)) return;
    $$('a',menu).forEach(x=>x.classList.toggle('hot',x===a));
    gsap.to(pill,{x:a.offsetLeft,width:a.offsetWidth,opacity:1,duration:instant?0:.5,ease:'expo.out'});
  }
  if(menu){
    pill.className='pill'; menu.prepend(pill);
    const home=$('a[aria-current]',menu);
    requestAnimationFrame(()=>slidePill(home,true));
    $$('a',menu).forEach(a=>a.addEventListener('mouseenter',()=>slidePill(a)));
    menu.addEventListener('mouseleave',()=>slidePill(home));
    document.fonts&&document.fonts.ready.then(()=>slidePill(home,true));
  }

  /* ---------- nav state: solid, dark-aware, tuck on scroll down ---------- */
  const darkZones=$$('[data-nav="dark"]');
  let lastY=0;
  const navUpdate=y=>{
    nav.classList.toggle('solid',y>40);
    const probe=40; let dark=false;
    darkZones.forEach(z=>{const r=z.getBoundingClientRect(); if(r.top<=probe&&r.bottom>=probe) dark=true;});
    nav.classList.toggle('on-dark',dark);
    nav.classList.toggle('tuck',y>lastY+4&&y>500&&!sheet.classList.contains('open'));
    if(y<lastY-4) nav.classList.remove('tuck');
    lastY=y;
  };
  navUpdate(scrollY);
  ScrollTrigger.create({start:0,end:'max',onUpdate:s=>navUpdate(s.scroll())});
  addEventListener('load',()=>navUpdate(scrollY));

  /* ---------- cursor ---------- */
  const cursor=$('#cursor');
  if(fine&&!reduce&&cursor){
    document.body.classList.add('has-cursor');
    const cx=gsap.quickTo(cursor,'x',{duration:.16,ease:'power3'}), cy=gsap.quickTo(cursor,'y',{duration:.16,ease:'power3'});
    addEventListener('pointermove',e=>{cx(e.clientX);cy(e.clientY);cursor.classList.remove('hidden');});
    document.documentElement.addEventListener('mouseleave',()=>cursor.classList.add('hidden'));
    const label=$('span',cursor);
    $$('[data-cursor]').forEach(el=>{
      el.addEventListener('mouseenter',()=>{label.textContent=el.dataset.cursor; cursor.classList.add('big');});
      el.addEventListener('mouseleave',()=>cursor.classList.remove('big'));
    });
    $$('a:not([data-cursor]),button:not([data-cursor]),summary,label,.niche').forEach(el=>{
      el.addEventListener('mouseenter',()=>cursor.classList.add('link'));
      el.addEventListener('mouseleave',()=>cursor.classList.remove('link'));
    });
  }

  /* ---------- magnetic buttons ---------- */
  if(fine&&!reduce) $$('.magnetic').forEach(b=>{
    const x=gsap.quickTo(b,'x',{duration:.5,ease:'power3'}), y=gsap.quickTo(b,'y',{duration:.5,ease:'power3'});
    b.addEventListener('pointermove',e=>{const r=b.getBoundingClientRect(); x((e.clientX-r.left-r.width/2)*.3); y((e.clientY-r.top-r.height/2)*.3);});
    b.addEventListener('pointerleave',()=>{x(0);y(0);});
  });

  /* ---------- reveal + split + counters ---------- */
  const io=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target);} }),{threshold:.14,rootMargin:'0px 0px -6% 0px'});
  const armReveals=()=>$$('.rv,.split:not([data-intro])').forEach(el=>io.observe(el));
  const cio=new IntersectionObserver(es=>es.forEach(e=>{
    if(!e.isIntersecting) return; cio.unobserve(e.target);
    const el=e.target,n=+el.dataset.count,pre=el.dataset.prefix||'',suf=el.dataset.suffix||'',dec=+(el.dataset.dec||0);
    const o={v:0}; gsap.to(o,{v:n,duration:2,ease:'power3.out',onUpdate:()=>el.textContent=pre+o.v.toFixed(dec)+suf});
  }),{threshold:.5});
  $$('[data-count]').forEach(el=>cio.observe(el));

  /* ---------- footer wordmark letters ---------- */
  const wm=$('.wordmark');
  if(wm){
    wm.innerHTML=[...wm.textContent].map(c=>`<span>${c}</span>`).join('');
    gsap.from($$('span',wm),{yPercent:100,opacity:0,stagger:.04,duration:1.2,ease:'expo.out',scrollTrigger:{trigger:wm,start:'top 92%'}});
  }

  /* ---------- process stack ---------- */
  const steps=$$('.step');
  steps.forEach((s,i)=>{ if(i===steps.length-1) return;
    gsap.to(s,{scale:.95,ease:'none',scrollTrigger:{trigger:steps[i+1],start:'top 45%',end:'top 15%',scrub:true}});
  });

  /* ---------- intro: loader out, page headline in ---------- */
  const loader=$('#loader'), pct=loader&&$('.pct',loader), bar=loader&&$('.bar i',loader);
  let shown=0, target=35, introDone=false; const introFns=[];
  const tick=setInterval(()=>{ shown+=Math.max(1,(target-shown)*.15); if(shown>target) shown=target; if(pct) pct.textContent=Math.round(shown)+'%'; if(bar) bar.style.width=shown+'%'; },40);
  document.fonts&&document.fonts.ready.then(()=>{ target=Math.max(target,70); });
  function intro(){
    if(introDone) return; introDone=true; target=100;
    setTimeout(()=>{
      clearInterval(tick); loader&&loader.classList.add('done'); arrive();
      $$('.split[data-intro]').forEach(el=>el.classList.add('in'));
      armReveals(); introFns.forEach(f=>f()); ScrollTrigger.refresh();
    },reduce||ballIn?0:420);
  }
  const waits3d=document.body.dataset.wait==='3d';
  if(!waits3d) (ballIn&&document.readyState!=='loading')?intro():addEventListener(ballIn?'DOMContentLoaded':'load',intro);
  setTimeout(intro,waits3d?3500:2500);

  return {reduce,fine,hasGsap,lenis,$,$$,scrollTo,arrow,
    ready:intro,                         /* the 3D scene calls this once its first frame is drawn */
    onIntro:fn=>introDone?fn():introFns.push(fn),
    setProgress:p=>{target=Math.max(target,p)}};
})();
