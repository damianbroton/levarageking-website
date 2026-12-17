/* LevarageKing shared interactive atmosphere */
(()=>{if(document.querySelector('.lk-ambient'))return;
 const layer=document.createElement('div');layer.className='lk-ambient';layer.setAttribute('aria-hidden','true');
 for(let i=0;i<3;i++){const orb=document.createElement('i');orb.className='lk-orb';layer.appendChild(orb)}
 document.body.prepend(layer);
 const glow=document.createElement('div');glow.className='lk-pointer-glow';glow.setAttribute('aria-hidden','true');document.body.appendChild(glow);
 let last=0;
 const move=e=>{document.documentElement.style.setProperty('--lk-pointer-x',e.clientX+'px');document.documentElement.style.setProperty('--lk-pointer-y',e.clientY+'px')};
 window.addEventListener('pointermove',move,{passive:true});
 window.addEventListener('pointerdown',e=>{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const now=Date.now();if(now-last<65)return;last=now;const r=document.createElement('span');r.className='lk-ripple';r.style.left=e.clientX+'px';r.style.top=e.clientY+'px';document.body.appendChild(r);r.addEventListener('animationend',()=>r.remove(),{once:true})},{passive:true});
})();