export const mascots={
  frog:{name:'Sapo',files:['frog-0-base.svg','frog-1-focused.svg','frog-2-legend.svg','frog-3-legend-blue.svg']},
  gon:{name:'Gon',files:['gon-1.png','gon-2.png','gon-3.png','gon-4.png']},
  senku:{name:'Senku',files:['senku-1.png','senku-2.png','senku-3.png','senku-4.png']}
};
export function resolveMascot(profile,choice){
  if(!Object.hasOwn(mascots,choice)||choice==='frog')return 'frog';
  const unlocked=profile?.unlocked_avatars;
  if(Array.isArray(unlocked)&&unlocked.includes(choice))return choice;
  return choice==='gon'&&(profile===true||profile?.can_use_gon===true)?'gon':'frog';
}
export function mascotImage(id,stage=0){
  const art=Object.hasOwn(mascots,id)?mascots[id]:mascots.frog;
  return './assets/avatar/'+(art.files[Number.isInteger(stage)?stage:0]||art.files[0]);
}
export function mascotSelector(change,anchor,onChoice){
  let panel,notice,owner,profile,selected;
  const key=()=> 'estudometro_mascot:'+owner;
  function apply(choice){
    selected=resolveMascot(profile,choice);
    change(selected);
    for(const input of panel?.querySelectorAll('input')||[])input.checked=input.value===selected;
  }
  function choose(value){
    if(resolveMascot(profile,value)!==value){notice.textContent='Mascote bloqueado para esta conta';apply(selected);return}
    if(owner)localStorage.setItem(key(),value);
    apply(value);
    if(owner)window.dispatchEvent(new Event('mascot-choice'));
    if(owner)Promise.resolve(onChoice?.(owner,value)).catch(()=>{notice.textContent='Escolha local salva. Sincronização pendente.'});
  }
  return {
    fallback:()=>choose('frog'),
    profile(id,row){
      owner=id;profile=id&&row?.id===id?row:null;
      if(!panel){
        panel=document.createElement('fieldset');panel.className='themeChoices mascotChoices';
        const legend=document.createElement('legend');legend.textContent='Mascote da sessão';panel.append(legend);
        for(const [value,art] of Object.entries(mascots)){
          const label=document.createElement('label'),input=document.createElement('input'),image=document.createElement('img'),name=document.createElement('span');
          label.className='themeOption';input.type='radio';input.className='sr';input.name='sessionMascot';input.value=value;
          image.alt='';image.width=image.height=52;image.style.objectFit='contain';image.src=mascotImage(value);
          input.onchange=()=>choose(value);name.textContent=art.name;label.append(input,image,name);panel.append(label);
        }
        notice=document.createElement('small');notice.setAttribute('role','status');panel.append(notice);
        (anchor||document.querySelector('.themeChoices')).after(panel);
      }
      notice.textContent='';
      for(const [value,art] of Object.entries(mascots)){
        const input=panel.querySelector('input[value="'+value+'"]'),card=input.closest('label');
        const locked=resolveMascot(profile,value)!==value;
        input.setAttribute('aria-disabled',String(locked));card.classList.toggle('mascotLocked',locked);
        card.querySelector('span').textContent=art.name+(locked?' · 🔒 Bloqueado':'');
        card.onclick=e=>{if(locked){e.preventDefault();notice.textContent='Mascote bloqueado para esta conta'}};
      }
      apply(owner?localStorage.getItem(key()):'frog');
    }
  };
}
