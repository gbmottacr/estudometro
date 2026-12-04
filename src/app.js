import {commitModal,updateViews} from './modal-flow.js';
import {openStorage} from './storage.js';
import {subject} from './model.js';
import {showLatestQuestionDays} from './question-dashboard.js';
import {questionsView} from './questions.js';
import {historyView} from './history.js';
import {dailySummary} from './history-model.js';
import {activeIntervals, startOfDay} from './dates.js';

const $ = id => document.getElementById(id);
import {renderDigits, positionIndicator, animateViewport, configureMotion} from './motion.js';
import {setupUpdates} from './pwa-update.js';
import {CACHE_VERSION} from './version.js';
import {statsDashboard} from './stats-dashboard.js';
import {setupBackup} from './backup.js';
import {globalGoals,setProgress} from './goals.js';
import {notificationControls} from './session-controls.js';
import {longSessionDue,elapsedActive} from './long-session.js';
import {setupAvatar} from './avatar.js';
import {examView} from './exams.js';
import {examples} from './examples.js';
import {setupProfileHeader} from './profile-header.js';
import {forgetOwnProfile} from './account-state.js';
import {diagnose} from './diagnostics.js';
import {blockTime} from './study-block.js';
import {presencePublisher,livePayload} from './presence.js';
import {synchronizer} from './sync.js';
import {mode,databaseName,guest,client} from './account-state.js';
const db = await openStorage(databaseName(mode()));
if(mode()!==guest){$('accountLink').textContent='Meu perfil';$('exitLink').onclick=()=>location.assign('./account.html?logout');$('exitLink').hidden=false}

let storedTheme;
try{storedTheme=localStorage.getItem('estudometro_theme')}catch{}
studyTheme.apply(storedTheme ?? await db.getSetting('theme'));
for(const radio of document.querySelectorAll('[name="visualTheme"]'))radio.onchange=async()=>{
  const theme=studyTheme.apply(radio.value);
  try{localStorage.setItem('estudometro_theme',theme)}catch{}
  await db.saveSetting('theme',theme);
};
const syncMotion=await configureMotion(db);
$('versionInfo').textContent = 'Versão ' + CACHE_VERSION;
setupUpdates({workers:navigator.serviceWorker,banner:$('appUpdate'),button:$('applyUpdate'),page:document,
  version:CACHE_VERSION,reload:()=>location.reload(),unavailable:()=>{$('versionInfo').textContent+=' · Cache offline indisponível';}});
const persistenceRequest=navigator.storage?.persist?.().catch(()=>undefined);
let active, subjects, sessions, selected = await db.getSetting('selected');
let target=120, weeklyTarget=840;
let wakeEnabled = await db.getSetting('wakeEnabled') ?? true;
let lock, acquiring = false, busy = false, submitAction, lastDay;
const channel = globalThis.BroadcastChannel && new BroadcastChannel('estudometro-changes');
const paused = () => active?.pauses.at(-1)?.end === null;
const format = ms => {
  const minutes = Math.floor(ms / 60000);
  if (!minutes && ms > 0) return Math.floor(ms / 1000) + ' s';
  return minutes >= 60 ? Math.floor(minutes/60) + ' h ' + (minutes%60 || '') + (minutes%60 ? ' min' : '') : minutes + ' min';
};

