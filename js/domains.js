/* =========================================================
   Click & Craft — domains orbit the name, never cross the text
   ========================================================= */
(function(){
  const sec=document.getElementById('domains'); if(!sec) return;
  const world=sec.querySelector('.dworld'), tld=sec.querySelector('.tld');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T=['.com','.in','.co.in','.store','.studio','.shop','.agency','.co','.io','.design','.online','.app','.site','.fit','.beauty','.cafe'];
  const CENTER=['.com','.in','.co.in','.store','.studio','.shop'];
  let W=innerWidth, H=innerHeight, mobile=W<720;
  let pills=[];
  // phone layout: four pills in the free band above the text, four in the band below it.
  // [x as a share of width, band (0 above / 1 below), position inside the band 0..1]
  const SLOTS=[[-.27,0,.2],[.21,0,0],[-.07,0,.95],[.29,0,.8],[-.29,1,.15],[.17,1,0],[-.05,1,.9],[.29,1,1]];
  const box=sec.querySelector('.dcenter>div'), navH=76, footRoom=84;
  let bands=null, fc=0;
  function measure(){
    const s=sec.getBoundingClientRect(), b=box.getBoundingClientRect(), h=s.height;
    bands=[[navH-h/2, b.top-s.top-14-h/2],[b.bottom-s.top+14-h/2, h-footRoom-h/2]];
  }

  function build(){
    world.innerHTML=''; pills=[];
    mobile=innerWidth<720;
    const N=mobile?SLOTS.length:16;
    for(let i=0;i<N;i++){
      const el=document.createElement('span');
      el.className='dpill';
      el.textContent=T[i%T.length];
      el.dataset.t=T[i%T.length];
      world.appendChild(el);
      // desktop: an even ring; phone: two arcs, above and below the text
      let a=i/N*Math.PI*2;
      pills.push({el,a,r:.92+((i*37)%10)/60,ph:i*1.7,slot:mobile?SLOTS[i]:null});
    }
  }
  build();
  let rt; addEventListener('resize',()=>{W=innerWidth;H=innerHeight; clearTimeout(rt); rt=setTimeout(()=>{ if((innerWidth<720)!==mobile) build(); },200);});

  let prog=0, mx=0, my=0, smx=0, smy=0, active=false, current='.com';
  if(window.gsap&&window.ScrollTrigger&&!reduce){
    ScrollTrigger.create({trigger:sec,start:'top top',end:()=>'+='+innerHeight*(mobile?.6:1),pin:true,scrub:true,onUpdate:s=>prog=s.progress});
  }
  new IntersectionObserver(es=>active=es[0].isIntersecting,{rootMargin:'100px'}).observe(sec);
  addEventListener('pointermove',e=>{mx=e.clientX/innerWidth-.5; my=e.clientY/innerHeight-.5;},{passive:true});

  const t0=performance.now();
  function loop(now){
    requestAnimationFrame(loop);
    if(!active) return;
    const t=(now-t0)/1000;
    smx+=(mx-smx)*.05; smy+=(my-smy)*.05;
    const spin=mobile?0:(reduce?0:t*.06)+prog*1.4;
    const Rx=mobile?W*.36:Math.min(W*.42,720), Ry=mobile?H*.36:H*.38;
    if(mobile){
      world.style.transform='none';
      if(!bands||fc++%30===0) measure();
      for(const p of pills){
        const [x,band,v]=p.slot, [top,bot]=bands[band], ph=p.el.offsetHeight||36, room=bot-top-ph;
        // a short band only fits one row: the pills meant for the second row step out
        const two=room>=(ph+6)/.72;                       // rows are at least .72 of the band apart
        const show=two||(room>=0&&v<.5);
        const fx=reduce?0:Math.sin(t*.6+p.ph)*4, fy=reduce?0:Math.cos(t*.7+p.ph)*Math.min(5,Math.max(0,room/6));
        const y=top+ph/2+(two?v*room:Math.max(0,room)/2);
        p.el.style.transform=`translate(-50%,-50%) translate3d(${x*W+fx}px,${y+fy}px,0)`;
        p.el.style.visibility=show?'visible':'hidden';
        p.el.style.opacity=p.el.dataset.t===current?'1':'.72';
        p.el.classList.toggle('hot',p.el.dataset.t===current);
      }
      return;
    }
    world.style.transform=`rotateX(${12+smy*-6}deg) rotateY(${smx*8}deg)`;
    for(const p of pills){
      const a=p.a+spin;
      const drift=mobile&&!reduce?Math.sin(t*.5+p.ph)*.08:0;
      const x=Math.cos(a+drift)*Rx*p.r, y=Math.sin(a+drift)*Ry*p.r, z=Math.sin(a)*-220;
      const front=(1-Math.sin(a))/2;                  // 1 = nearest the viewer
      const bob=reduce?0:Math.sin(t*.8+p.ph)*6;
      p.el.style.transform=`translate(-50%,-50%) translate3d(${x}px,${y+bob}px,${z}px)`;
      p.el.style.opacity=(.35+.65*front).toFixed(3);
      p.el.classList.toggle('hot',p.el.dataset.t===current);
    }
  }
  requestAnimationFrame(loop);

  /* the name in the middle tries on domains; the matching pill lights up */
  if(tld&&window.gsap){
    let i=0;
    const swap=()=>{
      i=(i+1)%CENTER.length;
      gsap.timeline()
        .to(tld.firstElementChild,{yPercent:-50,opacity:0,duration:.3,ease:'power2.in',onComplete:()=>{tld.firstElementChild.textContent=CENTER[i]; current=CENTER[i];}})
        .fromTo(tld.firstElementChild,{yPercent:50,opacity:0},{yPercent:0,opacity:1,duration:.5,ease:'expo.out'});
    };
    if(!reduce) setInterval(()=>{ if(active) swap(); },2000);
  }
})();
