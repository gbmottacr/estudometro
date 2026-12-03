export function setupUpdates({workers,banner,button,page,version,reload,unavailable}){
  if(!workers)return;
  let applying=false;

  workers.addEventListener('controllerchange',()=>{
    if(applying)reload();
    else if(workers.controller)workers.getRegistration().then(reg=>reg?.active?.postMessage({type:'VERSION'}));
  });
  workers.addEventListener('message',e=>{
    if(e.data?.version && e.data.version!==version){
      banner.hidden=false;button.onclick=()=>reload();
    }
  });
  return workers.register('./sw.js',{type:'module',updateViaCache:'none'}).then(reg=>{
    function offer(){
      if(!reg.waiting || !workers.controller)return;
      banner.hidden=false;
      button.onclick=()=>{applying=true;reg.waiting?reg.waiting.postMessage({type:'APPLY_UPDATE'}):reload();};
    }
    function track(){const worker=reg.installing;if(worker)worker.addEventListener('statechange',offer);offer();}
    reg.addEventListener('updatefound',track);track();
    const check=()=>reg.update().catch(()=>{});
    page.addEventListener('visibilitychange',()=>{if(!page.hidden)check();});check();
  }).catch(unavailable);
}