const exportBackup=setupBackup(db,modal);
async function backupReminder(){
  const last=await db.getSetting('lastBackup');
  const baseline=last ?? (await db.getSetting('backupSince'));
  $('backupReminder').hidden=!baseline || Date.now()-baseline<=7*86400000;
}
async function storageFacts(){
  const storage=navigator.storage;
  const [persistent,estimate,last]=await Promise.all([persistenceRequest,storage?.estimate?.().catch(()=>null),db.getSetting('lastBackup')]);
  const first=(sessions ?? []).reduce((t,r)=>Math.min(t,r.start),Infinity);
  const pairs=[['Armazenamento persistente',persistent===undefined?'Indisponível':persistent?'Sim':'Não concedido'],
    ['Espaço usado',estimate?.usage!=null?(estimate.usage/1048576).toLocaleString('pt-BR',{maximumFractionDigits:2})+' MB':'Indisponível'],
    ['Sessões guardadas',String(sessions?.length ?? 0)],['Primeira sessão',Number.isFinite(first)?new Date(first).toLocaleDateString('pt-BR'):'Nenhuma sessão'],
    ['Último backup',last?new Date(last).toLocaleString('pt-BR'):'Ainda não exportado']];
  $('storageFacts').replaceChildren(...pairs.flatMap(([key,val])=>{
    const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=val;return [dt,dd];
  }));
}
document.addEventListener('backup-saved',()=>{backupReminder();storageFacts();});
$('eraseAll').onclick=()=>{
  modal('Apagar todos os dados?','<p>O histórico, os registros de questões, as provas, as matérias e os ajustes serão apagados. Com uma conta conectada, essa exclusão também será sincronizada com os outros aparelhos.</p><button type="button" id="safetyExport">Exportar backup antes</button><label><input type="checkbox" required> Quero apagar os dados de estudo.</label><label>Para confirmar, digite APAGAR<input required name="phrase" pattern="APAGAR" autocomplete="off"></label>',async data=>{
    if(data.get('phrase')!=='APAGAR')throw Error('Digite APAGAR para confirmar.');
    await db.clearAll();
  },'Apagar definitivamente','Item excluído');
  $('safetyExport').onclick=()=>exportBackup().catch(e=>{$('formError').textContent=e.message;});
};
let longHours=3, warningId=null;
async function checkLongSession(){
  const ack=await db.getSetting('longSessionAck'), now=Date.now();
  if($('longWarning').open && (active?.id!==warningId || paused()))$('longWarning').close();
  if(document.hidden || $('modal').open || $('longWarning').open || !longSessionDue(active,now,longHours,ack))return;
  warningId=active.id;
  const hours=(elapsedActive(active,now)/3600000).toLocaleString('pt-BR',{maximumFractionDigits:1});
  $('longTitle').textContent='Sessão ativa há '+hours+' horas. Ainda está estudando?';
  $('longWarning').showModal();
}
$('longHours').onchange=()=>change(async()=>{
  const value=$('longHours').valueAsNumber;
  if(!Number.isFinite(value)||value<0.1||value>168)throw Error('Use um limite entre 0,1 e 168 horas.');
  await db.saveSetting('longSessionHours',value);
});
$('continueLong').onclick=()=>change(async()=>{
  if(active?.id===warningId)await db.saveSetting('longSessionAck',{id:active.id,elapsed:elapsedActive(active,Date.now())});
  $('longWarning').close();
});
for(const id of ['finishLong','adjustLong'])$(id).onclick=()=>{
  $('longWarning').close();
  if(active?.id===warningId){tab('timer');finishCurrent(id==='adjustLong');}
};
const controls=notificationControls({db,change,current:()=>({active,subjects}),finish:()=>$('finish').click()});
async function pendingFinish(){
  if(!$('modal').open && !busy && active && await db.getSetting('pendingFinish')===active.id){
    tab('timer');await db.saveSetting('pendingFinish',null);$('finish').click();
  }
}
navigator.serviceWorker?.addEventListener('message',e=>{
  if(e.data?.type==='SESSION_ACTION')reload().then(pendingFinish);
});
$('modal').addEventListener('close',()=>setTimeout(pendingFinish,0));
const avatar=setupAvatar(db,modal);
const exams = examView({db,modal});
const questions=questionsView(db,modal);
let hasSampleQuestions=false;
const history = historyView({db, modal, format, createSubject: () => edit()});
const stats = await statsDashboard(db,error=>{console.error('Gráficos de estatísticas',error);toast('Erro ao atualizar a tela');});
$('weekStart').value = await db.getSetting('firstDay') ?? 1;
$('weekStart').onchange=()=>change(()=>db.saveSetting('firstDay',Number($('weekStart').value)));
$('generateExamples').onclick=()=>change(()=>{
  const sample=examples();
  return db.insertExamples(sample.subjects,sample.sessions);
});
$('removeExamples').onclick=()=>modal('Remover dados de exemplo?','<p>As sessões e os registros de questões marcados como exemplo serão removidos.</p>',()=>db.removeExamples(),'Remover exemplos','Item excluído');
let refreshId=0, toastTimer, submitting=false, successText='';
window.addEventListener('study-action-error',()=>toast('Algo deu errado, tente novamente'));
function toast(text){
  const message=$('message');
  clearTimeout(toastTimer);
  message.textContent=text;message.classList.add('toast');
  toastTimer=setTimeout(()=>{message.classList.remove('toast');if(message.textContent===text)message.textContent='';},3500);
}
async function reload(){
  const id=++refreshId;
  try{
    const snapshot=await db.snapshot();
    if(id!==refreshId)return true;
    ({active,subjects,sessions}=snapshot);
    if(blockTime(active,Date.now())?.deadline!=null && await db.expireBlock(active.id,Date.now())){
      signalBlock();return reload();
    }
    publishPresence(active,subjects);
    questions.update(snapshot.question_logs,subjects,new Map(snapshot.settings).get('firstDay')??1);hasSampleQuestions=snapshot.question_logs.some(q=>q.is_sample);
    const settings=new Map(snapshot.settings),events=snapshot.exams;
    target=settings.get('dailyMinutes') ?? 120;weeklyTarget=settings.get('weeklyMinutes') ?? target*7;
    longHours=settings.get('longSessionHours') ?? 3;
    $('weekStart').value=settings.get('firstDay') ?? 1;
    selected=settings.get('selected') ?? null;
    const ok=await updateViews({
      matérias:renderSubjects,
      histórico:()=>history.update(sessions,subjects),
      provas:()=>exams.update(events),
      resumo:summary,
      cronômetro:renderTimerControls,
      avatar:()=>{avatar.configure(settings.get('avatarLimits'));renderTime(Date.now());},
      estatísticas:()=>stats.update(sessions,subjects,target,Number($('weekStart').value),settings),
      ajustes:()=>{
        syncMotion(settings.get('motionMode'));
        wakeEnabled=settings.get('wakeEnabled') ?? true;wake.firstChild.checked=wakeEnabled;
        if(document.activeElement!==$('longHours'))$('longHours').value=longHours;
      },
      notificações:()=>controls.sync(settings.get('notificationControls')),
      armazenamento:()=>{if(!$('settings').hidden)return storageFacts();},
      backup:async()=>{
        if(!settings.has('backupSince') && (sessions.length||subjects.length||events.length||active)){
          const first=[...sessions,...subjects,...events,active].filter(Boolean).reduce((t,r)=>Math.min(t,r.createdAt),Date.now());
          await db.saveSetting('backupSince',first);
        }
        await backupReminder();
      },
      tela:syncWake
    });
    if(!ok)toast('Erro ao atualizar a tela');
    return ok;
  }catch(error){
    console.error('Atualização dos dados locais',error);toast('Erro ao atualizar a tela');return false;
  }
}
let blockAudio,expiring=false;
function primeBlockSound(){
  try{blockAudio??=new AudioContext();blockAudio.resume().catch(()=>{})}catch{}
}
function signalBlock(){
  if(blockAudio?.state!=='running')return;
  const tone=blockAudio.createOscillator(),gain=blockAudio.createGain(),at=blockAudio.currentTime;
  tone.frequency.value=580;gain.gain.setValueAtTime(.001,at);gain.gain.exponentialRampToValueAtTime(.08,at+.04);gain.gain.exponentialRampToValueAtTime(.001,at+.45);
  tone.connect(gain).connect(blockAudio.destination);tone.start();tone.stop(at+.46);
}
$('timerMode').onchange=()=>{$('blockOptions').hidden=$('timerMode').value!=='countdown';tick()};
for(const b of document.querySelectorAll('[data-min]'))b.onclick=()=>{$('blockMinutes').value=b.dataset.min;tick()};
$('blockMinutes').oninput=()=>tick();
$('blockContinue').onclick=()=>change(()=>db.continueFree(active.id,Date.now()));
$('blockFinish').onclick=()=>finishCurrent(false);
function renderTimerControls(){
  if(active){$('timerMode').value=active.mode==='countdown'?'countdown':'free';if(active.targetDurationMs)$('blockMinutes').value=active.targetDurationMs/60000}
  $('timerMode').disabled=!!active;$('blockOptions').hidden=!!active||$('timerMode').value!=='countdown';
  $('blockResult').hidden=!active?.blockDone;$('toggle').hidden=!!active?.blockDone;
  const choices = subjects.filter(s => !s.archived || s.id === active?.subjectId);
  selected = active?.subjectId ?? (choices.some(s => s.id === selected) ? selected : choices[0]?.id);
  $('selection').replaceChildren(...choices.map(s => new Option(s.icon + '　' + s.name,s.id)));
  if (!choices.length) $('selection').add(new Option('＋ Criar primeira matéria',''));
  $('selection').value = selected ?? '';
  $('selection').disabled = !!active || !choices.length;
  $('state').textContent = !active ? 'Pronto para iniciar' : paused() ? 'Sessão pausada' : 'Em estudo';
  $('toggle').textContent = active ? paused() ? '▶　Retomar' : 'Ⅱ　Pausar' : selected ? '▶　Iniciar sessão' : '＋　Criar matéria';
  $('finish').hidden = !active||!!active.blockDone;
  $('removeExamples').hidden=!hasSampleQuestions&&!sessions.some(s=>s.isExample);
  $('generateExamples').disabled=!$('removeExamples').hidden;
  document.getElementById('clockcard').classList.toggle('running',Boolean(active) && !paused());

}
async function change(action) {
  if (busy) return;
  busy = true;
  try { await action(); await reload(); channel?.postMessage('refresh'); }
  catch (error) { if(error instanceof TypeError || error instanceof ReferenceError){diagnose(error,{action:true});await reload();return;}
    ($('modal').open ? $('formError') : $('message')).textContent =
    error.name==='QuotaExceededError'?'Espaço insuficiente para salvar. Exporte um backup e libere espaço no dispositivo.':error.message; await reload(); }
  finally { busy = false; }
}
if (channel) channel.onmessage = reload;
function tick() {
  const now = Date.now();
  controls.tick(now);
  exams.render(now);
  if (startOfDay(now) !== lastDay) { summary(); history.render(); stats.refresh(); backupReminder(); }
  renderTime(now);
}
function renderTime(now){
  const ms = active ? activeIntervals(active, Math.max(now,active.start,active.pauses.at(-1)?.end ?? active.pauses.at(-1)?.start ?? 0)).reduce((sum,[a,b]) => sum+b-a,0) : 0;
  const block=blockTime(active,now);
  if(block?.deadline!=null&&!expiring&&!busy){
    expiring=true;
    change(async()=>{if(await db.expireBlock(active.id,now))signalBlock()}).finally(()=>{expiring=false});
  }
  const studied=avatar.update(active,block?Math.min(ms,active.targetDurationMs):ms,paused());
  const displayMs=block?Math.ceil(block.remaining/1000)*1000:!active&&$('timerMode').value==='countdown'?Math.max(0,Number($('blockMinutes').value)||0)*60000:studied;
  const sec = Math.floor(displayMs/1000);
  const display = [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':');
  renderDigits($('digits'), display);
}
function summary() {
  const today = startOfDay(Date.now());
  lastDay = today;
  $('date').textContent = new Date(today).toLocaleDateString('pt-BR',{weekday:'short',day:'numeric',month:'short'});
  const {days, scores, count} = dailySummary(sessions,today);
  const total = days.get(today) ?? 0;
  $('total').textContent = format(total); $('count').textContent = count;
  $('focus').textContent = scores.length ? (scores.reduce((a,b)=>a+b,0)/scores.length).toLocaleString('pt-BR',{maximumFractionDigits:1})+' / 5' : '—';
  const goals=globalGoals(days,today,Number($('weekStart').value),target,weeklyTarget);
  for(const [period,goal,button] of [['Day',goals.daily,'goal'],['Week',goals.weekly,'weeklyGoal']]){
    const label=period==='Day'?'Meta diária':'Meta semanal';
    const text=format(goal.actual)+' / '+format(goal.target);
    $(button).textContent=text;
    $('stats'+period+'Label').textContent=text+' · '+goal.percent+'%';
    for(const prefix of ['timer','stats'])setProgress($(prefix+period+'Bar'),goal,label);
  }
  $('configuredGoals').textContent=format(target*60000)+' por dia · '+format(weeklyTarget*60000)+' por semana';
  const week = Array.from({length:7},(_,i)=>{const d=new Date(today); d.setDate(d.getDate()-6+i);return d;});
  const max = Math.max(1,...week.map(d=>days.get(+d) ?? 0));
  $('bars').replaceChildren(...week.map(d=>{
    const bar=document.createElement('div'); bar.className='bar';
    bar.innerHTML='<span></span><div class="track"><div class="fill"></div></div><span></span>';
    const value=days.get(+d) ?? 0;
    bar.firstChild.textContent=format(value);
    bar.querySelector('.fill').style.height=100*value/max+'%';
    bar.lastChild.textContent=+d===today?'Hoje':d.toLocaleDateString('pt-BR',{weekday:'short'});
    return bar;
  }));
}
import {friendsPage} from './friends.js';
const showFriends=mode()===guest?()=>{$('friendSearch').hidden=true;$('friendsStatus').textContent='Entre na sua conta pelos Ajustes para adicionar amigos.'}:friendsPage(clientSingleton(),mode(),()=>livePayload(active,subjects?.find(s=>s.id===active?.subjectId)));
function clientSingleton(){return globalThis.studyClient??=client()}
$('profileNav').onclick=()=>{location.href='./account.html'};
const publishPresence=presencePublisher(mode()===guest?null:clientSingleton(),mode());
window.addEventListener('online',reload);window.addEventListener('offline',()=>publishPresence(null,[]));
const syncProfile=setupProfileHeader(mode(),mode()===guest?null:clientSingleton(),avatar.profile);
function tab(name) {
  for (const btn of document.querySelectorAll('[data-tab]')) {
    const current = btn.dataset.tab === name;
    if(current) btn.setAttribute('aria-current','page'); else btn.removeAttribute('aria-current');
    $(btn.dataset.tab).hidden=!current;
    if(current) $('heading').textContent=btn.getAttribute('aria-label')||btn.querySelector('[data-short-label]').textContent;
  }
  if(name==='questions')showLatestQuestionDays();
  positionIndicator();
  stats.show(name==='stats');showFriends(name==='friends');
  if(name==='settings')storageFacts();
  $('message').textContent='';
}
new ResizeObserver(positionIndicator).observe(document.querySelector('nav'));
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
function modal(title, html, action, label='Salvar', success='') {
  if ($('modal').open) return;
  successText=success;
  $('modal').classList.remove('completion');
  $('title').textContent=title; $('fields').innerHTML=html; $('submit').textContent=label;
  document.getElementById('formError').textContent=''; submitAction=action; $('modal').showModal();
}
$('modal').setAttribute('aria-labelledby','title');
$('cancel').onclick=()=>{if(!submitting)$('modal').close();};
$('modal').addEventListener('cancel',e=>{if(submitting)e.preventDefault();});
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(submitting)return;
  const data=new FormData(e.target), action=submitAction, success=successText;
  submitting=true;$('submit').disabled=true;
  try{
    const after=await commitModal(()=>action(data),()=>$('modal').close());
    const sideEffectsOk=await updateViews({
      conclusão:()=>{if(typeof after==='function')return after();},
      abas:()=>channel?.postMessage('refresh')
    });
    const screenOk=await reload();
    if(!sideEffectsOk||!screenOk)toast('Erro ao atualizar a tela');
    else if(success)toast(success);
  }catch(error){
    console.error('Gravação do formulário',error);
    $('formError').textContent=error.message ?? 'Falha ao salvar os dados.';
  }finally{submitting=false;$('submit').disabled=false;}
};
function edit(s) {
  modal(s?'Editar matéria':'Nova matéria','<label>Nome<input required maxlength="40" name="name" autofocus></label><label>Emoji<input required maxlength="24" name="icon"></label><label>Cor<input type="color" name="color"></label>',async data=>{
    const value=subject(data.get('name'),data.get('color'),data.get('icon'));
    if(s) Object.assign(value,{id:s.id,createdAt:s.createdAt,archived:s.archived});
    await db.saveSubject(value);
    if(!s)return ()=>db.saveSetting('selected',value.id);
  });
  const f=$('form').elements; f.name.value=s?.name ?? ''; f.icon.value=s?.icon ?? '📘'; f.color.value=s?.color ?? '#eac89b';
}
$('new').onclick=()=>edit();
function renderSubjects() {
  $('list').replaceChildren();
  if(!subjects.length) $('list').textContent='Crie sua primeira matéria para iniciar uma sessão.';
  for(const s of subjects) {
    const row=document.createElement('article'); row.className='subject'; row.style.setProperty('--color',s.color);
    const name=document.createElement('strong');name.textContent=s.icon+'　'+s.name+(s.archived?' · Arquivada':'');row.append(name);
    function button(label, action, disabled=false) {
      const b=document.createElement('button');b.textContent=label;b.disabled=disabled;b.onclick=action;row.append(b);
    }
    button('Editar',()=>edit(s));
    button(s.archived?'Restaurar':'Arquivar',()=>change(()=>db.saveSubject({...s,archived:!s.archived,updatedAt:Date.now()})),active?.subjectId===s.id);
    button('Excluir',()=>modal('Excluir matéria?','<p>As sessões anteriores continuarão no histórico.</p>',async()=>{await db.removeSubject(s.id);return ()=>row.remove();},'Excluir','Item excluído'),active?.subjectId===s.id);
    $('list').append(row);
  }
}
$('selection').onchange=e=>change(async()=>{selected=e.target.value;await db.saveSetting('selected',selected);});
$('toggle').onclick=()=>{
  if(!active && !selected) return edit();
  if(!active || paused())controls.prime();
  const countdown=$('timerMode').value==='countdown';
  if(!active&&countdown&&!$('blockMinutes').reportValidity())return;
  if(countdown)primeBlockSound();
  return change(()=>active ? db.setPaused(active.id,!paused()) : db.startSession(selected,Date.now(),countdown?Number($('blockMinutes').value)*60000:null));
};
$('finish').onclick=()=>finishCurrent(false);
async function finishCurrent(adjust){
  if(!active || busy)return;
  const id=active.id;
  if(!paused()) await change(()=>db.setPaused(id,true));
  if(active?.id!==id || !paused())return;
  if($('clockcard').classList.contains('full')) await fullscreen();
  let readQuestions;
  modal('Finalizar sessão',(adjust?'<label>Duração ativa corrigida (minutos)<input name="corrected" required type="number" min="0.001" step="any"></label>':'')+'<label>Nota de foco<select required name="focus"><option value="">Escolher nota</option>'+[1,2,3,4,5].map(n=>'<option>'+n+'</option>').join('')+'</select></label><label>Anotação opcional<textarea maxlength="500" name="note" rows="3"></textarea></label>',async data=>{
    const saved=await db.finishSession(id,Date.now(),Number(data.get('focus')),data.get('note'),adjust?Math.round(Number(data.get('corrected'))*60000):undefined,readQuestions());return ()=>{avatar.completed(saved);$('message').textContent='Sessão salva.';};
  },'Salvar sessão');
  readQuestions=questions.fields($('fields'),active);
  if(adjust)$('form').elements.corrected.value=Math.floor(elapsedActive(active,Date.now())/60000);
  const dialog = document.getElementById('modal');
  const elapsed=Math.floor(elapsedActive(active,Date.now())/1000);
  dialog.dataset.elapsed=[Math.floor(elapsed/3600),Math.floor(elapsed/60)%60,elapsed%60].map(n=>String(n).padStart(2,'0')).join(':');
  dialog.classList.add('completion');
};
function configureGoals(){
  modal('Metas globais','<label>Horas por dia<input type="number" min="0.016" max="24" step="any" name="daily" required></label><label>Horas por semana<input type="number" min="0.016" max="168" step="any" name="weekly" required></label>',async data=>{
    const daily=Math.round(Number(data.get('daily'))*60),weekly=Math.round(Number(data.get('weekly'))*60);
    if(!(daily>=1 && daily<=1440 && weekly>=1 && weekly<=10080))throw Error('Informe metas válidas de pelo menos um minuto.');
    await db.saveGoals(daily,weekly);
  });
  $('form').elements.daily.value=Number((target/60).toFixed(4));
  $('form').elements.weekly.value=Number((weeklyTarget/60).toFixed(4));
}
for(const id of ['editGoals','goal','weeklyGoal'])$(id).onclick=configureGoals;
async function fullscreen(){
  const card=$('clockcard');
  if(card.classList.contains('full')){card.classList.remove('full');if(document.fullscreenElement)await document.exitFullscreen();}
  else{card.classList.add('full');try{await card.requestFullscreen();}catch{}}
}
$('expand').onclick=fullscreen;
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)$('clockcard').classList.remove('full');});
function needsWake(){return wakeEnabled && active && !paused() && !document.hidden;}
async function syncWake(){
  if(!needsWake()){if(lock) await lock.release().catch(()=>{});return;}
  if(lock || acquiring || !navigator.wakeLock)return;
  acquiring=true;
  try{const token=await navigator.wakeLock.request('screen');lock=token;token.onrelease=()=>{if(lock===token)lock=null;};if(!needsWake())await token.release();}
  catch{}finally{acquiring=false;}
}
const wake=document.createElement('label');
wake.className='wake';wake.innerHTML='<input type="checkbox"> Manter tela ligada';
$('clockcard').append(wake);
wake.firstChild.checked=wakeEnabled;
wake.firstChild.onchange=()=>change(async()=>{wakeEnabled=wake.firstChild.checked;await db.saveSetting('wakeEnabled',wakeEnabled);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)reload().then(checkLongSession);else syncWake();});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && $('clockcard').classList.contains('full')){fullscreen();return;}
  if(e.repeat || e.ctrlKey || e.metaKey || e.altKey || $('modal').open || $('longWarning').open || e.target.closest('input,select,textarea,[contenteditable=true]'))return;
  if(e.code==='Space' && !$('timer').hidden && (!e.target.closest('button') || e.target===$('toggle'))){e.preventDefault();$('toggle').click();}
  if(!$('clockcard').classList.contains('full') && ['1','2','3','4','5'].includes(e.key)) tab(['timer','subjects','history','stats','settings'][Number(e.key)-1]);
});
document.addEventListener('pointerdown',e=>{document.body.dataset.pointer=e.pointerType;});
await reload();await pendingFinish();await checkLongSession();
setInterval(tick,250); // O intervalo atualiza a tela. O tempo vem dos timestamps gravados.




if(mode()!==guest){
  const api=clientSingleton(),owner=mode();$('syncPanel').hidden=false;
  const controller=synchronizer(api,db,owner,text=>{
    $('syncStatus').textContent=text;const last=controller.last();
    $('lastSync').textContent=last?'Última sincronização em '+new Date(last).toLocaleString('pt-BR'):'Primeira sincronização pendente.';
  },reload,syncProfile);
  $('syncNow').onclick=()=>controller.sync().catch(error=>diagnose(error,{action:true}));
  const stop=controller.start();
  api.auth.onAuthStateChange(event=>{
    if(event==='SIGNED_OUT'){stop();forgetOwnProfile(owner);localStorage.removeItem('estudometro-workspace');location.replace('./account.html')}
  });
}
