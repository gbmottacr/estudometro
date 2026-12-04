import {validateQuestion} from './question-model.js';
import {validAvatarLimits} from './stats.js';
import {validExam} from './exams.js';
const string=v=>typeof v==='string';
const time=v=>Number.isSafeInteger(v)&&Math.abs(v)<=8640000000000000;
function validSession(s,active){
  if(!s.subjectId||!string(s.subjectId)||!time(s.start)||!Array.isArray(s.pauses)||!string(s.note)||
     !(s.focus===null || Number.isInteger(s.focus)&&s.focus>=1&&s.focus<=5))return false;
  if(active?(s.end!==null||s.duration!==null):!time(s.end)||s.end<s.start)return false;
  let cursor=s.start,paused=0;
  for(const [i,p] of s.pauses.entries()){
    if(!p||!time(p.start)||p.start<cursor)return false;
    if(active && p.end===null && i===s.pauses.length-1)return true;
    if(!time(p.end)||p.end<p.start||(!active && p.end>s.end))return false;
    paused+=p.end-p.start;cursor=p.end;
  }
  return active || s.duration===s.end-s.start-paused;
}
function validSetting([key,value]){
  const choices={motionMode:['auto','full','reduced'],'stats.distType':['doughnut','pie','bar','polarArea'],'stats.unit':['day','week','month'],'stats.trendType':['line','area','bar']};
  if(Object.hasOwn(choices,key))return choices[key].includes(value);
  if(['wakeEnabled','notificationControls'].includes(key))return typeof value==='boolean';
  if(key==='longSessionHours')return Number.isFinite(value)&&value>0&&value<=168;
  if(key==='stats.threshold')return value!==''&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=100;
  if(key==='lastBackup')return time(value);
  if(key==='avatarLimits')return validAvatarLimits(value);
  if(key==='firstDay')return Number.isInteger(value)&&value>=0&&value<7;
  if(key==='dailyMinutes'||key==='weeklyMinutes')return Number.isFinite(value)&&value>0&&value<=(key==='dailyMinutes'?1440:10080);
  return true;
}
export function validateBackup(b){
  const fail=()=>{throw Error('Backup inválido ou incompatível. Confira o arquivo selecionado.');};
  if(b?.app!=='Estudômetro'||b.version!==1||!time(b.exportedAt))fail();
  for(const [key,valid] of [['sessions',s=>validSession(s,false)],['subjects',s=>string(s.name)&&string(s.icon)&&/^#[0-9a-f]{6}$/i.test(s.color)],['exams',validExam]]){
    if(!Array.isArray(b[key]))fail();
    const ids=new Set();
    for(const r of b[key]){
      if(!r||!string(r.id)||!r.id||ids.has(r.id)||!time(r.createdAt)||!time(r.updatedAt)||!valid(r))fail();
      ids.add(r.id);
    }
  }
  if(b.active!==null && (!b.active||!string(b.active.id)||!time(b.active.createdAt)||!time(b.active.updatedAt)||!validSession(b.active,true)||b.sessions.some(s=>s.id===b.active.id)))fail();
  if(!Array.isArray(b.settings)||!b.settings.every(s=>Array.isArray(s)&&s.length===2&&string(s[0])&&validSetting(s))||new Set(b.settings.map(s=>s[0])).size!==b.settings.length)fail();
  if(b.question_logs!==undefined){
    if(!Array.isArray(b.question_logs)||new Set(b.question_logs.map(q=>q?.id)).size!==b.question_logs.length)fail();
    b.question_logs.forEach(validateQuestion);
  }
  return b;
}
export function backupDocument(data,now,includeExamples=true){
  if(!includeExamples){
    const sessions=data.sessions.filter(s=>!s.isExample),exams=data.exams.filter(e=>!e.isExample);
    const active=data.active?.isExample?null:data.active;
    const used=new Set([...sessions,...exams,active].filter(Boolean).map(s=>s.subjectId));
    for(const q of data.question_logs??[])if(!q.is_sample)used.add(q.subject_id);
    if(data.question_logs)data={...data,question_logs:data.question_logs.filter(q=>!q.is_sample)};
    data={...data,sessions,exams,active,subjects:data.subjects.filter(s=>!s.isExample||used.has(s.id))};
  }
  return {app:'Estudômetro',version:1,exportedAt:now,...data};}
export function mergeData(local,incoming){
  const result={...local};
  for(const key of ['sessions','subjects','exams']){
    const byId=new Map(local[key].map(r=>[r.id,r]));
    for(const row of incoming[key]){
      const existing=byId.get(row.id);
      if(!existing||row.updatedAt>existing.updatedAt)byId.set(row.id,row);
    }
    result[key]=[...byId.values()];
  }
  if(local.question_logs||incoming.question_logs){
    const rows=new Map((local.question_logs??[]).map(q=>[q.id,q]));
    for(const q of incoming.question_logs??[])if(!rows.has(q.id)||Date.parse(q.updated_at)>Date.parse(rows.get(q.id).updated_at))rows.set(q.id,q);
    result.question_logs=[...rows.values()];
  }
  const settings=new Map(incoming.settings);
  for(const [key,value] of local.settings)settings.set(key,value);
  result.settings=[...settings];
  const drafts=new Map();
  for(const draft of [local.active,incoming.active].filter(Boolean)){
    if(!drafts.has(draft.id)||draft.updatedAt>drafts.get(draft.id).updatedAt)drafts.set(draft.id,draft);
  }
  for(const row of result.sessions){
    if(drafts.has(row.id)&&row.updatedAt>=drafts.get(row.id).updatedAt)drafts.delete(row.id);
  }
  if(drafts.size>1)throw Error('Há duas sessões em andamento. Finalize a sessão local antes de mesclar.');
  result.active=[...drafts.values()][0] ?? null;
  if(result.active)result.sessions=result.sessions.filter(s=>s.id!==result.active.id);
  return result;
}
export function setupBackup(db,modal){
  const $=id=>document.getElementById(id);
  async function download(){
    const payload=backupDocument(await db.snapshot(),Date.now(),$('includeExamples').checked);
    const file=new File([JSON.stringify(payload)],'estudometro-'+new Date().toISOString().slice(0,10)+'.json',{type:'application/json'});
    let shared=false;
    if(navigator.canShare?.({files:[file]})){
      try{await navigator.share({files:[file]});shared=true;}
      catch(e){if(e.name==='AbortError')return;}
    }
    if(!shared){
      const link=document.createElement('a');link.href=URL.createObjectURL(file);link.download=file.name;link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }
    await db.saveSetting('lastBackup',Date.now());document.dispatchEvent(new Event('backup-saved'));
  }
  $('exportJson').onclick=()=>download().catch(e=>{$('message').textContent=e.message;});
  $('importJson').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{
      const data=validateBackup(JSON.parse(await file.text()));
      modal('Restaurar backup','<p id="backupTotals"></p><label>Como importar<select name="mode"><option value="merge">Mesclar usando os registros mais recentes</option><option value="replace">Substituir todos os dados</option></select></label><label id="replaceWarning" hidden>Digite SUBSTITUIR para confirmar<input name="confirm" autocomplete="off"></label><button type="button" id="beforeRestore">Exportar dados atuais</button>',async form=>{
        const replace=form.get('mode')==='replace';
        if(replace && form.get('confirm')!=='SUBSTITUIR')throw Error('Digite SUBSTITUIR para confirmar.');
        await db.restore(data,replace);
      },'Restaurar');
      $('backupTotals').textContent=data.sessions.length+' sessões · '+data.subjects.length+' matérias · '+data.exams.length+' provas';
      $('form').elements.mode.onchange=e=>{$('replaceWarning').hidden=e.target.value!=='replace';};
      $('beforeRestore').onclick=()=>download().catch(e=>{$('formError').textContent=e.message;});
    }catch(err){$('message').textContent=err instanceof SyntaxError?'O arquivo não contém um JSON válido. Selecione um backup do Estudômetro.':err.message;}
  };
  $('backupShortcut').onclick=$('exportJson').onclick;
  return download;
}
