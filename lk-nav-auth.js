/* Keep the signed-in client identity consistent in the shared header on every page. */
(()=> {
 const nav=document.querySelector("header.lk-site-header nav.lk-main-nav");
 if(!nav)return;
 const link=nav.querySelector("a.login");
 if(!link)return;
 const render=(session)=>{
   if(!session?.user){
     link.classList.remove("client-status");
     link.textContent="Log In";
     link.href="./login.html";
     link.removeAttribute("aria-label");
     return;
   }
   const user=session.user;
   const metadata=user.user_metadata||{};
   const fullName=(metadata.full_name||metadata.name||[metadata.first_name,metadata.last_name].filter(Boolean).join(" ")||"").trim();
   const displayName=fullName||((user.email||"Client").split("@")[0]);
   link.classList.add("client-status");
   link.href="./customer-dashboard.html";
   link.innerHTML='<span class="online-dot" aria-hidden="true"></span><span class="client-name"></span>';
   link.querySelector(".client-name").textContent=displayName;
   link.setAttribute("aria-label",displayName+" — account active");
 };
 const start=()=>{
   if(!window.supabase?.createClient)return;
   const db=window.supabase.createClient(
     "https://nkxlinsuqypxwztsykpq.supabase.co",
     "sb_publishable_icNM84RMFTDk-uXVi3fH_Q_XKRDK7uG",
     {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.lkAuthStorage}}
   );
   db.auth.getSession().then(({data,error})=>{if(!error)render(data.session)});
   db.auth.onAuthStateChange((_event,session)=>render(session));
 };
 if(window.supabase?.createClient)start();
 else window.addEventListener("load",start,{once:true});
})();