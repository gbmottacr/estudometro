import {statistics, distribution, evolution, HOUR, cumulative} from './stats.js';

import {renderHeatmap} from './heatmap.js';
const $=id=>document.getElementById(id);
const number=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const date=day=>new Date(day).toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'2-digit'});
const hours=ms=>ms>0 && ms<0.01*HOUR ? number.format(ms/1000)+' s' : number.format(ms/HOUR)+' h';
const themeColor=token=>window.studyTheme.color(token);
const cards=[
  ['dist','Distribuição por matéria'],['trend','Evolução do tempo'],
  ['rolling','Média móvel de 7 dias']
];
function select(label,id,options) {
  const field=document.createElement('label');field.append(label);
  const input=document.createElement('select');input.id=id;
  for(const [value,text] of options)input.add(new Option(text,value));
  field.append(input);return field;
}
export async function statsDashboard(db,onError) {
  const filters=$('statsFilters'),grid=$('statsGrid');
  filters.append(select('Período','statsPeriod',[['1','Hoje'],['7','7 dias'],['30','30 dias'],['month','Mês atual'],['year','Ano atual'],['all','Tudo']]),select('Matéria','statsSubject',[]));
  $('statsPeriod').value='30';
  for(const [id,title] of cards){
    const card=document.createElement('article');
    if(id==='trend') card.className='trendCard';
    card.innerHTML='<h2></h2><div class="chartControls"></div><div class="plot"><canvas role="img"></canvas></div>';
    card.querySelector('h2').textContent=title;
    const canvas=card.querySelector('canvas');canvas.id=id;canvas.setAttribute('aria-label',title);
    grid.append(card);
  }
  function controls(id,...fields){$(id).closest('article').querySelector('.chartControls').append(...fields);}
  controls('dist',select('Visualização','distType',[['doughnut','Rosca'],['pie','Pizza'],['polarArea','Área polar'],['bar','Barras horizontais']]));
  const threshold=document.createElement('label');threshold.innerHTML='Outras abaixo de (%)<input type="number" min="0" max="100" step="any" id="threshold">';
  controls('dist',threshold);
  controls('trend',select('Visualização','trendType',[['bar','Barras empilhadas'],['line','Linhas'],['area','Área acumulada']]),select('Agrupar por','unit',[['day','Dia'],['week','Semana'],['month','Mês']]));
  const prefs={distType:'doughnut',trendType:'bar',unit:'day',threshold:3};
  for(const id of Object.keys(prefs)) $(id).value=await db.getSetting('stats.'+id) ?? prefs[id];
  let source=[],courses=[],names=new Map(),goal=120,firstDay=1,data,shown=false,generation=0;
  const charts=new Map();
  const observer=new IntersectionObserver(entries=>{
    for(const e of entries) if(e.isIntersecting && shown && data?.total) draw(e.target,generation).catch(onError);
  });
  const motion=new MutationObserver(()=>{if(shown){try{refresh();}catch(error){onError(error);}}});
  motion.observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});
  function stop(){generation++;observer.disconnect();for(const c of charts.values()){try{if(c.canvas)c.destroy();}catch(error){onError(error);}}charts.clear();}
  function subjectName(id){return id===null?'Outras':names.get(id)?.name ?? 'Matéria excluída';}
  function color(id){return names.get(id)?.color ?? (id===null?themeColor('text-muted'):themeColor('chart-alt'));}
  function metric(label,value,detail=''){
    const item=document.createElement('div');item.className='statMetric';
    for(const [tag,text] of [['small',label],['strong',value],['span',detail]])if(text){
      const node=document.createElement(tag);node.textContent=text;item.append(node);
    }
    $('statsMetrics').append(item);
  }
  function comparison(label,c){
    const delta=c.change===null?'Sem base anterior':(c.change>0?'+':'')+number.format(c.change)+'%';
    metric(label,delta,hours(c.current)+' agora · '+hours(c.previous)+' antes');
  }
  function renderHours({minutes,peak}){
    const label=h=>String(h%24).padStart(2,'0')+'h';
    $('hourPeak').textContent='Pico de foco: '+(peak===null?'—':label(peak)+'–'+label(peak+1));
    $('hourDetail').textContent=peak===null?'Nenhum estudo neste período.':'Selecione uma hora para ver os minutos.';
    const max=Math.max(...minutes);
    $('hourBars').replaceChildren(...minutes.map((value,h)=>{
      const button=document.createElement('button'),fill=document.createElement('span');
      button.type='button';button.title=label(h)+' · '+number.format(value)+' min';
      button.setAttribute('aria-label',button.title);
      button.onclick=button.onfocus=button.onmouseenter=()=>{$('hourDetail').textContent=button.title};
      fill.style.height=(max?100*value/max:0)+'%';button.append(fill);return button;
    }));
  }
  function refresh(){
    stop();if(!shown)return;
    data=statistics(source,{now:Date.now(),period:$('statsPeriod').value,subjectId:$('statsSubject').value,firstDay});
    renderHours(data.circadian);
    renderHeatmap($('annualActivity'),source,$('statsSubject').value,firstDay,Date.now());
    $('statsMetrics').replaceChildren();
    metric('Total de estudo',hours(data.total));metric('Média por dia estudado',hours(data.dailyAverage));
    metric('Maior sessão',hours(data.longest));metric('Duração média',hours(data.average));
    metric('Sessões',String(data.count));metric('Melhor dia',data.best?date(data.best.day):'—',data.best?hours(data.best.value):'');
    metric('Sequência atual',data.streak+' dias');metric('Recorde no período',data.record+' dias');
    comparison('Semana × anterior',data.weekly);comparison('Mês × anterior',data.monthly);
    metric('Previsão ao fim do mês',hours(data.forecast),'Total deste mês + ritmo diário do filtro nos dias restantes');
    $('statsEmpty').hidden=!!data.total;grid.hidden=!data.total;
    if(data.total) for(const [id] of cards)observer.observe($(id));
  }
  async function draw(canvas,token){
    await import('../vendor/chart.umd.js');
    if(token!==generation || !shown || charts.has(canvas.id))return;
    const Chart=globalThis.Chart;
    const id=canvas.id;
    let type='bar',labels=[],datasets=[],plugins=[],options={};
    const reduced=document.documentElement.dataset.motion==='reduced';
    const line=(label,values,tint)=>({label,data:values,borderColor:tint,backgroundColor:tint,pointRadius:0,borderWidth:2});
    if(id==='dist'){
      const rows=distribution(data.subjects,Number($('threshold').value));
      type=$('distType').value;labels=rows.map(r=>subjectName(r.id));
      datasets=[{label:'Horas',data:rows.map(r=>r.value/HOUR),backgroundColor:rows.map(r=>color(r.id)),borderWidth:1,borderColor:themeColor('surface')}];
      if(type==='bar')options.indexAxis='y';
      if(type==='doughnut') {
        options.cutout='72%';
        plugins.push({id:'totalLocal',afterDraw(chart){
          const arc=chart.getDatasetMeta(0).data[0];if(!arc)return;
          const ctx=chart.ctx;ctx.save();ctx.fillStyle=themeColor('text');ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.font='600 16px Raleway, sans-serif';ctx.fillText(hours(data.total),arc.x,arc.y,arc.innerRadius*1.75);ctx.restore();
        }});
      }
    }else if(id==='rolling'){
      labels=data.series.map(s=>date(s.day));datasets=[{...line('Média de 7 dias',data.series.map(s=>s.rolling/HOUR),themeColor('accent')),type:'line',order:0},
        {label:'Horas por dia',data:data.series.map(s=>s.total/HOUR),backgroundColor:themeColor('accent'),order:1}];
    }else{
      const kind=$('trendType').value;
      type=kind==='bar'?'bar':'line';
      let rows=evolution(data.series,$('unit').value,firstDay,goal);
      if(kind==='area')rows=cumulative(rows);
      labels=rows.map(s=>date(s.day));
      for(const key of data.subjects.keys())datasets.push({...line(subjectName(key),rows.map(r=>(r.subjects.get(key) ?? 0)/HOUR),color(key)),fill:kind==='area'?'stack':false,stack:'estudo',order:1});
      if(kind==='area')datasets.push({...line('Meta acumulada',rows.map(s=>s.goal/HOUR),themeColor('accent')),borderDash:[4,4],stack:'meta',order:0});
      options.scales={x:{stacked:kind==='bar'},y:{stacked:kind!=='line',beginAtZero:true}};
    }
    Chart.defaults.color=themeColor('text-muted');Chart.defaults.borderColor=themeColor('border');Chart.defaults.font.family='Raleway, sans-serif';
    const legend=(id==='dist' && type!=='bar')||id==='trend'||id==='rolling';
    charts.set(id,new Chart(canvas,{type,data:{labels,datasets},plugins,options:{
      responsive:true,maintainAspectRatio:false,locale:'pt-BR',animation:false,
      plugins:{legend:{display:legend,position:'bottom',labels:{boxWidth:10,font:{size:11}}},tooltip:{callbacks:{label:item=>{
        const value=item.dataset.data[item.dataIndex];
        return (id==='dist'?item.label:item.dataset.label)+': '+number.format(value)+' h';
      }}}},...options
    }}));
    const style=getComputedStyle(canvas);
    canvas.animate([{opacity:.35},{opacity:1}],{
      duration:parseFloat(style.getPropertyValue(reduced?'--motion-reduced':'--motion-enter')),
      easing:style.getPropertyValue('--motion-ease').trim()
    });
  }
  filters.onchange=refresh;
  for(const id of Object.keys(prefs)) $(id).onchange=async()=>{
    if(!$(id).reportValidity() || $(id).value===''){ $(id).value=await db.getSetting('stats.'+id) ?? prefs[id];return;}
    await db.saveSetting('stats.'+id,$(id).value);refresh();
  };
  return {
    show(value){shown=value;refresh();},
    refresh,
    update(records,subjects,dailyGoal,weekStart,settings){
      if(settings)for(const [id,fallback] of Object.entries(prefs))$(id).value=settings.get('stats.'+id) ?? fallback;
      source=records;courses=subjects;goal=dailyGoal;firstDay=weekStart;
      names=new Map(courses.map(s=>[s.id,s]));
      const filter=$('statsSubject'),previous=filter.value;
      filter.replaceChildren(new Option('Todas as matérias',''));
      for(const id of new Set([...names.keys(),...records.map(s=>s.subjectId)]))filter.add(new Option(subjectName(id),id));
      filter.value=[...filter.options].some(o=>o.value===previous)?previous:'';
      if(shown)refresh();
    }
  };
}
