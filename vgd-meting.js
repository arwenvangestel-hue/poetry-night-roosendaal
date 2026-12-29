(() => {
  'use strict';
  if (window.__vgdMeasurement) return;
  window.__vgdMeasurement = true;
  const config = {"hosts": ["openpoetrynight.nl", "www.openpoetrynight.nl"], "pages": ["/"], "form": null};
  const policy = '/cookievoorwaarden';
  const cookie = 'vgd_statistiek_v1';
  const sessionKey = 'vgd_bezoek_v1';
  const endpoint = 'https://vangesteldigitaal.nl/api/klantmeting';
  const normalize = path => path.replace(/\/index\.html$/, '/').replace(/\/$/, '') || '/';
  const publicPage = path => config.pages.includes(normalize(path)) ? normalize(path) : null;
  const choice = () => document.cookie.split(/;\s*/).find(x => x.startsWith(cookie + '='))?.slice(cookie.length + 1);
  const consenting = () => choice() === 'yes';
  const isProduction = config.hosts.includes(location.hostname);
  const policyPage = () => normalize(location.pathname).replace(/\.html$/, '') === policy;
  let page = publicPage(location.pathname), visibleFrom = null, fraction = 0, depth = 0;
  let current, field = '', formVisit = '', started = false, sdkLoaded = false;
  function forget() {
    current = null; field = ''; formVisit = ''; visibleFrom = null; fraction = 0; depth = 0; started = false;
    try { sessionStorage.removeItem(sessionKey); } catch {}
  }
  function visit() {
    if (!consenting() || !page || !isProduction) return null;
    const now = Date.now();
    if (!current) { try { current = JSON.parse(sessionStorage.getItem(sessionKey)); } catch {} }
    if (!current || now-current.last >= 1800000 || now-current.born >= 43200000 || current.step >= 500) {
      current = {id:crypto.randomUUID(), born:now, last:now, step:0};
    }
    return current;
  }
  function send(name, value = '') {
    const v = visit();
    if (!v) return;
    v.step++; v.last = Date.now();
    try { sessionStorage.setItem(sessionKey, JSON.stringify(v)); } catch {}
    const body = JSON.stringify({version:1, visit:v.id, sequence:v.step, page, name, value});
    async function deliver(retry) {
      if (!consenting() || current?.id !== v.id) return;
      try {
        const response = await fetch(endpoint,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},keepalive:true,body});
        if (response.status < 500) return;
      } catch {}
      if (retry) setTimeout(() => deliver(false),1000);
    }
    void deliver(true);
  }
  function recordTime() {
    if (visibleFrom === null) return;
    fraction += Math.max(0, performance.now()-visibleFrom);
    visibleFrom = null;
    const seconds = Math.min(3600,Math.floor(fraction/1000));
    fraction %= 1000;
    if (seconds) send('visible_seconds',seconds);
  }
  function resume() {
    if (page && consenting() && !document.hidden && visibleFrom === null) visibleFrom = performance.now();
  }
  function start() {
    if (!consenting() || !page || !isProduction || started) return;
    started = true; send('view'); resume();
    if (sdkLoaded) return;
    sdkLoaded = true;
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    window.va('beforeSend', event => {
      const url = new URL(event.url,location.origin);
      if (!consenting() || url.origin !== location.origin || !publicPage(url.pathname)) return null;
      return {...event,url:url.origin+publicPage(url.pathname)};
    });
    const script = document.createElement('script');
    script.src = '/_vercel/insights/script.js'; script.defer = true; script.referrerPolicy = 'no-referrer';
    document.head.append(script);
  }
  const styles = document.createElement('link');
  styles.rel='stylesheet'; styles.href='/vgd-meting.css'; document.head.append(styles);
  const panel = document.createElement('section');
  panel.className='vgd-consent'; panel.setAttribute('aria-labelledby','vgd-consent-title');
  panel.innerHTML='<strong id="vgd-consent-title">Mogen we meten hoe u onze website gebruikt?</strong><small>Met uw toestemming meten we pagina’s, klikken'+(config.form?' en stappen in het contactformulier':' en leestijd')+' om deze site te verbeteren. <a href="/cookievoorwaarden.html">Privacy- en cookievoorwaarden</a></small><div><button type="button" data-choice="no">Weigeren</button><button type="button" data-choice="yes">Toestaan</button></div>';
  document.body.append(panel);
  const switcher = document.querySelector('#vgd-personal');
  const state = document.querySelector('#vgd-state');
  function refresh() {
    panel.hidden=(!page || policyPage() || ['no','yes'].includes(choice()));
    if (switcher) { switcher.checked=consenting(); state.textContent=consenting()?'Aan':'Uit'; }
    if (!consenting()) forget();
    else start();
  }
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('vgd_statistiek'):null;
  function setChoice(yes) {
    document.cookie=cookie+'='+(yes?'yes':'no')+'; Path=/; Max-Age=15552000; SameSite=Lax; Secure';
    refresh(); channel?.postMessage('choice');
  }
  panel.addEventListener('click',e=>{const b=e.target.closest('button[data-choice]');if (b) setChoice(b.dataset.choice==='yes');});
  switcher?.addEventListener('change',()=>setChoice(switcher.checked));
  channel?.addEventListener('message',refresh);
  function route() {
    const next=publicPage(location.pathname);
    if (next!==page) {
      recordTime(); page=next; depth=0; fraction=0; field=''; started=false;
    }
    refresh();
  }
  addEventListener('vgd:route',route); addEventListener('pageshow',route);
  addEventListener('focus',refresh); addEventListener('pagehide',recordTime);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) recordTime();else {route();resume();}});
  document.addEventListener('scroll',()=>{
    if(!page || !consenting() || !scrollY || document.hidden) return;
    const next=Math.min(100,25*Math.floor(4*(scrollY+innerHeight+1)/document.documentElement.scrollHeight));
    if(next>depth){depth=next;send('scroll',depth);}
  },{passive:true});
  document.addEventListener('click',e=>{
    if(!page || !consenting()) return;
    const a=e.target.closest?.('a[href]');
    if(!a || panel.contains(a)) return;
    const u=new URL(a.href,location.href);
    let kind;
    if(u.protocol==='mailto:' || a.matches('[data-vgd-email]')) kind='email';
    else if(u.protocol==='tel:') kind='phone';
    else if(!['https:','http:'].includes(u.protocol)) return;
    else if(a.hasAttribute('download') || /\.(pdf|csv|zip)$/i.test(u.pathname)) kind='download';
    else if(u.origin!==location.origin) kind='external';
    else if(publicPage(u.pathname)) kind='navigation';
    if(kind) send('click',kind);
  });
  const groups = {"naam": "details", "name": "details", "email": "details", "organisation": "details", "organisatie": "details", "telefoon": "details", "phone": "details", "requestType": "topic", "eventDate": "topic", "location": "topic", "dienst": "topic", "groupType": "topic", "groupSize": "topic", "preferredDate": "topic", "walk": "topic", "foodAndDrink": "topic", "message": "message", "bericht": "message"};
  function begin() {
    const v=visit();
    if(!v || !config.form || page!==config.form) return false;
    if(formVisit!==v.id){formVisit=v.id;field='';send('form_start');}
    return true;
  }
  document.addEventListener('input',e=>{
    if(!e.target.closest?.('[data-vgd-form]')) return;
    const group=Object.hasOwn(groups,e.target.name)?groups[e.target.name]:null;
    if(group && begin() && field!==group){field=group;send('form_field',group);}
  });
  let invalidPending=false;
  function invalid() {
    if(invalidPending || !begin()) return;
    invalidPending=true;field='';send('form_invalid');queueMicrotask(()=>{invalidPending=false;});
  }
  document.addEventListener('invalid',e=>{if(e.target.closest?.('[data-vgd-form]')) invalid();},true);
  addEventListener('vgd:form',e=>{
    if(e.detail==='form_invalid'){invalid();return;}
    if(!['form_attempt','form_success','form_error'].includes(e.detail) || !begin()) return;
    send(e.detail);field='';
  });
  refresh();
})();
