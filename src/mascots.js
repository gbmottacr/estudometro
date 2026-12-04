export const mascots={
  frog:{name:'Sapinho',files:['frog-0-base.svg','frog-1-focused.svg','frog-2-legend.svg','frog-3-legend-blue.svg']},
  gon:{name:'Gon',files:['gon-1.png','gon-2.png','gon-3.png','gon-4.png']}
};
export function resolveMascot(allowed,choice){
  return allowed===true && choice==='gon'?'gon':'frog';
}
export function mascotSelector(change){
  let panel,notice,owner,allowed=false;
  const key=()=> 'estudometro_mascot:'+owner;
  function apply(choice){
    const selected=resolveMascot(allowed,choice);
    change(selected);
    for(const input of panel?.querySelectorAll('input')||[])input.checked=input.value===selected;
  }
  function choose(value){
    if(value==="gon"&&!allowed){notice.textContent="Mascote bloqueado para esta conta";apply("frog");return}
    if(allowed)localStorage.setItem(key(),value);
    apply(value);
  }
  return {
    fallback:()=>choose('frog'),
    profile(id,row){
      owner=id;allowed=!!id && row?.id===id && row.can_use_gon===true;

      if(!panel){
        panel=document.createElement('fieldset');panel.className='themeChoices mascotChoices';
        const legend=document.createElement('legend');legend.textContent='Mascote da sessão';panel.append(legend);
        for(const [value,art] of Object.entries(mascots)){
          const label=document.createElement('label'),input=document.createElement('input'),image=document.createElement('img'),name=document.createElement('span');
          label.className='themeOption';input.type='radio';input.className='sr';input.name='sessionMascot';input.value=value;
          image.alt='';image.width=image.height=52;image.style.objectFit='contain';image.src='./assets/avatar/'+art.files[0];
          input.onchange=()=>choose(value);name.textContent=art.name;label.append(input,image,name);panel.append(label);
        }
        notice=document.createElement('small');notice.setAttribute('role','status');panel.append(notice);
        document.querySelector('.themeChoices').after(panel);
      }
      const input=panel.querySelector('input[value="gon"]'),card=input.closest('label');
      input.setAttribute('aria-disabled',String(!allowed));
      card.classList.toggle('mascotLocked',!allowed);
      card.querySelector('span').textContent=allowed?'Gon':'Gon · 🔒 Bloqueado';
      card.onclick=e=>{if(!allowed){e.preventDefault();notice.textContent='Mascote bloqueado para esta conta'}};
      apply(localStorage.getItem(key()));
    }
  };
}
