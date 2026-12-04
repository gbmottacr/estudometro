import {analyzeQuestions,accuracy,mastery,subjectKey} from './question-stats.js';

const $=id=>document.getElementById(id);
const number=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:1});
const pct=n=>n==null?'—':number(n)+'%';
const date=t=>new Date(t).toLocaleDateString('pt-BR');
function node(tag,text){
  const item=document.createElement(tag);
  if(text!=null)item.textContent=text;
  return item;
}
function chart(data){
  const card=node('article');
  card.append(node('h3','Evolução'),node('small',(data.weekly?'Por semana':'Por dia')+' · Barras: questões feitas · Pontos: acerto (0–100%)'));
  if(!data.series.length){card.append(node('p','Nenhuma bateria neste período.'));return card}
  const graph=node('div'),detail=node('output');
  graph.className='qChart';
  const max=data.series.reduce((v,p)=>Math.max(v,p.total),1);
  for(const bucket of data.series){
    const col=node('button'),plot=node('span'),bar=node('span');
    const rate=accuracy(bucket.correct,bucket.total);
    const info=(data.weekly?'Semana de ':'')+date(bucket.date)+' · '+bucket.total+' feitas · '+pct(rate)+' de acerto';
    col.type='button';col.title=info;col.setAttribute('aria-label',info);
    col.onfocus=col.onclick=col.onpointerenter=()=>{detail.textContent=info};
    plot.className='qPlot';bar.className='qBar';bar.style.height=(100*bucket.total/max)+'%';if(bucket.total)plot.append(bar);
    if(rate!=null){const dot=node('span');dot.className='qDot';dot.style.bottom=rate+'%';plot.append(dot)}
    col.append(plot,node('small',date(bucket.date).slice(0,5)));graph.append(col);
  }
  detail.textContent='Selecione uma coluna para consultar os valores.';
  card.append(graph,detail);return card;
}
export function showLatestQuestionDays(){
  requestAnimationFrame(()=>{
    const graph=document.querySelector('#questions:not([hidden]) .qChart');
    if(graph)graph.scrollLeft=graph.scrollWidth;
  });
}
function performanceCharts(data,names){
  const grid=node('div'),balance=node('article'),volume=node('article');
  grid.className='qAnalytics';
  balance.append(node('h3','Balanço de acertos e erros'),node('p',number(data.correct)+' acertos · '+number(data.errors)+' erros'));
  const track=node('div'),correct=node('span');
  track.className='qBalance';track.setAttribute('aria-hidden','true');
  if(data.total){
    track.classList.add('hasData');
    correct.style.width=data.rate+'%';track.append(correct);
  }
  balance.append(track,node('p',number(data.averagePerActiveDay)+' questões por dia ativo'),node('small',number(data.batteries)+(data.batteries===1?' bateria realizada':' baterias realizadas')));
  volume.append(node('h3','Precisão e volume por matéria'));
  if(!data.total)volume.append(node('p','Nenhuma bateria neste período.'));
  for(const [key,subject] of data.ranking){
    const rate=accuracy(subject.correct,subject.total),row=node('div'),badge=node('span',pct(rate)),bar=node('progress');
    row.className='qVolume';badge.dataset.mastery=mastery(rate);
    const title=names.get(key)||subject.name;
    bar.max=data.ranking[0][1].total;bar.value=subject.total;bar.setAttribute('aria-label','Volume de '+title);
    row.append(node('span',title+' · '+number(subject.total)+' feitas'),badge,bar);volume.append(row);
  }
  grid.append(balance,volume);return grid;
}
function hero(label,value,note){
  const card=node('article');card.append(node('h3',label),node('strong',value),node('small',note));return card;
}
export function questionDashboard(edit,remove){
  const filter=$('qSubject'),period=$('qPeriod'),host=$('questionRows');
  let logs=[],names=new Map(),firstDay=1,history=false;
  function render(){
    const data=analyzeQuestions(logs,{subject:filter.value,period:period.value,now:Date.now(),firstDay});
    host.replaceChildren();
    $('qOverview').setAttribute('aria-pressed',String(!history));$('qHistory').setAttribute('aria-pressed',String(history));
    if(history){
      if(!data.rows.length)host.append(node('p','Nenhuma bateria para estes filtros.'));
      for(const row of data.rows){
        const card=node('article'),actions=node('div');
        card.append(node('small',date(row.logged_at)),node('h3',row.subject_name+' · '+row.topic),
          node('p',row.correct_answers+'/'+row.total_questions+' · '+pct(accuracy(row.correct_answers,row.total_questions))));
        if(row.session_id)card.append(node('small','Vinculada a uma sessão'));
        for(const [label,action] of [['Editar',edit],['Excluir',remove]]){
          const btn=node('button',label);btn.onclick=()=>action(row);actions.append(btn);
        }
        actions.className='qActions';card.append(actions);host.append(card);
      }
      return;
    }
    const heroes=node('div');heroes.className='qHeroes';
    const comparison=data.previous===null?'Histórico completo':('Anterior: '+number(data.previous)+' questões · '+
      (data.change===null?'Sem base percentual':(data.change>0?'+':'')+pct(data.change)));
    heroes.append(hero('Questões feitas',number(data.total),comparison),hero('Taxa de acerto',pct(data.rate),data.correct+' acertos · '+(data.total-data.correct)+' erros'));
    host.append(heroes,chart(data),performanceCharts(data,names));
    showLatestQuestionDays();
    const groups=node('article');groups.append(node('h3','Raio-X por matéria e assunto'));
    if(!data.total)groups.append(node('p','As matérias aparecem aqui após o registro de questões.'));
    for(const [key,g] of data.ranking){
      const box=node('details');
      box.append(node('summary',(names.get(key)||g.name)+' · '+g.total+' feitas · '+pct(accuracy(g.correct,g.total))));
      for(const [topic,t] of g.topics){
        const rate=accuracy(t.correct,t.total),label=node('label',topic+' · '+t.correct+'/'+t.total+' · '+pct(rate));
        const bar=node('progress');bar.max=100;bar.value=rate;bar.dataset.mastery=mastery(rate);label.append(bar);box.append(label);
      }
      groups.append(box);
    }
    host.append(groups);
  }
  $('qOverview').onclick=()=>{history=false;render()};$('qHistory').onclick=()=>{history=true;render()};
  filter.onchange=period.onchange=render;
  return (rows,subjects,weekStart)=>{
    logs=rows;firstDay=Number(weekStart);const previous=filter.value;
    names=new Map(rows.map(r=>[subjectKey(r),r.subject_name]));
    for(const s of subjects)names.set(s.id,s.name);
    filter.replaceChildren(new Option('Todas',''));
    for(const [id,name] of [...names].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')))filter.add(new Option(name,id));
    filter.value=names.has(previous)?previous:'';render();
  };
}
