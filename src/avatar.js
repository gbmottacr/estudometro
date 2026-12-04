import {avatarDefaults,avatarProgress,validAvatarLimits} from './stats.js';

import {mascots,mascotSelector,mascotImage} from './mascots.js';
const labels=['Base','Focado','Lendário','Lendário azul'];
export function setupAvatar(db,modal){
  const host=document.getElementById('sessionAvatar');
  let limits=avatarDefaults,stage=-1,intensity='',result=null,timeout;
  let mascot,images=[];
  const selector=mascotSelector(value=>{
    if(value===mascot)return;
    mascot=value;host.dataset.mascot=value;
    host.querySelector('.frogArt').replaceChildren();
    images=mascots[value].files.map((file,i)=>{
    const image=document.createElement('img');
    image.alt='';image.draggable=false;
    const src=mascotImage(value,i);
    // Alguns servidores locais entregam SVG como application/octet-stream.
    image.onerror=async()=>{
      image.onerror=null;
      if(value!=='frog'){if(mascot===value && image.isConnected)selector.fallback();return}
      try{
        const response=await fetch(src);
        if(!response.ok)return;
        const url=URL.createObjectURL(new Blob([await response.arrayBuffer()],{type:'image/svg+xml'}));
        image.onload=()=>URL.revokeObjectURL(url);image.src=url;
      }catch{}
    };
    image.classList.toggle('visible',i===stage);image.src=src;host.querySelector('.frogArt').append(image);return image;
  });
  },null,(_,value)=>db.saveSetting('sessionMascot',value));
  selector.profile(null,null);
  function paint(minutes,still){
    const next=avatarProgress(minutes,limits);
    if(next.stage!==stage){
      if(stage>=0 && next.stage>stage && !still && !document.hidden && document.documentElement.dataset.motion!=='reduced'){
        const flash=host.querySelector('.frogFlash');
        flash.animate([{opacity:0,transform:'scale(.8)'},{opacity:.7,transform:'scale(1.03)',offset:.45},{opacity:0,transform:'scale(1.3)'}],
          {duration:parseFloat(getComputedStyle(host).getPropertyValue('--motion-finish')),easing:'ease-out'});
      }
      stage=next.stage;host.dataset.stage=stage;
      host.setAttribute('aria-label','Avatar de estudo: '+labels[stage]);
      images.forEach((img,i)=>img.classList.toggle('visible',i===stage));
    }
    const value=next.intensity.toFixed(3);
    if(value!==intensity){intensity=value;host.style.setProperty('--power',value);}
    host.classList.toggle('still',still||document.hidden);
  }
  function endResult(){
    result=null;host.classList.remove('achieved');document.getElementById('avatarResult').textContent='';
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)host.classList.add('still');});
  document.getElementById('avatarSetup').onclick=()=>{
    const fields=labels.slice(1).map((name,i)=>'<label>'+name+' a partir de (min)<input name="limit'+i+'" type="number" step="any" required></label>').join('');
    modal('Evolução do avatar',fields,async data=>{
      const values=limits.map((_,i)=>Number(data.get('limit'+i)));
      if(!validAvatarLimits(values))throw Error('Informe três limites positivos em ordem crescente.');
      await db.saveSetting('avatarLimits',values);
    });
    limits.forEach((v,i)=>document.getElementById('form').elements.namedItem('limit'+i).value=v);
  };
  return {
    profile:selector.profile,
    configure(values){limits=validAvatarLimits(values)?values:avatarDefaults;
      document.getElementById('avatarLimitsText').textContent=limits.map((v,i)=>labels[i+1]+' · '+v.toLocaleString('pt-BR')+' min').join('　');},
    update(active,ms,paused){
      if(result && active && active.id!==result.id){clearTimeout(timeout);endResult();}
      if(result){paint(result.duration/60000,true);return result.duration;}
      paint(active?ms/60000:0,!active||paused);return ms;
    },
    completed(session){
      clearTimeout(timeout);result=session;paint(session.duration/60000,true);host.classList.add('achieved');
      document.getElementById('avatarResult').textContent='Sessão concluída · '+labels[stage];
      timeout=setTimeout(()=>{endResult();paint(0,true);},1800);
    }
  };
}