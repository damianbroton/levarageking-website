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

/* Set exactly one persistent navigation highlight based on the current page/section. */
(()=> {
 const nav=document.querySelector("header.lk-site-header nav.lk-main-nav");
 if(!nav)return;
 const file=(location.pathname.split("/").pop()||"index.html").toLowerCase();
 const hash=(location.hash||"").toLowerCase();
 let activeSelector=null;
 if(file==="index.html"||file===""){
   if(hash==="#about") activeSelector='a[href$="#about"]';
   else if(hash==="#founder") activeSelector='a[href$="#founder"]';
   else activeSelector='a[href="./index.html"]';
 } else if(file==="accounts.html"||["payment-methods.html","payment-local.html","payment-international.html","payment-revolut.html","payment-submitted.html"].includes(file)){
   activeSelector='a[href="./accounts.html"]';
 } else if(file==="login.html"||file==="reset-password.html"){
   activeSelector='a[href="./login.html"]';
 } else if(file==="how-it-works.html"){
   activeSelector='a[href="./how-it-works.html"]';
 } else if(file==="customer-dashboard.html"){
   activeSelector='a[href="./login.html"]';
 } else {
   activeSelector=null;
 }
 nav.querySelectorAll("a").forEach(link=>link.removeAttribute("aria-current"));
 if(activeSelector){
   const active=nav.querySelector(activeSelector);
   if(active)active.setAttribute("aria-current","page");
 }
 window.addEventListener("hashchange",()=>{
   const currentHash=(location.hash||"").toLowerCase();
   nav.querySelectorAll("a").forEach(link=>link.removeAttribute("aria-current"));
   let selector='a[href="./index.html"]';
   if(currentHash==="#about")selector='a[href$="#about"]';
   else if(currentHash==="#founder")selector='a[href$="#founder"]';
   const current=nav.querySelector(selector);
   if(current)current.setAttribute("aria-current","page");
 });
})();