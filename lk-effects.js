/* LevarageKing shared interactive atmosphere */
(()=>{if(document.querySelector('.lk-ambient'))return;
 const layer=document.createElement('div');layer.className='lk-ambient';layer.setAttribute('aria-hidden','true');
 for(let i=0;i<3;i++){const orb=document.createElement('i');orb.className='lk-orb';layer.appendChild(orb)}document.body.prepend(layer);
 const glow=document.createElement('div');glow.className='lk-pointer-glow';glow.setAttribute('aria-hidden','true');document.body.appendChild(glow);
 let last=0;
 const move=e=>{document.documentElement.style.setProperty('--lk-pointer-x',e.clientX+'px');document.documentElement.style.setProperty('--lk-pointer-y',e.clientY+'px')};
 window.addEventListener('pointermove',move,{passive:true});
 window.addEventListener('pointerdown',e=>{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const now=Date.now();if(now-last<65)return;last=now;const r=document.createElement('span');r.className='lk-ripple';r.style.left=e.clientX+'px';r.style.top=e.clientY+'px';document.body.appendChild(r);r.addEventListener('animationend',()=>r.remove(),{once:true})},{passive:true});
})();

/* Keep one accurate active state across the shared navigation on every page. */
(()=> {
 const nav=document.querySelector('header.lk-site-header nav.lk-main-nav');
 if(!nav)return;
 const links=[...nav.querySelectorAll('a')];
 const setActive=()=>{
   const file=(location.pathname.split('/').pop()||'index.html').toLowerCase();
   const hash=(location.hash||'').toLowerCase();
   let target=null;
   if(file===''||file==='index.html'){
     target=hash==='#about'?'a[href$="#about"]':hash==='#founder'?'a[href$="#founder"]':'a[href="./index.html"]';
   } else if(file==='accounts.html'||file.startsWith('payment-')){
     target='a[href="./accounts.html"]';
   } else if(file==='how-it-works.html'){
     target='a[href$="#about"]';
   } else if(file==='login.html'||file==='reset-password.html'||file==='customer-dashboard.html'||file==='admin.html'){
     target='a[href="./login.html"]';
   }
   links.forEach(a=>a.removeAttribute('aria-current'));
   if(target){const active=nav.querySelector(target);if(active)active.setAttribute('aria-current','page');}
 };
 setActive();
 window.addEventListener('hashchange',setActive);
 window.addEventListener('pageshow',setActive);
})();