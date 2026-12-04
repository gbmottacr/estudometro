import test from 'node:test';
import assert from 'node:assert/strict';
import {questionRecord} from '../src/question-model.js';
import {backupDocument,validateBackup,mergeData} from '../src/backup.js';

const fields={subject_name:'Biologia',logged_at:'2026-12-02T12:00:00Z',total_questions:4,correct_answers:0};
test('Questões exigem contagens inteiras e aceitam zero acertos',()=>{
  for(const [total_questions,correct_answers] of [[0,0],[2,3],[2,-1],[2,1.5]])
    assert.throws(()=>questionRecord({...fields,total_questions,correct_answers},null));
  assert.equal(questionRecord(fields,null).correct_answers,0);
});
test('Backup preserva questões, aceita arquivos antigos e filtra exemplos',()=>{
  const base={subjects:[],sessions:[],exams:[],active:null,settings:[]};
  const question=questionRecord(fields,null);
  const data={...base,question_logs:[question]};
  const restored=validateBackup(JSON.parse(JSON.stringify(backupDocument(data,100))));
  assert.deepEqual(mergeData(data,restored),data);
  assert.deepEqual(mergeData(data,validateBackup(backupDocument(base,100))),data);
  assert.deepEqual(backupDocument({...base,question_logs:[question,{...question,id:crypto.randomUUID(),is_sample:true}]},100,false).question_logs,[question]);
});
