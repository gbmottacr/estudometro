import {endOfDay, startOfDay} from './dates.js';
import {recordedSession} from './history-model.js';

const $ = id => document.getElementById(id);
const dayLabel = new Intl.DateTimeFormat('pt-BR', {dateStyle:'full'});
const time = new Intl.DateTimeFormat('pt-BR', {hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const shortDate = new Intl.DateTimeFormat('pt-BR', {dateStyle:'short'});
function localInput(timestamp) {
  const d = new Date(timestamp);
  return new Date(timestamp - d.getTimezoneOffset()*60000).toISOString().slice(0,-1);
}
function readTime(input, previous) {
  // Um horário repetido na volta do horário de verão mantém o instante original.
  if (previous != null && Date.parse(input+'Z') === Date.parse(localInput(previous)+'Z')) return previous;
  const timestamp = new Date(input).getTime();
  if (!Number.isFinite(timestamp) || Date.parse(localInput(timestamp)+'Z') !== Date.parse(input+'Z'))
    throw Error('Confira o horário local informado.');
  return timestamp;
}
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function periodStart(period) {
  const date = new Date();
  if (period === 'all') return -Infinity;
  if (period === 'month') date.setDate(1);
  else if (period === 'year') date.setMonth(0, 1);
  else date.setDate(date.getDate() - Number(period) + 1);
  return startOfDay(date);
}
export function historyView({db, modal, format, createSubject}) {
  let sessions = [], subjects = [], byId = new Map();
  function update(records, courses) {
    sessions = records;
    subjects = courses;
    byId = new Map(courses.map(s => [s.id, s]));
    const ids = new Set([...byId.keys(), ...records.map(s => s.subjectId)]);
    const filter = $('historySubject');
    const previous = filter.value;
    filter.replaceChildren(new Option('Todas as matérias',''));
    for (const id of ids) filter.add(new Option(subjectLabel(id),id));
    filter.value = ids.has(previous) ? previous : '';
    render();
  }
  function subjectLabel(id) {
    const s = byId.get(id);
    return s ? s.icon+' '+s.name+(s.archived?' · Arquivada':'') : '📚 Matéria excluída';
  }
  function showEditor(original) {
    const choices = subjects.filter(s => !s.archived || s.id === original?.subjectId);
    if (!original && !choices.length) { createSubject(); return; }
    const now = Math.floor(Date.now()/60000)*60000;
    const start = original?.start ?? now-30*60000;
    const end = original?.end ?? now;
    modal(original?'Editar sessão':'Registro manual', `
      <label>Matéria<select required name="course"></select></label>
      <div class="timefields"><label>Início<input type="datetime-local" required step="any" name="start"></label>
      <label>Fim<input type="datetime-local" required step="any" name="end"></label></div>
      <label>Nota de foco<select required name="focus"><option value="">Escolher nota</option></select></label>
      <label>Anotação opcional<textarea maxlength="500" rows="2" name="note"></textarea></label>`, async data => {
        const session = recordedSession({subjectId:data.get('course'), start:readTime(data.get('start'), original?.start),
          end:readTime(data.get('end'), original?.end), focus:Number(data.get('focus')), note:data.get('note')}, original);
        await db.commitHistory(session.id, original, session);
      });
    const f = $('form').elements;
    for (const s of choices) f.course.add(new Option(subjectLabel(s.id),s.id));
    if (original && !byId.has(original.subjectId)) f.course.add(new Option(subjectLabel(original.subjectId),original.subjectId));
    if (original) f.course.value = original.subjectId;
    f.start.value = localInput(start);
    f.end.value = localInput(end);
    for (let n=1;n<=5;n++) f.focus.add(new Option(String(n),String(n)));
    f.focus.value = original?.focus ?? '';
    f.note.value = original?.note ?? '';
  }
  function render() {
    const container = $('historyList');
    container.replaceChildren();
    const from = periodStart($('historyPeriod').value);
    const course = $('historySubject').value;
    const visible = sessions.filter(s => (!course || s.subjectId===course) &&
      (s.end>from || s.start>=from)).sort((a,b)=>b.start-a.start || b.end-a.end);
    $('historyCount').textContent = visible.length+' '+(visible.length===1?'sessão':'sessões');
    if (!visible.length) container.append(element('p',sessions.length?'Nenhuma sessão para os filtros escolhidos.':'Suas sessões concluídas aparecerão aqui.'));
    let lastDay, group;
    for (const s of visible) {
      const day = startOfDay(s.start);
      if (lastDay !== day) {
        group = document.createElement('section');
        group.append(element('h3',dayLabel.format(day)));
        container.append(group);
        lastDay = day;
      }
      const row = document.createElement('article');
      row.className='entry';
      row.style.setProperty('--course-color',byId.get(s.subjectId)?.color ?? '#a4a49a');
      const info = document.createElement('div');
      info.append(element('strong',subjectLabel(s.subjectId)));
      const next = endOfDay(s.start);
      const suffix = s.end < next ? '' : startOfDay(s.end)===next ? ' (dia seguinte)' : ' ('+shortDate.format(s.end)+')';
      info.append(element('p',time.format(s.start)+' → '+time.format(s.end)+suffix));
      info.append(element('p',format(s.duration)+' de estudo · Foco '+(s.focus ? s.focus+'/5' : 'sem nota')));
      if(s.note) info.append(element('blockquote',s.note));
      row.append(info);
      const actions = document.createElement('div');
      actions.className='entryActions';
      const edit=element('button','Editar'), remove=element('button','Excluir');
      edit.onclick=()=>showEditor(s);
      remove.onclick=()=>modal('Excluir sessão?','<p id="deleteDetails"></p>',async()=>{await db.commitHistory(s.id,s,null);return ()=>row.remove();},'Excluir sessão','Item excluído');
      remove.addEventListener('click',()=>{$('deleteDetails').textContent=subjectLabel(s.subjectId)+' · '+shortDate.format(s.start)+' às '+time.format(s.start)+' · '+format(s.duration);});
      actions.append(edit,remove); row.append(actions); group.append(row);
    }
  }
  $('historyPeriod').onchange=render;
  $('historySubject').onchange=render;
  $('manual').onclick=()=>showEditor();
  return {update,render};
}
