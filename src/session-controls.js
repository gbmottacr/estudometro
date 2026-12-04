import {activeIntervals} from './dates.js';
export function notificationControls({db,change,finish,current}){
  const input=document.getElementById('notificationControls'),status=document.getElementById('notificationStatus');
  const supported='serviceWorker' in navigator && 'Notification' in window && 'mediaSession' in navigator &&
    'MediaMetadata' in window && typeof ServiceWorkerRegistration!=='undefined' && 'showNotification' in ServiceWorkerRegistration.prototype;
  const audio=new Audio(new URL('../audio/silencio.wav',import.meta.url));audio.loop=true;audio.preload='none';
  let enabled=false, lastKey='',lastSlot=-1;
  function prime(){if(enabled)audio.play().catch(()=>{});}
  function send(){navigator.serviceWorker?.getRegistration().then(reg=>reg?.active?.postMessage({type:'SYNC_CONTROLS',database:db.name})).catch(()=>{});}
  function media(action,handler){try{navigator.mediaSession.setActionHandler(action,handler);}catch{}}
  function tick(now=Date.now()){
    const {active,subjects}=current();
    if(!enabled||!active||active.pauses.at(-1)?.end===null)return;
    const slot=Math.floor(now/30000);if(slot===lastSlot)return;lastSlot=slot;
    const end=Math.max(now,active.start,active.pauses.at(-1)?.end ?? 0);
    const seconds=Math.floor(activeIntervals(active,end).reduce((n,[a,b])=>n+b-a,0)/1000);
    const clock=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
    const name=subjects.find(s=>s.id===active.subjectId)?.name ?? 'Estudo';
    navigator.mediaSession.metadata=new MediaMetadata({title:name+' · '+clock,artist:'Estudômetro',artwork:[{src:new URL('../icons/app-192.png',import.meta.url).href,sizes:'192x192',type:'image/png'}]});
  }
  function sync(setting){
    enabled=supported && !!setting && Notification.permission==='granted';
    input.disabled=!supported || Notification.permission==='denied';input.checked=enabled;
    status.textContent=!supported?'Controle indisponível neste navegador.':Notification.permission==='denied'?'Permissão bloqueada nas configurações do navegador.':'';
    const {active,subjects}=current();
    const key=JSON.stringify([enabled,active?.id,active?.updatedAt,subjects?.find(s=>s.id===active?.subjectId)?.name]);
    if(key===lastKey)return;lastKey=key;lastSlot=-1;send();
    const running=enabled && active && active.pauses.at(-1)?.end!==null;
    if(running)prime();else audio.pause();
    if(!supported)return;
    navigator.mediaSession.playbackState=enabled&&active?(running?'playing':'paused'):'none';
    if(!enabled||!active)navigator.mediaSession.metadata=null;
    for(const [action,pause] of [['play',false],['pause',true]])media(action,enabled&&active?()=>{
      if(!pause)prime();change(()=>db.setPaused(active.id,pause));
    }:null);
    media('stop',enabled&&active?finish:null);tick();
  }
  input.onchange=async()=>{
    let allow=input.checked;
    try{
      if(allow)allow=(await Notification.requestPermission())==='granted';
      await change(()=>db.saveSetting('notificationControls',allow));
    }catch{sync(false);}
  };
  navigator.serviceWorker?.addEventListener('controllerchange',send);
  return {prime,sync,tick};
}