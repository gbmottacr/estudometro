import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeQuestions,mastery} from '../src/question-stats.js';

test('Balanço, ritmo e ranking usam somente as baterias filtradas e contam dias locais distintos',()=>{
  const logs=[row(3,2,10,8),row(3,2,20,6,'Óptica','f'),row(3,3,4,1),row(2,1,90,90)];
  const data=analyzeQuestions(logs,{period:'7',now});
  assert.deepEqual([data.correct,data.errors,data.averagePerActiveDay,data.batteries],[15,19,17,3]);
  assert.deepEqual(data.ranking.map(([id,v])=>[id,v.total]),[['f',20],['m',14]]);
  const filtered=analyzeQuestions(logs,{period:'7',subject:'f',now});
  assert.equal(filtered.averagePerActiveDay,20);
  const empty=analyzeQuestions([],{period:'30',now});
  assert.deepEqual([empty.errors,empty.averagePerActiveDay,empty.batteries,empty.ranking],[0,0,0,[]]);
});
const now=new Date(2026,2,3,17).getTime();
function row(month,day,total,correct,topic='Álgebra',id='m'){
  return {logged_at:new Date(2026,month-1,day,12).toISOString(),topic,subject_id:id,
    subject_name:id==='m'?'Matemática':'Física',total_questions:total,correct_answers:correct};
}
test('Filtros cruzados, taxa ponderada e agrupamento por matéria e assunto',()=>{
  const logs=[row(3,2,10,8),row(3,3,2,1),row(3,2,8,3,'Geometria'),row(3,3,10,0,'Mecânica','f')];
  const data=analyzeQuestions(logs,{subject:'m',period:'7',now});
  assert.equal(data.total,20);assert.equal(data.correct,12);assert.equal(data.rate,60);
  assert.deepEqual(data.subjects.get('m').topics.get('Álgebra'),{total:12,correct:9});
  assert.deepEqual(data.series.map(b=>b.total),[0,0,0,0,0,18,2]);
  assert.deepEqual([59.9,60,79.99,80,100].map(mastery),['baixo','médio','médio','alto','alto']);
});
test('Volume compara datas equivalentes e trata histórico completo, dias vazios e base zero',()=>{
  const logs=[row(2,1,4,2),row(2,3,6,4),row(2,4,40,20),row(3,3,15,10)];
  const month=analyzeQuestions(logs,{period:'month',now});
  assert.equal(month.previous,10);assert.equal(month.change,50);
  assert.equal(analyzeQuestions(logs,{period:'1',now}).change,null);
  assert.equal(analyzeQuestions(logs,{period:'all',now}).previous,null);
  assert.equal(analyzeQuestions([],{period:'7',now}).rate,null);
  const lastWeek=analyzeQuestions([row(2,18,8,4),row(2,24,5,1),row(2,25,10,8)],{period:'7',now});
  assert.equal(lastWeek.previous,13);assert.equal(lastWeek.total,10);
});
