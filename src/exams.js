export function calendarDays(date,now){
  const [year,month,day]=date.split('-').map(Number), local=new Date(now);
  return (Date.UTC(year,month-1,day)-Date.UTC(local.getFullYear(),local.getMonth(),local.getDate()))/86400000;
}
export function examAgenda(events,now){
  const upcoming=[],past=[];
  for(const event of events){
    const days=calendarDays(event.date,now);
    const d=new Date(now), minute=d.getHours()*60+d.getMinutes();
    const [h,m]=(event.time || '23:59').split(':').map(Number);
    const row={...event,days};
    (days<0 || (days===0 && h*60+m<minute)?past:upcoming).push(row);
  }
  const order=(a,b)=>a.date.localeCompare(b.date)||(a.time || '23:59').localeCompare(b.time || '23:59')||a.name.localeCompare(b.name);
  return {upcoming:upcoming.sort(order),past:past.sort((a,b)=>order(b,a))};
}
export function validExam(e){
  if(!e || typeof e.name!=='string'||!e.name.trim()||typeof e.icon!=='string'||!e.icon.trim()||
    !/^#[0-9a-f]{6}$/i.test(e.color)||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||
    !(e.time===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)))return false;
  const parsed=new Date(e.date+'T00:00:00Z');
  return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===e.date;
}
export function examView({db,modal}){
  const $=id=>document.getElementById(id);
  let events=[],lastMinute=null;
  function info(e){return e.icon+' '+e.name+' · '+e.date.split('-').reverse().join('/')+(e.time?' às '+e.time:'');}
  function edit(original){
    modal(original?'Editar prova':'Nova prova ou evento','<label>Nome<input name="name" maxlength="100" required></label><label>Data<input type="date" name="date" required></label><label>Hora opcional<input type="time" name="time"></label><label>Cor<input name="color" type="color"></label><label>Emoji<input name="icon" maxlength="24" required></label>',async data=>{
      const now=Date.now();
      const event={...Object.fromEntries(data),id:original?.id ?? crypto.randomUUID(),createdAt:original?.createdAt ?? now,updatedAt:now};
      event.name=event.name.trim();
      if(!validExam(event))throw Error('Confira os campos da prova.');
      await db.saveExam(event);
    });
    for(const [k,v] of Object.entries(original ?? {color:'#eac89b',icon:'📅'})){
      const input=$('form').elements.namedItem(k);if(input)input.value=v;
    }
  }
  function list(host,rows,editable){
    host.replaceChildren();
    if(!rows.length){host.textContent=host.id==='pastExams'?'Nenhuma prova passada.':'Nenhuma prova agendada.';return;}
    for(const e of rows){
      const row=document.createElement('div');row.className='examRow';row.style.borderColor=e.color;
      const label=document.createElement('span');label.textContent=info(e);row.append(label);
      if(editable){
        const editBtn=document.createElement('button');editBtn.textContent='Editar';editBtn.onclick=()=>edit(e);
        const remove=document.createElement('button');remove.textContent='Excluir';remove.onclick=()=>{
          modal('Excluir prova?','<p id="examDeleteName"></p>',async()=>{await db.deleteExam(e.id);return ()=>row.remove();},'Excluir','Item excluído');
          $('examDeleteName').textContent=info(e);
        };
        row.append(editBtn,remove);
      }
      host.append(row);
    }
  }
  function render(now){
    const minute=Math.floor(now/60000);
    if(minute===lastMinute)return;
    lastMinute=minute;
    const {upcoming,past}=examAgenda(events,now), next=upcoming[0],card=$('nextExam');
    card.textContent=next?next.icon+' '+next.name+' · '+(next.days===0?'É hoje!':next.days===1?'Amanhã!':'Faltam '+next.days+' dias')+' · '+next.date.split('-').reverse().join('/'):'Adicionar uma prova ou evento';
    card.classList.toggle('urgent',Boolean(next && next.days<7));
    card.style.setProperty('--exam-color',next?.color ?? 'var(--line)');
    card.onclick=()=>{
      if(!next){edit();return;}
      modal('Próximas provas','<div id="upcomingDialog"></div>',()=>{},'Fechar');
      list($('upcomingDialog'),upcoming,false);
    };
    list($('upcomingExams'),upcoming,true);list($('pastExams'),past,true);
  }
  $('addExam').onclick=()=>edit();
  return {update(rows){events=rows;lastMinute=null;render(Date.now());},render};
}