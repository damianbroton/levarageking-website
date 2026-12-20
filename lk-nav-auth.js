/* Authenticated phone header: same compact grid as logged-out navigation. */
(()=>{const s=document.createElement('style');s.textContent="@media(max-width:760px){\nhtml body header.lk-site-header.is-client-authenticated{display:grid!important;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)!important;grid-template-areas:'social social social' 'language identity currency' 'navigation navigation navigation'!important;grid-auto-rows:min-content!important;align-items:center!important;justify-items:stretch!important;align-content:start!important;column-gap:7px!important;row-gap:10px!important;width:min(94%,680px)!important;max-width:680px!important;min-width:0!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0 auto!important;padding:12px 10px 13px!important;box-sizing:border-box!important}\nhtml body header.lk-site-header.is-client-authenticated>.lk-mobile-instagrams{grid-area:social!important;margin:0 auto 2px!important}\nhtml body header.lk-site-header.is-client-authenticated>.lk-language:not(.lk-currency){grid-area:language!important;justify-self:start!important;margin:0!important}\nhtml body header.lk-site-header.is-client-authenticated>.lk-client-identity{grid-area:identity!important;justify-self:center!important;align-self:center!important;margin:0!important;max-width:100%!important;min-width:0!important;padding:7px 9px!important;gap:6px!important;font-size:clamp(9px,2.6vw,12px)!important}\nhtml body header.lk-site-header.is-client-authenticated>.lk-client-identity .client-name{display:block!important;max-width:24vw!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important}\nhtml body header.lk-site-header.is-client-authenticated>.lk-currency{grid-area:currency!important;justify-self:end!important;margin:0!important}\nhtml body header.lk-site-header.is-client-authenticated>nav.lk-main-nav{grid-area:navigation!important;display:flex!important;align-self:center!important;justify-self:center!important;width:min(100%,520px)!important;min-width:0!important;max-width:520px!important;margin:2px auto 0!important;padding:0!important;gap:clamp(2px,1vw,7px)!important;justify-content:space-between!important;flex-wrap:nowrap!important}\nhtml body header.lk-site-header.is-client-authenticated>nav.lk-main-nav>a{flex:0 1 auto!important;min-width:0!important;padding:6px 3px!important;font-size:clamp(9px,2.3vw,11px)!important}\n}";s.textContent+="\n/* Only trim the authenticated panel's bottom; leave all controls and nav geometry intact. */\n@media(max-width:760px){\n html body header.lk-site-header.is-client-authenticated{\n  height:fit-content!important;min-height:0!important;max-height:none!important;\n  grid-template-rows:max-content max-content max-content!important;\n  grid-auto-rows:max-content!important;align-content:start!important;\n  height:auto!important;block-size:auto!important;min-height:0!important;min-block-size:0!important;\n  padding-bottom:0!important;margin-bottom:0!important;\n }\n html body header.lk-site-header.is-client-authenticated>nav.lk-main-nav{\n  margin-bottom:0!important;padding-bottom:0!important;\n }\n}";document.head.appendChild(s)})();
/* Keep the signed-in client identity in a fixed header slot on every page. */
(()=> {
 const header=document.querySelector("header.lk-site-header");
 const nav=header?.querySelector("nav.lk-main-nav");
 const link=nav?.querySelector("a.login");
 if(!header||!nav||!link)return;
 let identity=header.querySelector(".lk-client-identity");
 if(!identity){
   identity=document.createElement("a");
   identity.className="lk-client-identity";
   identity.href="./customer-dashboard.html";
   identity.hidden=true;
   identity.innerHTML='<span class="online-dot" aria-hidden="true"></span><span class="client-name"></span>';
   header.appendChild(identity);
 }
 const render=(session)=>{
   if(!session?.user){
     identity.hidden=true;
     header.classList.remove("is-client-authenticated");
     link.hidden=false;
     link.classList.remove("client-status");
     link.textContent="Log In";
     link.href="./login.html";
     link.removeAttribute("aria-label");
     return;
   }
   const user=session.user;
   const metadata=user.user_metadata||{};
   const fullName=(metadata.first_name||metadata.full_name||metadata.name||[metadata.first_name,metadata.last_name].filter(Boolean).join(" ")||"").trim();
   const displayName=fullName.split(/\s+/)[0]||((user.email||"Client").split("@")[0]);
   link.hidden=true;
   header.classList.add("is-client-authenticated");
   identity.hidden=false;
   identity.href="./customer-dashboard.html";
   identity.querySelector(".client-name").textContent=displayName;
   identity.setAttribute("aria-label",displayName+" — account active");
 };
 const start=()=>{
   if(!window.supabase?.createClient)return;
   const db=window.supabase.createClient(
     "https://nkxlinsuqypxwztsykpq.supabase.co",
     "sb_publishable_icNM84RMFTDk-uXVi3Fh_Q_XKRDK7uG",
     {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.lkAuthStorage}}
   );
   db.auth.getSession().then(({data,error})=>{if(!error)render(data.session)});
   db.auth.onAuthStateChange((_event,session)=>render(session));
 };
 if(window.supabase?.createClient)start();
 else window.addEventListener("load",start,{once:true});
})();