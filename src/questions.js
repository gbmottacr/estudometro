import {questionDashboard} from './question-dashboard.js';
const el=tag=>document.createElement(tag);
const localDay=date=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
export function questionsView(db,modal){
  let logs=[],subjects=[];
  function fields(host,session,original){
    const box=el('fieldset'),toggle=el('input');toggle.type='checkbox';
    if(session){
      const caption=el('label'),panel=el('div'),inner=el('div');
      caption.className='sessionQuestionSwitch';
      caption.textContent='Fez questões neste bloco?';
      caption.append(toggle);
      panel.className='sessionQuestionPanel';panel.id='sessionQuestionPanel';
      toggle.setAttribute('aria-controls',panel.id);
      panel.append(inner);inner.append(box);host.append(caption,panel);
      toggle.onchange=()=>{
        box.disabled=panel.inert=!toggle.checked;
        panel.classList.toggle('expanded',toggle.checked);
      };
      toggle.onchange();
    }else host.append(box);
    box.className='questionFields';
    function field(text,node){const label=el('label');label.textContent=text;label.append(node);box.append(label);return node}
    const day=session?null:field('Data',el('input'));
    if(day){day.type='date';day.required=true;day.value=day.max=localDay(new Date())}
    const subject=field('Matéria',el('select'));
    const previous=subjects.find(s=>s.id===(original?.subject_id??session?.subjectId));
    for(const s of subjects.filter(s=>!s.archived||s===previous))subject.add(new Option(s.name,s.id));
    if(session&&!previous)subject.add(new Option('Matéria excluída',session.subjectId));
    if(original?.subject_id&&!previous)subject.add(new Option(original.subject_name,original.subject_id));
    subject.add(new Option('Outra matéria',''));
    if(session){subject.value=session.subjectId;subject.disabled=session.mode==='countdown'}
    const custom=field('Nome da matéria',el('input'));
    const topic=field('Assunto',el('input'));topic.placeholder='Geral';
    const list=el('datalist');list.id='questionTopics';topic.setAttribute('list',list.id);box.append(list);
    function suggestions(){
      custom.parentElement.hidden=!!subject.value;custom.required=!subject.value;custom.disabled=!!subject.value;
      const names=logs.filter(q=>subject.value?q.subject_id===subject.value:q.subject_name===custom.value.trim()).map(q=>q.topic);
      list.replaceChildren(...[...new Set(names)].map(name=>new Option(name,name)));
    }
    if(original){
      day.value=localDay(new Date(original.logged_at));subject.value=original.subject_id||'';
      custom.value=original.subject_name;topic.value=original.topic;
    }
    subject.onchange=custom.oninput=suggestions;suggestions();
    const total=field('Feitas',el('input')),correct=field('Acertos',el('input')),rate=el('output');
    for(const input of [total,correct]){input.type='number';input.required=true;input.step='1'}
    if(original){total.value=original.total_questions;correct.value=original.correct_answers}
    total.min='1';correct.min='0';box.append(rate);
    function preview(){correct.max=total.value;rate.textContent=total.valueAsNumber>0&&correct.value!==''&&correct.validity.valid?
      'Taxa de acerto: '+(100*correct.valueAsNumber/total.valueAsNumber).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'Taxa de acerto: —'}
    total.oninput=correct.oninput=preview;preview();
    return ()=>session&&!toggle.checked?undefined:{subject_id:subject.value||null,subject_name:subject.value?subject.selectedOptions[0].textContent:custom.value.trim(),
      topic:topic.value.trim()||'Geral',total_questions:total.valueAsNumber,correct_answers:correct.valueAsNumber,...(day?{logged_at:original&&day.value===localDay(new Date(original.logged_at))?original.logged_at:new Date(day.value+'T12:00:00').toISOString()}:{})};
  }
  document.getElementById('registerQuestions').onclick=()=>{
    let get;modal('Registrar questões','',()=>db.saveQuestion(get()),'Salvar','Questões registradas');
    get=fields(document.getElementById('fields'));
  };
  const dashboard=questionDashboard(original=>{
    let get;
    modal('Editar bateria','',()=>db.changeQuestion(original,get()),'Salvar','Bateria atualizada');
    get=fields(document.getElementById('fields'),null,original);
  }, original=>{
    modal('Excluir esta bateria?','',()=>db.changeQuestion(original,null),'Excluir','Item excluído');
    document.getElementById('fields').textContent=original.subject_name+' · '+original.topic;
  });
  return {fields,update(rows,courses,firstDay){
    logs=rows;subjects=courses;dashboard(rows,courses,firstDay);
  }};
}
