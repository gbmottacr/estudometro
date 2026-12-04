import {shiftDay, variation} from './stats.js';
import {startOfDay,startOfWeek} from './dates.js';

export const subjectKey = row => row.subject_id || 'name:'+row.subject_name;
export const accuracy = (correct,total) => total ? 100*correct/total : null;
export const mastery = rate => rate >= 80 ? 'alto' : rate >= 60 ? 'médio' : 'baixo';
const counts = () => ({total:0,correct:0});
function add(target,row){
  target.total+=row.total_questions;
  target.correct+=row.correct_answers;
}
function windowFor(period,now,rows){
  const date=new Date(now), year=date.getFullYear(), month=date.getMonth(), day=date.getDate();
  const midnight=(y,m,d)=>new Date(y,m,d).getTime();
  const end=shiftDay(now,1);
  if(period==='all')return {start:rows.reduce((a,r)=>Math.min(a,startOfDay(r.logged_at)),startOfDay(now)),end};
  if(period==='month'){
    const start=midnight(year,month,1);
    return {start,end,prior:midnight(year,month-1,1),priorEnd:Math.min(start,midnight(year,month-1,day+1))};
  }
  if(period==='year'){
    const lastDay=new Date(year-1,month+1,0).getDate();
    return {start:midnight(year,0,1),end,prior:midnight(year-1,0,1),priorEnd:midnight(year-1,month,Math.min(lastDay,day)+1)};
  }
  const start=shiftDay(now,1-Number(period));
  return {start,end,prior:shiftDay(start,-Number(period)),priorEnd:start};
}
export function analyzeQuestions(logs,{period='30',subject='',now,firstDay=1}){
  const selected=logs.filter(q=>!subject||subjectKey(q)===subject);
  const {start,end,prior,priorEnd}=windowFor(period,now,selected);
  const total=counts(),subjects=new Map(),timeline=new Map(),rows=[];
  const activeDays=new Set();
  let previous=0;
  const weekly=end>shiftDay(start,31);
  for(const q of selected){
    const stamp=Date.parse(q.logged_at);
    if(stamp>=prior&&stamp<priorEnd)previous+=q.total_questions;
    if(!(stamp>=start&&stamp<end))continue;
    activeDays.add(startOfDay(stamp));
    rows.push(q);add(total,q);
    const key=subjectKey(q);
    if(!subjects.has(key))subjects.set(key,{...counts(),name:q.subject_name,topics:new Map()});
    const group=subjects.get(key);add(group,q);
    if(!group.topics.has(q.topic))group.topics.set(q.topic,counts());
    add(group.topics.get(q.topic),q);
    const date=weekly?startOfWeek(stamp,firstDay):startOfDay(stamp);
    if(!timeline.has(date))timeline.set(date,counts());
    add(timeline.get(date),q);
  }
  const series=[];
  if(rows.length)for(let d=weekly?startOfWeek(start,firstDay):start;d<end;d=shiftDay(d,weekly?7:1))series.push({date:d,...(timeline.get(d)||counts())});
  return {...total,rate:accuracy(total.correct,total.total),previous:prior==null?null:previous,change:prior==null?null:variation(total.total,previous),
    errors:total.total-total.correct,batteries:rows.length,averagePerActiveDay:activeDays.size?total.total/activeDays.size:0,
    ranking:[...subjects].sort(([,a],[,b])=>b.total-a.total||a.name.localeCompare(b.name,'pt-BR')),
    subjects,series,weekly,rows:rows.sort((a,b)=>Date.parse(b.logged_at)-Date.parse(a.logged_at))};
}
