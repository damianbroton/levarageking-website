(()=> {
 const LANGS=[
  ["en","English","🇬🇧"],["es","Español","🇪🇸"],["ar","العربية","🇸🇦"],
  ["pt","Português","🇵🇹"],["he","עברית","🇮🇱"],["ru","Русский","🇷🇺"],
  ["de","Deutsch","🇩🇪"],["sv","Svenska","🇸🇪"],["fr","Français","🇫🇷"],
  ["it","Italiano","🇮🇹"],["zh-CN","中文","🇨🇳"],["ja","日本語","🇯🇵"],
  ["th","ไทย","🇹🇭"],["fa","فارسی","🇮🇷"],["id","Bahasa Indonesia","🇮🇩"]
 ];
 const KEY="lkSiteLanguage";
 const get=()=>{try{return localStorage.getItem(KEY)||"en"}catch(e){return"en"}};
 const setCookie=v=>{document.cookie="googtrans=/en/"+v+";path=/;max-age=31536000;SameSite=Lax"};
 const style=document.createElement("style");
 style.textContent=`
 .lk-site-header{position:relative}
 .lk-main-nav.lk-has-language{flex-wrap:wrap;order:2;margin-left:0}
 .lk-language{position:relative;order:1;z-index:80;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;margin:0 14px 0 auto;padding:0;border:0;background:transparent;color:#fff;font:700 13px/1.2 inherit;white-space:nowrap}
 .lk-language-trigger{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:36px;padding:9px 11px;border:1px solid #49365f;border-radius:9px;background:#a879ff18;color:#fff;font:inherit;cursor:pointer;white-space:nowrap;box-shadow:none}
 .lk-language-trigger:hover,.lk-language.is-open .lk-language-trigger{border-color:#b68aff;background:#a879ff25;box-shadow:0 0 16px #a879ff35}
 .lk-language-trigger .lk-language-chevron{font-size:10px;opacity:.8;transition:transform .18s ease}\n .lk-language-trigger-flag{display:block;width:22px;height:16px;flex:0 0 22px;object-fit:cover;border-radius:3px;box-shadow:0 0 0 1px rgba(255,255,255,.2)}
 .lk-language.is-open .lk-language-chevron{transform:rotate(180deg)}
 .lk-language-menu{position:absolute;top:calc(100% + 9px);left:50%;transform:translateX(-50%);display:none;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;width:min(310px,calc(100vw - 24px));max-height:min(58vh,480px);overflow-y:auto;padding:8px;border:1px solid #74549b;border-radius:14px;background:linear-gradient(145deg,rgba(24,18,39,.98),rgba(10,12,25,.98));box-shadow:0 18px 48px rgba(0,0,0,.48),0 0 24px rgba(141,85,255,.16);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
 .lk-language.is-open{z-index:10000}
 .lk-language.is-open .lk-language-menu{display:grid;background:#100d1c;border-color:#9a73c8;backdrop-filter:none;-webkit-backdrop-filter:none}
 .lk-language-option{display:flex;align-items:center;gap:9px;min-width:0;min-height:39px;padding:7px 8px;border:1px solid #49365f;border-radius:9px;background:rgba(168,121,255,.07);color:#f7f4ff;font:600 12px/1.2 inherit;text-align:left;cursor:pointer;transition:background .18s,border-color .18s,box-shadow .18s}
 .lk-language-option:hover,.lk-language-option:focus-visible{outline:none;border-color:#b68aff;background:rgba(168,121,255,.18);box-shadow:0 0 13px rgba(168,121,255,.18)}
 .lk-language-option[aria-current="true"]{border-color:#42d99b;background:rgba(66,217,155,.10);box-shadow:inset 0 0 0 1px rgba(66,217,155,.12)}
 .lk-language-flag{display:block;width:22px;height:16px;flex:0 0 22px;object-fit:cover;border-radius:3px;box-shadow:0 0 0 1px rgba(255,255,255,.2)}
 .lk-language-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n .lk-currency-flag{width:22px;height:16px;flex:0 0 22px;object-fit:cover;border-radius:3px;box-shadow:0 0 0 1px rgba(255,255,255,.2)}\n .lk-currency{margin-top:0;align-self:center}\n @media(max-width:760px){.lk-currency{margin:0 auto 8px;order:2}.lk-language{order:1}.lk-main-nav.lk-has-language{order:3}}
 .goog-te-banner-frame,.goog-te-balloon-frame,#goog-gt-tt{display:none!important}
 body{top:0!important}.skiptranslate{display:none!important}
 html.lk-rtl,html.lk-rtl body{direction:rtl}
 html.lk-rtl .lk-main-nav{direction:rtl}
 html.lk-rtl .lk-language-menu{direction:rtl}
 html.lk-rtl .lk-language-option{text-align:right}
 @media(max-width:760px){
  .lk-language{position:relative;order:1;align-self:center;margin:0 auto 8px;transform:none;font-size:11px}
  .lk-language-trigger{min-height:32px;padding:7px 9px;font-size:11px}
  .lk-language-menu{top:calc(100% + 7px);background:#100d1c;box-shadow:0 20px 55px rgba(0,0,0,.9)}
  .lk-language.is-open{z-index:10000}
  .lk-main-nav.lk-has-language{order:2;width:100%;justify-content:center;gap:10px;row-gap:8px;padding-bottom:8px}
  /* Instagram profile links are phone-only. */
  .lk-mobile-instagrams{display:none}
  /* Unified phone header layout on every page. */
  @media(max-width:760px){
   header.lk-site-header,header.lk-site-header.is-client-authenticated{
    display:grid!important;
    grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;
    grid-template-areas:"social social" "identity currency" "language language" "navigation navigation"!important;
    align-items:center!important;justify-items:stretch!important;align-content:start!important;
    column-gap:10px!important;row-gap:12px!important;width:100%!important;
    height:auto!important;min-height:0!important;padding:12px 12px 14px!important;
    margin:0!important;box-sizing:border-box!important;
   }
   header.lk-site-header>.brand{display:none!important}
   header.lk-site-header>.lk-mobile-instagrams{
    grid-area:social!important;display:flex!important;width:100%!important;
    max-width:440px!important;align-self:center!important;justify-self:center!important;
    margin:0 auto 2px!important;padding:0 2px!important;align-items:center!important;
    justify-content:space-evenly!important;gap:10px!important;box-sizing:border-box!important;
   }
   header.lk-site-header>.lk-mobile-instagrams>a{
    display:inline-flex!important;flex:1 1 0!important;min-width:0!important;
    align-items:center!important;justify-content:center!important;gap:7px!important;
    padding:9px 5px!important;border:1px solid rgba(168,121,255,.32)!important;
    border-radius:12px!important;background:linear-gradient(135deg,rgba(31,23,50,.92),rgba(12,17,34,.92))!important;
    color:#eee7ff!important;text-decoration:none!important;white-space:nowrap!important;
    font:600 clamp(10px,2.7vw,12px)/1.2 "DM Sans",sans-serif!important;
   }
   .lk-ig-icon{display:inline-grid!important;place-items:center!important;flex:0 0 19px!important;
    width:19px!important;height:19px!important;border:1.5px solid #d5b8ff!important;
    border-radius:6px!important;color:#d5b8ff!important;font:700 19px/15px Arial,sans-serif!important}
   header.lk-site-header>.lk-client-identity{
    grid-area:identity!important;justify-self:end!important;align-self:center!important;
    margin:0!important;max-width:100%!important;min-width:0!important;padding:8px 10px!important;
    gap:7px!important;font-size:clamp(10px,2.8vw,13px)!important;
    border-radius:11px!important;white-space:nowrap!important;
   }
   header.lk-site-header>.lk-client-identity[hidden]{display:none!important}
   header.lk-site-header>.lk-client-identity .client-name{
    display:block!important;max-width:27vw!important;overflow:hidden!important;
    text-overflow:ellipsis!important;white-space:nowrap!important;
   }
   header.lk-site-header>.lk-client-identity .online-dot{
    width:8px!important;height:8px!important;min-width:8px!important;
    min-height:8px!important;flex-basis:8px!important;
   }
   header.lk-site-header>.lk-currency{
    grid-area:currency!important;justify-self:start!important;align-self:center!important;
    margin:0!important;min-width:0!important;
   }
   header.lk-site-header:not(.is-client-authenticated)>.lk-currency{
    grid-column:1/-1!important;justify-self:center!important;
   }
   header.lk-site-header>.lk-language:not(.lk-currency){
    grid-area:language!important;justify-self:center!important;align-self:center!important;margin:0!important;
   }
   header.lk-site-header>nav.lk-main-nav{
    grid-area:navigation!important;display:flex!important;align-self:stretch!important;
    justify-self:stretch!important;width:100%!important;min-width:0!important;max-width:none!important;
    margin:0!important;padding:0!important;gap:clamp(2px,1vw,8px)!important;
    justify-content:space-between!important;flex-wrap:nowrap!important;
   }
   header.lk-site-header>nav.lk-main-nav>a{
    flex:0 1 auto!important;min-width:0!important;padding:7px 4px!important;
    font-size:clamp(9px,2.4vw,12px)!important;
   }
  }
 
  header.lk-site-header.is-client-authenticated>.lk-client-identity{order:-2!important;display:inline-flex!important;align-self:center!important;margin:0 auto 8px!important}
  header.lk-site-header.is-client-authenticated>.lk-language{order:-1!important;display:inline-flex!important;align-self:center!important;margin:0 auto 8px!important}
  header.lk-site-header.is-client-authenticated>.lk-currency{order:0!important;display:inline-flex!important;margin:0 auto 8px!important}header.lk-site-header.is-client-authenticated>nav.lk-main-nav{order:1!important;margin:0!important;width:100%!important}
 }
 `;
 document.head.appendChild(style);
 const nav=document.querySelector(".lk-main-nav");
 if(nav){
  const header=nav.parentElement;
  let socials=header.querySelector(".lk-mobile-instagrams");
  if(!socials){
   socials=document.createElement("div");
   socials.className="lk-mobile-instagrams";
   socials.setAttribute("aria-label","LevarageKing Instagram profiles");
   socials.innerHTML='<a href="https://www.instagram.com/damianbroton0/" target="_blank" rel="noopener noreferrer"><span class="lk-ig-icon" aria-hidden="true">◎</span><span>@damianbroton0</span></a><a href="https://www.instagram.com/thelevarageking/" target="_blank" rel="noopener noreferrer"><span class="lk-ig-icon" aria-hidden="true">◎</span><span>@thelevarageking</span></a>';
  }
  header.insertBefore(socials,header.firstChild);
 }
 if(nav&&!nav.querySelector(".lk-language")){
  nav.classList.add("lk-has-language");
  const wrap=document.createElement("div");
  wrap.className="lk-language";
  wrap.innerHTML='<button class="lk-language-trigger" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Choose website language"><img class="lk-language-trigger-flag" alt=""><span class="lk-language-current">English</span><span class="lk-language-chevron" aria-hidden="true">▾</span></button><div class="lk-language-menu" role="menu" aria-label="Website languages"></div>';
  const trigger=wrap.querySelector(".lk-language-trigger");
  const menu=wrap.querySelector(".lk-language-menu");
  const current=wrap.querySelector(".lk-language-current");
  const triggerFlag=wrap.querySelector(".lk-language-trigger-flag");
  const selected=get();
  const close=()=>{wrap.classList.remove("is-open");trigger.setAttribute("aria-expanded","false")};
  const choose=(code)=>{try{localStorage.setItem(KEY,code)}catch(e){}setCookie(code);location.reload()};
  LANGS.forEach(([code,name,flag])=>{
   const item=document.createElement("button");
   item.type="button";item.className="lk-language-option";item.setAttribute("role","menuitem");
   item.setAttribute("aria-current",String(code===selected));
   const country=({en:"gb",es:"es",ar:"sa",pt:"pt",he:"il",ru:"ru",de:"de",sv:"se",fr:"fr",it:"it","zh-CN":"cn",ja:"jp",th:"th",fa:"ir",id:"id"})[code];
   item.innerHTML='<img class="lk-language-flag" alt="" loading="lazy"><span class="lk-language-name"></span>';
   const flagImage=item.querySelector(".lk-language-flag");
   flagImage.src="https://flagcdn.com/w40/"+country+".png";
   flagImage.onerror=()=>{flagImage.replaceWith(document.createTextNode(flag))};
   item.querySelector(".lk-language-name").textContent=name;
   item.addEventListener("click",()=>choose(code));
   menu.appendChild(item);
   if(code===selected){current.textContent=name;triggerFlag.src="https://flagcdn.com/w40/"+country+".png";triggerFlag.onerror=()=>{triggerFlag.replaceWith(document.createTextNode(flag))};}
  });
  trigger.addEventListener("click",()=>{
   const open=!wrap.classList.contains("is-open");
   wrap.classList.toggle("is-open",open);trigger.setAttribute("aria-expanded",String(open));
  });
  document.addEventListener("click",e=>{if(!wrap.contains(e.target))close()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"){close();trigger.focus()}});
  nav.parentElement.insertBefore(wrap,nav);
  const CURRENCIES=[
   ["GBP","British Pound","£","🇬🇧"],["EUR","Euro","€","🇪🇺"],["SAR","Saudi Riyal","﷼","🇸🇦"],["ILS","Israeli Shekel","₪","🇮🇱"],["RUB","Russian Ruble","₽","🇷🇺"],["SEK","Swedish Krona","kr","🇸🇪"],["CNY","Chinese Yuan","¥","🇨🇳"],["JPY","Japanese Yen","¥","🇯🇵"],["THB","Thai Baht","฿","🇹🇭"],["IRR","Iranian Rial","﷼","🇮🇷"],["IDR","Indonesian Rupiah","Rp","🇮🇩"]
  ];
  const CKEY="lkSiteCurrency";
  const getCurrency=()=>{try{return localStorage.getItem(CKEY)||"GBP"}catch(e){return"GBP"}};
  const currencyWrap=document.createElement("div");
  currencyWrap.className="lk-language lk-currency";
  currencyWrap.innerHTML='<button class="lk-language-trigger" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Choose currency"><img class="lk-language-trigger-flag lk-currency-trigger-flag" alt=""><span class="lk-currency-current">GBP (£)</span><span class="lk-language-chevron" aria-hidden="true">▾</span></button><div class="lk-language-menu" role="menu" aria-label="Currencies"></div>';
  const currencyTrigger=currencyWrap.querySelector(".lk-language-trigger");
  const currencyMenu=currencyWrap.querySelector(".lk-language-menu");
  const currencyCurrent=currencyWrap.querySelector(".lk-currency-current");
  const currencyTriggerFlag=currencyWrap.querySelector(".lk-currency-trigger-flag");
  const selectedCurrency=getCurrency();
  const closeCurrency=()=>{currencyWrap.classList.remove("is-open");currencyTrigger.setAttribute("aria-expanded","false")};
  CURRENCIES.forEach(([code,name,symbol,flag])=>{
   const item=document.createElement("button");item.type="button";item.className="lk-language-option";item.setAttribute("role","menuitem");item.setAttribute("aria-current",String(code===selectedCurrency));
   const currencyCountry=({GBP:"gb",EUR:"eu",SAR:"sa",ILS:"il",RUB:"ru",SEK:"se",CNY:"cn",JPY:"jp",THB:"th",IRR:"ir",IDR:"id"})[code];
   item.innerHTML='<img class="lk-language-flag lk-currency-flag" alt="" loading="lazy"><span class="lk-language-name"></span>';
   const currencyFlag=item.querySelector(".lk-currency-flag");
   currencyFlag.src="https://flagcdn.com/w40/"+currencyCountry+".png";
   currencyFlag.onerror=()=>{currencyFlag.replaceWith(document.createTextNode(flag))};
   item.querySelector(".lk-language-name").textContent=name+" ("+code+")";
   item.addEventListener("click",()=>{try{localStorage.setItem(CKEY,code)}catch(e){}window.dispatchEvent(new CustomEvent("lk-currency-change",{detail:{currency:code}}));currencyCurrent.textContent=code+" ("+symbol+")";currencyTriggerFlag.src="https://flagcdn.com/w40/"+currencyCountry+".png";currencyMenu.querySelectorAll(".lk-language-option").forEach(x=>x.setAttribute("aria-current","false"));item.setAttribute("aria-current","true");closeCurrency()});
   currencyMenu.appendChild(item);
   if(code===selectedCurrency){currencyCurrent.textContent=code+" ("+symbol+")";currencyTriggerFlag.src="https://flagcdn.com/w40/"+currencyCountry+".png";currencyTriggerFlag.onerror=()=>{currencyTriggerFlag.replaceWith(document.createTextNode(flag))};}
  });
  currencyTrigger.addEventListener("click",()=>{const open=!currencyWrap.classList.contains("is-open");currencyWrap.classList.toggle("is-open",open);currencyTrigger.setAttribute("aria-expanded",String(open))});
  document.addEventListener("click",e=>{if(!currencyWrap.contains(e.target))closeCurrency()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCurrency()});
  nav.parentElement.insertBefore(currencyWrap,nav);
  const currencySymbols={GBP:"£",EUR:"€",SAR:"﷼",ILS:"₪",RUB:"₽",SEK:"kr",CNY:"¥",JPY:"¥",THB:"฿",IRR:"﷼",IDR:"Rp"};
  let lkRates={GBP:1};
  window.lkFormatPrice=(gbp)=>{
   const code=getCurrency();
   const amount=Number(gbp);
   if(!Number.isFinite(amount))return "";
   if(code==="GBP")return "£"+Math.ceil(amount).toLocaleString("en-GB");
   const rate=lkRates[code];
   if(!rate)return "£"+Math.ceil(amount).toLocaleString("en-GB")+" (GBP)";
   const converted=Math.ceil((amount+5)*rate);
   return currencySymbols[code]+" "+converted.toLocaleString(undefined,{maximumFractionDigits:0});
  };
  fetch("https://open.er-api.com/v6/latest/GBP").then(r=>r.json()).then(data=>{
   if(data&&data.result==="success"&&data.rates){lkRates={...lkRates,...data.rates};window.dispatchEvent(new Event("lk-currency-rates-ready"));}
  }).catch(()=>{});


 }
 const lang=get();
 document.documentElement.classList.toggle("lk-rtl",["ar","he","fa"].includes(lang));
 if(lang!=="en")setCookie(lang);
 window.googleTranslateElementInit=()=>{
  if(window.google?.translate?.TranslateElement){
   new google.translate.TranslateElement({pageLanguage:"en",includedLanguages:LANGS.map(x=>x[0]).join(","),autoDisplay:false},"lk-google-translate");
   const apply=()=>{const c=document.querySelector(".goog-te-combo");if(c&&lang!=="en"&&c.value!==lang){c.value=lang;c.dispatchEvent(new Event("change"))}};
   apply();setTimeout(apply,800);setTimeout(apply,1800);
  }
 };
 const hidden=document.createElement("div");hidden.id="lk-google-translate";hidden.style.display="none";document.body.appendChild(hidden);
 const api=document.createElement("script");api.src="https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";api.async=true;document.head.appendChild(api);
})();