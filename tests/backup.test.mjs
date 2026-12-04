import test from 'node:test';
import assert from 'node:assert/strict';
import {backupDocument,validateBackup,mergeData} from '../src/backup.js';
test('Backup JSON preserva provas, sessões e ajustes sem duplicar IDs',()=>{
 const data={subjects:[],settings:[['firstDay',0]],active:null,sessions:[{id:'s',subjectId:'m',start:0,end:10,duration:10,pauses:[],note:'',focus:null,createdAt:0,updatedAt:10}],exams:[{id:'e',name:'Cálculo',date:'2026-01-01',time:'',color:'#abcdef',icon:'📚',createdAt:1,updatedAt:1}]};
 const file=backupDocument(data,200), restored=validateBackup(JSON.parse(JSON.stringify(file)));
 assert.deepEqual(mergeData(data,restored),data);
 assert.deepEqual(mergeData({...data,exams:[],sessions:[]},restored),data);
 assert.throws(()=>validateBackup({...file,exams:[{...data.exams[0],date:'2026-02-31'}]}));
});

test('Ida e volta de coleções, metas, sessão ativa e mesclagem por updatedAt',()=>{
 const subject={id:'m',name:'Álgebra',color:'#aabbcc',icon:'📘',createdAt:1,updatedAt:2};
 const session={id:'a',subjectId:'m',start:1,end:10,duration:8,pauses:[{start:2,end:3}],focus:4,note:'Olá',createdAt:1,updatedAt:12,isExample:false};
 const data={sessions:[session,{...session,id:'x',isExample:true}],subjects:[subject],exams:[{id:'e',name:'Prova',date:'2026-12-12',time:'09:00',icon:'📆',color:'#aabbcc',createdAt:1,updatedAt:2}],
 active:{...session,id:'live',end:null,duration:null,pauses:[{start:5,end:null}]},settings:[['dailyMinutes',90],['weeklyMinutes',700]]};
 const parsed=validateBackup(JSON.parse(JSON.stringify(backupDocument(data,200))));
 assert.deepEqual(mergeData({sessions:[],subjects:[],exams:[],active:null,settings:[]},parsed),data);
 const newer={...data,sessions:[{...session,note:'Nova',updatedAt:13}],subjects:[{...subject,name:'Novo',updatedAt:3}],exams:[{...data.exams[0],name:'Outra',updatedAt:3}]};
 const merged=mergeData(data,newer);
 assert.equal(merged.sessions.length,2);assert.equal(merged.sessions[0].note,'Nova');assert.equal(merged.exams[0].name,'Outra');assert.equal(merged.subjects[0].name,'Novo');
 assert.deepEqual(mergeData(merged,data),merged);
 assert.deepEqual(backupDocument(data,200,false).sessions,[session]);
});
