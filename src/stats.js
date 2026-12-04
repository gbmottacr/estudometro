import {activeIntervals, startOfDay, endOfDay, startOfWeek} from './dates.js';

export const HOUR = 3600000;
const add = (map, key, time) => map.set(key, (map.get(key) ?? 0) + time);
export function shiftDay(time, offset) {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()+offset).getTime();
}
function monthStart(time, offset=0) {
  const d = new Date(time);
  return new Date(d.getFullYear(),d.getMonth()+offset,1).getTime();
}
function firstDate(period, now, sessions) {
  if (period === 'all') return sessions.reduce((min,s)=>Math.min(min,startOfDay(s.start)),startOfDay(now));
  if (period === 'year') return new Date(new Date(now).getFullYear(),0,1).getTime();
  if (period === 'month') return monthStart(now);
  return shiftDay(now,1-Number(period));
}
export function variation(current, previous) {
  return previous ? 100*(current-previous)/previous : current ? null : 0;
}
// Os timestamps e a duração do modelo local são expressos em milissegundos.
export function hourlyDistribution(sessions, from=-Infinity, until=Infinity) {
  const buckets=Array(24).fill(0);
  function timestamp(value) {
    return typeof value==='string'?Date.parse(value):value;
  }
  for(const session of sessions){
    let start=timestamp(session.start ?? session.started_at);
    let end=timestamp(session.end ?? session.completed_at);
    if(!Number.isFinite(start))start=end-session.duration;
    if(!Number.isFinite(end))end=start+session.duration;
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end<=from||start>=until)continue;
    for(const [a,b] of activeIntervals({...session,start,end,pauses:session.pauses??[]})){
      let t=Math.max(a,from);
      const stop=Math.min(b,until);
      while(t<stop){
        const local=new Date(t);
        const offset=(local.getMinutes()*60+local.getSeconds())*1000+local.getMilliseconds();
        const next=Math.min(stop,t+HOUR-offset);
        buckets[local.getHours()]+=next-t;
        t=next;
      }
    }
  }
  const max=Math.max(...buckets);
  return {minutes:buckets.map(ms=>ms/60000),peak:max?buckets.indexOf(max):null};
}
export function statistics(sessions,{now,period='30',subjectId='',firstDay=1}) {
  const selected=sessions.filter(s=>!subjectId || s.subjectId===subjectId);
  const today=startOfDay(now), from=firstDate(period,now,selected);
  const week=startOfWeek(now,firstDay), month=monthStart(now);
  const historyFrom=Math.min(shiftDay(from,-6),shiftDay(week,-7),monthStart(now,-1));
  const days=new Map(), allDays=new Map(), subjects=new Map();
  let total=0, count=0, longest=0;
  for (const session of selected) {
    if (session.end<historyFrom || session.start>now) continue;
    let duration=0;
    for (const [a,b] of activeIntervals(session)) {
      let cursor=Math.max(a,historyFrom);
      const end=Math.min(b,now);
      while(cursor<end) {
        const d=new Date(cursor), day=startOfDay(cursor);
        const withinHour=((d.getMinutes()*60+d.getSeconds())*1000+d.getMilliseconds());
        const limit=Math.min(end,endOfDay(cursor),cursor+HOUR-withinHour);
        const delta=limit-cursor;
        add(allDays,day,delta);
        if(cursor>=from) {
          if(!days.has(day)) days.set(day,new Map());
          add(days.get(day),session.subjectId,delta);
          add(subjects,session.subjectId,delta);
          duration+=delta;
        }
        cursor=limit;
      }
    }
    if(duration || (!session.duration && session.start>=from)) count++;
    total+=duration;
    longest=Math.max(longest,duration);
  }
  let best=null, record=0, streak=0, last=null, run=0;
  const series=[];
  for(let day=from;day<=today;day=shiftDay(day,1)) {
    const value=allDays.get(day) ?? 0;
    if(value) {
      run=last===shiftDay(day,-1)?run+1:1;
      record=Math.max(record,run); last=day;
      if(!best || value>best.value) best={day,value};
    }
    let rolling=0;
    for(let i=0;i<7;i++) rolling+=allDays.get(shiftDay(day,-i)) ?? 0;
    series.push({day,total:value,subjects:days.get(day) ?? new Map(),rolling:rolling/7});
  }
  if(last===today || last===shiftDay(today,-1)) streak=run;
  function compare(start, previousStart) {
    const lower=Math.max(start,from);
    let current=0,previous=0;
    // Compara datas equivalentes; dias inexistentes no mês anterior valem zero.
    for(let day=lower;day<=today;day=shiftDay(day,1)) {
      current+=allDays.get(day) ?? 0;
      const offset=start===month && previousStart===monthStart(now,-1)
        ? new Date(day).getDate()-1
        : Math.round((day-start)/86400000);
      const previousDay=shiftDay(previousStart,offset);
      if(previousDay<start) previous+=allDays.get(previousDay) ?? 0;
    }
    return {current,previous,change:variation(current,previous)};
  }
  const monthly=compare(month,monthStart(now,-1));
  const elapsed=new Date(now).getDate()-new Date(Math.max(month,from)).getDate()+1;
  const left=new Date(shiftDay(monthStart(now,1),-1)).getDate()-new Date(now).getDate();
  const monthToDate=[...allDays].reduce((sum,[day,value])=>sum+(day>=month?value:0),0);
  const circadian=hourlyDistribution(selected,from,now);
  return {total,count,longest,average:count?total/count:0,dailyAverage:days.size?total/days.size:0,
    best,streak,record,weekly:compare(week,shiftDay(week,-7)),monthly,
    forecast:monthToDate+monthly.current/elapsed*left,subjects,circadian,hourly:circadian.minutes.map(value=>value*60000),series};
}
export function distribution(values,threshold) {
  const entries=[];let others=0;
  const total=[...values.values()].reduce((a,b)=>a+b,0);
  for(const [id,value] of values) {
    if(value*100<total*threshold) others+=value;
    else entries.push({id,value});
  }
  if(others) entries.push({id:null,value:others});
  return entries.sort((a,b)=>b.value-a.value);
}
export function evolution(series,unit,firstDay,dailyMinutes) {
  const groups=new Map();
  for(const row of series) {
    const key=unit==='week'?startOfWeek(row.day,firstDay):unit==='month'?monthStart(row.day):row.day;
    if(!groups.has(key)) groups.set(key,{day:key,subjects:new Map(),goal:0,total:0});
    const group=groups.get(key);
    group.goal+=dailyMinutes*60000; group.total+=row.total;
    for(const [id,value] of row.subjects) add(group.subjects,id,value);
  }
  return [...groups.values()];
}
export function cumulative(groups) {
  const totals=new Map();
  let goal=0,total=0;
  return groups.map(group=>{
    for(const [id,value] of group.subjects) add(totals,id,value);
    goal+=group.goal;total+=group.total;
    return {day:group.day,subjects:new Map(totals),goal,total};
  });
}


