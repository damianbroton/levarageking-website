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

/* Mark the current top-level page in the navigation on every page. */
(()=> {
 const file=(location.pathname.split("/").pop()||"index.html").toLowerCase();
 let active=file;
 if(["payment-methods.html","payment-local.html","payment-international.html","payment-revolut.html","payment-submitted.html"].includes(file)) active="accounts.html";
 if(file==="reset-password.html") active="login.html";
 document.querySelectorAll("nav a[href]").forEach(link=>{
   const raw=link.getAttribute("href")||"";
   if(raw.startsWith("#")) return;
   let target="";
   try{target=new URL(raw,location.href).pathname.split("/").pop().toLowerCase()}catch(e){}
   if(target===active && (target==="index.html"||target==="accounts.html"||target==="how-it-works.html"||target==="login.html")){
     link.setAttribute("aria-current","page");
   }else if(link.getAttribute("aria-current")==="page"){
     link.removeAttribute("aria-current");
   }
 });
})();
