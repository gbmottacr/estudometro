import {annualHeatmap} from './stats.js';
const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'full'});
const month=new Intl.DateTimeFormat('pt-BR',{month:'short'});
export function renderHeatmap(host,source,subject,firstDay,now){
  const cells=annualHeatmap(source,now,subject,firstDay);
  const grid=host.querySelector('.heatGrid'),tip=host.querySelector('output');
  const items=document.createDocumentFragment();
  for(let i=0;i<cells.length;i++){
    const c=cells[i];
    if(i%7===0){
      const label=document.createElement('small');
      const start=cells.slice(i,i+7).find(v=>v.visible && new Date(v.day).getDate()===1);
      label.textContent=start?month.format(start.day):'';
      items.append(label);
    }
    const el=document.createElement(c.visible?'button':'span');
    if(c.visible){
      const sec=Math.floor(c.value/1000);
      const text=date.format(c.day)+' · '+Math.floor(sec/3600)+' h '+Math.floor(sec/60)%60+' min '+sec%60+' s';
      el.setAttribute('aria-label',text);el.title=text;el.tabIndex=i===cells.length-1?0:-1;
      el.dataset.level=c.level;
    }
    items.append(el);
  }
  grid.replaceChildren(items);tip.textContent='Toque em um dia para consultar.';
  const buttons=[...grid.querySelectorAll('button')];
  function show(el){
    if(!el.matches('button'))return;
    grid.querySelector('[tabindex="0"]').tabIndex=-1;el.tabIndex=0;
    tip.textContent=el.title;
  }
  grid.onclick=e=>show(e.target);grid.onfocusin=e=>show(e.target);
  grid.onpointerover=e=>{if(e.pointerType==='mouse')show(e.target)};
  grid.onkeydown=e=>{
    const step={ArrowLeft:-7,ArrowRight:7,ArrowDown:1,ArrowUp:-1}[e.key];
    if(step){e.preventDefault();buttons[Math.max(0,Math.min(buttons.length-1,buttons.indexOf(e.target)+step))].focus();}
  };
}