// Janela móvel de 12 meses até hoje, inclusive.
export function annualHeatmap(sessions, now, subjectId='', firstDay=1) {
  const tomorrow=new Date(shiftDay(now,1));
  const year=tomorrow.getFullYear()-1, month=tomorrow.getMonth();
  const first=new Date(year,month,Math.min(tomorrow.getDate(),new Date(year,month+1,0).getDate())).getTime();
  const totals=new Map();
  for(const session of sessions){
    if((subjectId && session.subjectId!==subjectId) || session.end<=first || session.start>=now)continue;
    for(const [a,b] of activeIntervals(session)){
      let cursor=Math.max(a,first);
      while(cursor<Math.min(b,now)){
        const limit=Math.min(b,now,endOfDay(cursor));
        add(totals,startOfDay(cursor),limit-cursor);
        cursor=limit;
      }
    }
  }
  const max=Math.max(1,...totals.values()), cells=[];
  for(let day=startOfWeek(first,firstDay);day<+tomorrow;day=shiftDay(day,1)){
    const value=totals.get(day) ?? 0;
    cells.push({day,value,visible:day>=first,level:Math.ceil(4*value/max)});
  }
  return cells;
}


// A faixa final cresce durante um intervalo igual ao da faixa anterior.
export const avatarDefaults=Object.freeze([30,120,240]);
export function validAvatarLimits(limits){
  return Array.isArray(limits) && limits.length===3 &&
    limits.every((v,i)=>Number.isFinite(v) && v>0 && (i===0 || v>limits[i-1]));
}
export function avatarProgress(activeMinutes,limits=avatarDefaults){
  const bounds=validAvatarLimits(limits)?limits:avatarDefaults;
  const minutes=Number.isFinite(activeMinutes)?Math.max(0,activeMinutes):0;
  let stage=0;
  while(stage<3 && minutes>=bounds[stage])stage++;
  const start=stage?bounds[stage-1]:0;
  const end=stage<3?bounds[stage]:start+bounds[2]-bounds[1];
  return {stage,intensity:Math.min(1,(minutes-start)/(end-start))};
}
