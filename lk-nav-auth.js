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
   const displayName=fullName.split(/\\s+/)[0]||((user.email||"Client").split("@")[0]);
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