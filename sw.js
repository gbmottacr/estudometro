// A versão compartilhada também identifica a atualização exibida nos Ajustes.
import {CACHE_VERSION} from './src/version.js';

import {openStorage} from './src/storage.js';
const prefix = 'estudometro:' + self.registration.scope + ':';
const cacheName = prefix + CACHE_VERSION;
const assets = [
  "src/theme.js","styles/themes.css","src/presence.js","src/study-block.js","src/profile-header.js","src/friends.js","src/diagnostics.js","src/sync.js","src/journal.js","src/sync-model.js",
  "account.html","src/account-state.js","src/account.js","src/profile-save.js","src/boot.js","styles/account.css",
  "src/config.js","vendor/supabase.js","vendor/supabase-LICENSE.txt",
  "src/modal-flow.js",
  "src/pwa-update.js",
  "src/mascots.js","assets/avatar/gon-1.png","assets/avatar/gon-2.png","assets/avatar/gon-3.png","assets/avatar/gon-4.png",
  "src/question-dashboard.js","src/question-stats.js","styles/questions.css","src/questions.js","src/question-model.js",
  "./assets/avatar/senku-1.png","./assets/avatar/senku-2.png","./assets/avatar/senku-3.png","./assets/avatar/senku-4.png",
  "src/avatar.js","assets/avatar/frog-0-base.svg","assets/avatar/frog-1-focused.svg","assets/avatar/frog-2-legend.svg","assets/avatar/frog-3-legend-blue.svg",
  "assets/icon-source.svg","icons/login.svg","icons/favicon.png","icons/brand-white.png",
  "sw.js",
  "src/long-session.js","src/session-controls.js","audio/silencio.wav",
  "index.html",
  "test.html",
  "manifest.json",
  "icons/app-192-maskable.png",
  "icons/app-192.png",
  "icons/app-512-maskable.png",
  "icons/app-512.png",
  "icons/apple-touch-icon.png",
  "icons/assinatura.png",
  "icons/assinatura.svg",
  "icons/horizontal.png",
  "icons/horizontal.svg",
  "icons/icon.png",
  "icons/icon.svg",
  "icons/reversed-clear.png",
  "icons/reversed-clear.svg",
  "icons/wordmark-white.png",
  "icons/wordmark-white.svg",
  "icons/wordmark.png",
  "icons/wordmark.svg",
  "styles/base.css",
  "styles/motion.css",
  "vendor/chart-LICENSE.md",
  "vendor/chart.umd.js",
  "vendor/raleway-OFL.txt",
  "vendor/raleway-variable.ttf",
  "src/app.js",
  "src/backup.js",
  "src/dates.js",
  "src/examples.js",
  "src/exams.js",
  "src/goals.js",
  "src/heatmap.js",
  "src/history-model.js",
  "src/history.js",
  "src/model.js",
  "src/motion.js",
  "src/stats-dashboard.js",
  "src/stats.js",
  "src/storage.js",
  "src/test.js",
  "src/version.js"
];
const urls = new Set(assets.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...urls].map(url => new Request(url, {cache:'reload'})));
    // As primeiras versões não tinham botão para ativar um worker em espera.
    const legacy=await caches.keys();
    if(legacy.some(key=>key.startsWith(prefix) && /^2026\.12\.02\.(?:[1-9]|1[0-3])$/.test(key.slice(prefix.length))))
      await self.skipWaiting();

  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
    for (const client of await self.clients.matchAll()) client.postMessage({version:CACHE_VERSION});
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (url.href === self.registration.scope) url.pathname += 'index.html';
  if (!urls.has(url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache=>{
    const response=await cache.match(url.href);
    if(!response)return new Response('Cache incompleto. Reabra para atualizar.',{status:503});
    if(!url.pathname.endsWith('/audio/silencio.wav'))return response;
    const bytes=await response.arrayBuffer(),range=event.request.headers.get('Range');
    const headers={'Content-Type':'audio/wav','Accept-Ranges':'bytes'};
    if(!range)return new Response(bytes,{headers});
    const parts=/^bytes=(\d+)-(\d*)$/.exec(range);
    if(!parts)return new Response(bytes,{headers});
    const start=Number(parts[1]),end=Math.min(bytes.byteLength-1,parts[2]?Number(parts[2]):bytes.byteLength-1);
    if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+bytes.byteLength}});
    return new Response(bytes.slice(start,end+1),{status:206,headers:{...headers,'Content-Range':'bytes '+start+'-'+end+'/'+bytes.byteLength}});
  }));
});





self.addEventListener('message',e=>{if(e.data?.type==='APPLY_UPDATE')e.waitUntil(self.skipWaiting());});

self.addEventListener('message',e=>{if(e.data?.type==='VERSION')e.source?.postMessage({version:CACHE_VERSION});});


const notificationTag='estudometro-sessao';
async function syncNotification(db){
  if(!self.registration.getNotifications)return;
  const active=await db.getActive(),enabled=await db.getSetting('notificationControls');
  if(!active || !enabled || self.Notification?.permission!=='granted'){
    for(const n of await self.registration.getNotifications({tag:notificationTag}))n.close();
    return;
  }
  const subjects=await db.getSubjects(),name=subjects.find(s=>s.id===active.subjectId)?.name ?? 'Estudo';
  const paused=active.pauses.at(-1)?.end===null;
  const actions=paused?[]:[{action:'pause',title:'Pausar'}];actions.push({action:'finish',title:'Finalizar'});
  await self.registration.showNotification(name,{body:(paused?'Pausada':'Em estudo')+' · início às '+new Date(active.start).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),tag:notificationTag,silent:true,renotify:false,icon:new URL('./icons/app-192.png',self.registration.scope).href,data:{id:active.id,database:db.name},actions});
}
async function withDatabase(action,name='estudometro'){
  if(name!=='estudometro'&&!/^estudometro-account-[0-9a-f-]{36}$/i.test(name))return;
  const db=await openStorage(name);
  try{await action(db);}finally{db.close();}
}
self.addEventListener('message',e=>{
  if(e.data?.type==='SYNC_CONTROLS')e.waitUntil(withDatabase(syncNotification,e.data.database).catch(()=>{}));
});
self.addEventListener('notificationclick',e=>{
  if(e.notification.tag!==notificationTag)return;
  e.waitUntil(withDatabase(async db=>{
    const active=await db.getActive(),id=e.notification.data?.id;
    if(!active || active.id!==id){e.notification.close();return;}
    const windows=(await self.clients.matchAll({type:'window'})).filter(c=>c.url.startsWith(self.registration.scope));
    if(e.action==='pause'||e.action==='finish')await db.setPaused(id,true);
    if(e.action==='finish')await db.saveSetting('pendingFinish',id);
    for(const client of windows)client.postMessage({type:'SESSION_ACTION'});
    if(e.action!=='pause'){
      const page=windows.find(c=>c.focused) ?? windows[0];
      if(page)await page.focus();else await self.clients.openWindow(self.registration.scope);
    }
    await syncNotification(db);
  },e.notification.data?.database).catch(()=>{}));
});
