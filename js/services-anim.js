/* =========================================================
   Click & Craft — one living animation per service.
   <div class="anim" data-anim="strategy|uiux|dev|shop|redesign|care"></div>
   ========================================================= */
window.CCAnim=(function(){
  if(!window.gsap) return {mount(){},auto(){}};
  const CURSOR='<svg class="cur" viewBox="0 0 24 24"><path d="M4 2l16 9-7 2-3 7z" fill="#1B0B11" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const CHECK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L19 7"/></svg>';
  const bar=t=>`<div class="win-bar"><i></i><i></i><i></i><span>${t}</span></div>`;
  const q=(s,r)=>r.querySelector(s), qa=(s,r)=>[...r.querySelectorAll(s)];

  /* point a cursor at an element: returns {left,top} in % of the scene */
  const at=(root,el,fx=.5,fy=.5)=>()=>{
    const R=(root.querySelector('.body')||root).getBoundingClientRect(), r=el.getBoundingClientRect();
    return {left:((r.left-R.left+r.width*fx)/R.width*100)+'%',top:((r.top-R.top+r.height*fy)/R.height*100)+'%'};
  };
  function moveTo(tl,cur,fn,dur=.8,pos){ tl.to(cur,{left:()=>fn().left,top:()=>fn().top,duration:dur,ease:'power2.inOut'},pos); }
  function click(tl,root,cur,pos){
    const rp=q('.ripple',root);
    tl.to(cur,{scale:.82,duration:.1,yoyo:true,repeat:1,transformOrigin:'0 0'},pos)
      .fromTo(rp,{left:()=>cur.style.left,top:()=>cur.style.top,scale:.3,opacity:1},{scale:1.6,opacity:0,duration:.6,ease:'power2.out'},'<');
  }
  const base=(tl,root)=>{ tl.eventCallback('onRepeat',()=>tl.invalidate()); return tl; };

  /* ---------------- 1. Strategy: the sitemap draws itself ---------------- */
  function strategy(root){
    const N=[['root','Home',250,10,120],
      ['c','Services',10,140,120],['c','Work',200,140,110],['c','About',350,140,110],['c','Contact',490,140,120],
      ['leaf','Websites',-10,260,100],['leaf','Ecommerce',100,260,112],['leaf','Case studies',226,260,120],['leaf','Book a call',485,260,130]];
    const par={1:0,2:0,3:0,4:0,5:1,6:1,7:2,8:4};
    const cx=i=>N[i][2]+N[i][4]/2, top=i=>N[i][3], bot=i=>N[i][3]+44;
    const path=(a,b)=>`M${cx(a)},${bot(a)} C${cx(a)},${(bot(a)+top(b))/2} ${cx(b)},${(bot(a)+top(b))/2} ${cx(b)},${top(b)}`;
    root.innerHTML=bar('strategy.fig')+`<div class="body a-strat">
      <div class="persona">Audience<b>Gym owners, 25–40</b></div>
      <div class="goal"><i></i>Goal: 3× enquiries</div>
      <svg viewBox="-10 0 640 320" style="position:absolute;left:4%;right:4%;top:24%;bottom:4%;width:92%;height:72%">
        ${Object.entries(par).map(([c,p])=>`<path class="ln" d="${path(+p,+c)}"/>`).join('')}
        <path class="hl" d="${path(0,4)} ${path(4,8).replace('M','L')}"/>
        ${N.map(([k,t,x,y,w])=>`<g class="node ${k}"><rect x="${x}" y="${y}" width="${w}" height="44" rx="14"/><text x="${x+w/2}" y="${y+28}" text-anchor="middle">${t}</text></g>`).join('')}
      </svg></div>`;
    const lines=qa('.ln',root), hl=q('.hl',root), nodes=qa('.node',root);
    [...lines,hl].forEach(p=>{const L=p.getTotalLength(); p.style.strokeDasharray=L; p.style.strokeDashoffset=L;});
    const tl=base(gsap.timeline({paused:true,repeat:-1,repeatDelay:.3}),root);
    tl.set(nodes,{opacity:0,scale:.6,transformOrigin:'50% 50%'}).set([q('.persona',root),q('.goal',root)],{opacity:0,y:10})
      .set([...lines,hl],{strokeDashoffset:i=>([...lines,hl][i].getTotalLength())})
      .to(nodes[0],{opacity:1,scale:1,duration:.5,ease:'back.out(2)'})
      .to(lines.slice(0,4),{strokeDashoffset:0,duration:.7,stagger:.08,ease:'power2.out'})
      .to(nodes.slice(1,5),{opacity:1,scale:1,duration:.45,stagger:.08,ease:'back.out(2)'},'-=.4')
      .to(lines.slice(4),{strokeDashoffset:0,duration:.6,stagger:.08,ease:'power2.out'})
      .to(nodes.slice(5),{opacity:1,scale:1,duration:.4,stagger:.08,ease:'back.out(2)'},'-=.35')
      .to(q('.persona',root),{opacity:1,y:0,duration:.5},'-=.2')
      .to(q('.goal',root),{opacity:1,y:0,duration:.5},'-=.3')
      .to(hl,{strokeDashoffset:0,duration:1.1,ease:'power2.inOut'})
      .to([nodes[0],nodes[4],nodes[8]],{scale:1.08,duration:.25,yoyo:true,repeat:1,stagger:.1})
      .to({}, {duration:1.6})
      .to(root.querySelector('.body'),{opacity:0,duration:.4}).set(root.querySelector('.body'),{opacity:1});
    return tl;
  }

  /* ---------------- 2. UI/UX: wireframe becomes design ---------------- */
  function uiux(root){
    const B=[['wnav',5,6,90,9,'#fff'],['title',5,22,48,12,'#1B0B11'],['s1',5,38,40,4,'#d9cdd1'],['s2',5,45,30,4,'#e6dcdf'],
      ['bt',5,55,18,9,'#8C1C3C'],['img',58,22,37,42,'linear-gradient(140deg,#E66A8C,#5A0F26)'],
      ['c1',5,72,28.5,20,'#fff'],['c2',35.75,72,28.5,20,'#fff'],['c3',66.5,72,28.5,20,'#fff']];
    root.innerHTML=bar('homepage — design')+`<div class="body a-ui">${B.map(([k,l,t,w,h,f])=>`<div class="wf ${k}" style="left:${l}%;top:${t}%;width:${w}%;height:${h}%"><div class="fill" style="position:absolute;inset:-2px;border-radius:12px;background:${f};opacity:0;${['wnav','c1','c2','c3'].includes(k)?'box-shadow:0 16px 30px -20px rgba(90,15,38,.5)':''}"></div>${k==='bt'?'<div class="lbl">Get started</div>':''}</div>`).join('')}<div class="ripple"></div>${CURSOR}</div>`;
    const wf=qa('.wf',root), fills=qa('.fill',root), btn=q('.bt',root), cur=q('.cur',root);
    const tl=base(gsap.timeline({paused:true,repeat:-1,repeatDelay:.2}),root);
    tl.set(wf,{opacity:0,scale:.9,borderColor:'rgba(90,15,38,.28)'}).set(fills,{opacity:0}).set(q('.lbl',root),{opacity:0}).set(cur,{left:'82%',top:'94%',opacity:0}).set(btn,{scale:1})
      .to(wf,{opacity:1,scale:1,duration:.45,stagger:.08,ease:'back.out(1.6)'})
      .to({}, {duration:.4})
      .to(fills,{opacity:1,duration:.5,stagger:.07,ease:'power2.out'})
      .to(wf,{borderColor:'rgba(0,0,0,0)',duration:.3,stagger:.07},'<')
      .to(q('.lbl',root),{opacity:1,duration:.3})
      .to(cur,{opacity:1,duration:.2});
    moveTo(tl,cur,at(root,btn,.55,.6),.9);
    click(tl,root,cur);
    tl.to(btn,{scale:.94,duration:.12,yoyo:true,repeat:1},'<')
      .to(q('.img .fill',root),{filter:'hue-rotate(-12deg) brightness(1.1)',duration:.5},'<')
      .to({}, {duration:1.4})
      .to(q('.body',root),{opacity:0,duration:.4}).set(q('.body',root),{opacity:1}).set(q('.img .fill',root),{filter:'none'});
    return tl;
  }

  /* ---------------- 3. Development: code builds the page ---------------- */
  function dev(root){
    const L=['<span class="c">// home.jsx</span>',
      '<span class="k">export default function</span> <span class="f">Home</span>() {',
      '&nbsp;&nbsp;<span class="k">return</span> (&lt;&gt;',
      '&nbsp;&nbsp;&nbsp;&nbsp;&lt;<span class="f">Hero</span> title=<span class="s">"Built to stand out"</span>/&gt;',
      '&nbsp;&nbsp;&nbsp;&nbsp;&lt;<span class="f">Services</span> count={<span class="s">6</span>}/&gt;',
      '&nbsp;&nbsp;&nbsp;&nbsp;&lt;<span class="f">Work</span> style=<span class="s">"cinematic"</span>/&gt;',
      '&nbsp;&nbsp;&nbsp;&nbsp;&lt;<span class="f">Contact</span> cta=<span class="s">"Book a call"</span>/&gt;',
      '&nbsp;&nbsp;&lt;/&gt;)',
      '}'];
    root.innerHTML=bar('home.jsx — localhost:3000')+`<div class="body a-dev"><div class="code">${L.map(l=>`<div>${l}</div>`).join('')}</div>
      <div class="prev">
        <div class="pv" style="height:14px;width:70%;background:#efe7e3"></div>
        <div class="pv" style="height:30%;background:linear-gradient(140deg,#2A0C18,#120409);display:flex;align-items:center;padding:0 14px;color:#fff;font-family:var(--display);font-weight:700;font-size:clamp(12px,1.5vw,20px);letter-spacing:-.03em">Built to stand out.</div>
        <div class="pv" style="height:18%;display:grid;grid-template-columns:repeat(3,1fr);gap:8px"><i style="border-radius:8px;background:#F2D3DC"></i><i style="border-radius:8px;background:#F2D3DC"></i><i style="border-radius:8px;background:#F2D3DC"></i></div>
        <div class="pv" style="height:16%;background:linear-gradient(90deg,#E66A8C,#8C1C3C)"></div>
        <div class="pv" style="height:12%;width:46%;border-radius:999px;background:#1B0B11"></div>
        <svg class="score" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" stroke="#F2D3DC"/><circle class="arc" cx="32" cy="32" r="26" stroke="#2E9E5B" stroke-linecap="round" stroke-dasharray="163" stroke-dashoffset="163" transform="rotate(-90 32 32)"/><text x="32" y="39" text-anchor="middle">0</text></svg>
        <div class="toast"><i></i>Deployed in 0.8s</div>
      </div></div>`;
    const lines=qa('.code div',root), pv=qa('.pv',root), num=q('.score text',root);
    const map={1:0,3:1,4:2,5:3,6:4};
    const tl=base(gsap.timeline({paused:true,repeat:-1,repeatDelay:.2}),root);
    tl.set(lines,{clipPath:'inset(0 100% 0 0)'}).set(pv,{opacity:0,y:12}).set([q('.score',root),q('.toast',root)],{opacity:0,y:8}).set(q('.arc',root),{strokeDashoffset:163}).add(()=>num.textContent='0');
    lines.forEach((l,i)=>{
      const n=Math.max(6,l.textContent.length);
      tl.to(l,{clipPath:'inset(0 0% 0 0)',duration:n*.028,ease:`steps(${n})`});
      if(map[i]!==undefined) tl.to(pv[map[i]],{opacity:1,y:0,duration:.4,ease:'back.out(2)'},'-=.1');
    });
    const o={v:0};
    tl.to(q('.score',root),{opacity:1,y:0,duration:.3})
      .to(q('.arc',root),{strokeDashoffset:163*.02,duration:1,ease:'power3.out'},'<')
      .fromTo(o,{v:0},{v:98,duration:1,ease:'power3.out',onUpdate:()=>num.textContent=Math.round(o.v)},'<')
      .to(q('.toast',root),{opacity:1,y:0,duration:.4,ease:'back.out(2)'},'-=.5')
      .to({}, {duration:1.6})
      .to(q('.body',root),{opacity:0,duration:.4}).set(q('.body',root),{opacity:1});
    return tl;
  }

  /* ---------------- 4. Ecommerce: add to cart → paid ---------------- */
  function shop(root){
    const tee='<svg viewBox="0 0 100 90"><path d="M32 6 L18 12 L4 30 L18 40 L24 34 L24 86 L76 86 L76 34 L82 40 L96 30 L82 12 L68 6 C64 14 56 18 50 18 C44 18 36 14 32 6Z" fill="#8C1C3C"/><path d="M38 6 C42 12 46 14 50 14 C54 14 58 12 62 6" fill="none" stroke="#5A0F26" stroke-width="2"/><text x="50" y="58" text-anchor="middle" font-family="Bricolage Grotesque,sans-serif" font-weight="800" font-size="11" fill="#F4EEE8">c&amp;c</text></svg>';
    root.innerHTML=bar('shop.yourbrand.com')+`<div class="body a-shop">
      <div class="pcard"><div class="pimg">${tee}</div><div class="pinfo"><span class="pr">₹1,299</span><b>Classic Tee</b>
        <div class="sizes"><span>S</span><span class="m">M</span><span>L</span><span>XL</span></div><div class="add">Add to cart</div></div></div>
      <div class="cart"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l-1.5 12h-11z"/><path d="M9 7V5a3 3 0 016 0v2"/></svg><span class="badge">1</span></div>
      <div class="fly"></div>
      <div class="drawer"><h5>Your cart</h5><div class="li"><i></i><div>Classic Tee · M<br><span style="color:var(--mute)">Qty 1</span></div></div>
        <div class="tot"><span>Total</span><span>₹1,299</span></div><div class="tot" style="border:0;padding:0;font-weight:600;color:var(--mute)"><span>Delivery</span><span>Free</span></div><div class="pay">Pay ₹1,299 with UPI</div></div>
      <div class="ok"><div><div class="ck">${CHECK}</div><b>Order placed</b><small>Confirmation sent on WhatsApp</small></div></div>
      <div class="ripple"></div>${CURSOR}</div>`;
    const cur=q('.cur',root), m=q('.m',root), add=q('.add',root), cart=q('.cart',root), badge=q('.badge',root), fly=q('.fly',root), drawer=q('.drawer',root), pay=q('.pay',root), ok=q('.ok',root);
    const tl=base(gsap.timeline({paused:true,repeat:-1,repeatDelay:.2}),root);
    tl.set(cur,{left:'88%',top:'92%',opacity:1}).add(()=>m.classList.remove('on')).set(badge,{scale:0}).set(drawer,{x:'105%'}).set(ok,{opacity:0}).set(q('.ck',root),{scale:0}).set(fly,{opacity:0}).set(add,{background:'#8C1C3C'});
    moveTo(tl,cur,at(root,m),.8,'+=.3'); click(tl,root,cur);
    tl.add(()=>m.classList.add('on'),'-=.4');
    moveTo(tl,cur,at(root,add,.6,.6),.7); click(tl,root,cur);
    tl.to(add,{scale:.95,duration:.1,yoyo:true,repeat:1},'<')
      .set(add,{background:'#2E9E5B'})
      .set(fly,{left:()=>at(root,add)().left,top:()=>at(root,add)().top,opacity:1,scale:1})
      .to(fly,{left:()=>at(root,cart)().left,duration:.7,ease:'power1.inOut'})
      .to(fly,{keyframes:[{top:'8%',duration:.35,ease:'power2.out'},{top:()=>at(root,cart)().top,duration:.35,ease:'power2.in'}]},'<')
      .to(fly,{opacity:0,scale:.3,duration:.15})
      .to(badge,{scale:1,duration:.4,ease:'back.out(3)'},'<')
      .to(cart,{rotation:-10,duration:.1,yoyo:true,repeat:3},'<');
    moveTo(tl,cur,at(root,cart),.6); click(tl,root,cur);
    tl.to(drawer,{x:0,duration:.6,ease:'expo.out'});
    moveTo(tl,cur,at(root,pay,.5,.5),.7); click(tl,root,cur);
    tl.to(ok,{opacity:1,duration:.35}).to(q('.ck',root),{scale:1,duration:.5,ease:'back.out(2.5)'})
      .to({}, {duration:1.4})
      .to(q('.body',root),{opacity:0,duration:.4}).set(q('.body',root),{opacity:1});
    return tl;
  }

  /* ---------------- 5. Redesign: before / after ---------------- */
  function redesign(root){
    root.innerHTML=bar('yourbrand.com — redesign')+`<div class="body a-re">
      <div class="layer old"><div class="mq">★ WELCOME TO OUR WEBSITE!!! BEST SERVICES IN TOWN ★</div>
        <div class="row"><div class="side"><u>Home</u><u>About Us</u><u>Our Services</u><u>Gallery</u><u>Contact Us</u><u>Downloads</u></div>
        <div class="main"><h6>Welcome to Our Company</h6><p>We are the leading provider of quality services since 2009. Please click the links on the left to know more about us…</p><div class="tbl"><span></span><span></span><span></span></div></div></div></div>
      <div class="layer new"><div class="nn"><b>yourbrand</b><span>Work · Services · Contact</span></div><h6>Clear story.<br><em>Stronger brand.</em></h6><span class="cta">Book a call</span><div class="art"></div></div>
      <div class="handle"></div><span class="tag b">Before</span><span class="tag a">After</span></div>`;
    const nw=q('.new',root), hd=q('.handle',root), o={x:100};
    const set=()=>{nw.style.clipPath=`inset(0 0 0 ${o.x}%)`; hd.style.left=o.x+'%';};
    const tl=base(gsap.timeline({paused:true,repeat:-1,repeatDelay:.3}),root);
    tl.set(o,{x:100,onComplete:set}).add(set)
      .to(o,{x:0,duration:1.8,ease:'power3.inOut',onUpdate:set},'+=.6')
      .to(q('.art',root),{rotation:20,scale:1.06,duration:1,ease:'sine.inOut',yoyo:true,repeat:1},'-=.6')
      .to(o,{x:55,duration:1.1,ease:'power2.inOut',onUpdate:set},'+=.3')
      .to(o,{x:30,duration:.9,ease:'power2.inOut',onUpdate:set})
      .to(o,{x:0,duration:.8,ease:'power2.inOut',onUpdate:set})
      .to({}, {duration:1.2})
      .to(o,{x:100,duration:.9,ease:'power2.in',onUpdate:set});
    return tl;
  }

  /* ---------------- 6. Care: site health ---------------- */
  function care(root){
    const beat='M0,32 L40,32 L50,32 L56,14 L62,48 L68,26 L74,32 L120,32 L130,32 L136,10 L142,52 L148,24 L154,32 L200,32 L210,32 L216,16 L222,46 L228,28 L234,32 L300,32';
    root.innerHTML=bar('Care plan — dashboard')+`<div class="body a-care">
      <div class="hd"><b>Site health</b><span><i></i>All systems normal</span></div>
      <div class="box"><small>Uptime, last 30 days</small><div class="big"><span class="up">0</span>%</div><svg class="beat" viewBox="0 0 300 60" preserveAspectRatio="none"><path d="${beat}"/></svg></div>
      <div class="box" style="text-align:center"><small>Performance</small><svg class="gauge" viewBox="0 0 180 104"><path class="tr" d="M20 94 A70 70 0 0 1 160 94"/><path class="fl" d="M20 94 A70 70 0 0 1 160 94" stroke-dasharray="220" stroke-dashoffset="220"/><text x="90" y="92" text-anchor="middle" class="gv">0</text></svg></div>
      <div class="rows">${['Plugins updated','Backup complete','SSL renewed','Security scan clean'].map(t=>`<div class="rw"><i>${CHECK}</i>${t}</div>`).join('')}</div></div>`;
    const path=q('.beat path',root), L=path.getTotalLength(), up=q('.up',root), gv=q('.gv',root), rows=qa('.rw',root);
    path.style.strokeDasharray=L;
    const tl=base(gsap.timeline({paused:true,repeat:-1,repeatDelay:.2}),root);
    const o={u:0,g:0};
    tl.set(path,{strokeDashoffset:L}).set(q('.fl',root),{strokeDashoffset:220}).add(()=>{rows.forEach(r=>r.classList.remove('done')); up.textContent='0'; gv.textContent='0';}).set(o,{u:0,g:0})
      .to(path,{strokeDashoffset:0,duration:2,ease:'none'})
      .to(o,{u:99.98,duration:1.6,ease:'power3.out',onUpdate:()=>up.textContent=o.u.toFixed(2)},'<')
      .to(q('.fl',root),{strokeDashoffset:220*.02,duration:1.4,ease:'power3.out'},'<.2')
      .to(o,{g:98,duration:1.4,ease:'power3.out',onUpdate:()=>gv.textContent=Math.round(o.g)},'<');
    rows.forEach((r,i)=>tl.add(()=>r.classList.add('done'),1+i*.35).fromTo(r,{scale:.97},{scale:1,duration:.3,ease:'back.out(3)'},1+i*.35));
    tl.to(path,{strokeDashoffset:-L,duration:2,ease:'none'},'+=.2')
      .to({}, {duration:.6})
      .to(q('.body',root),{opacity:0,duration:.4}).set(q('.body',root),{opacity:1});
    return tl;
  }

  const B={strategy,uiux,dev,shop,redesign,care};
  function mount(el){ if(el._tl) return el._tl; const f=B[el.dataset.anim]; if(!f) return null; el._tl=f(el); return el._tl; }
  /* play while visible, pause when not */
  function auto(sel='.anim[data-auto]'){
    const io=new IntersectionObserver(es=>es.forEach(e=>{const tl=mount(e.target); if(!tl) return; e.isIntersecting?tl.play():tl.pause();}),{threshold:.35});
    document.querySelectorAll(sel).forEach(el=>io.observe(el));
  }
  return {mount,auto};
})();
