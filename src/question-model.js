const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function validateQuestion(q){
  if(!q || !uuid.test(q.id)||![q.session_id,q.subject_id,q.user_id].every(id=>id===null||uuid.test(id))||
    typeof q.subject_name!=='string'||!q.subject_name.trim()||typeof q.topic!=='string'||!q.topic.trim()||
    !Number.isSafeInteger(q.total_questions)||q.total_questions<=0||!Number.isSafeInteger(q.correct_answers)||
    q.correct_answers<0||q.correct_answers>q.total_questions||
    ![q.created_at,q.updated_at,q.logged_at].every(v=>typeof v==='string'&&Number.isFinite(Date.parse(v)))||
    typeof q.is_sample!=='boolean'||typeof q.synced!=='boolean')throw Error('Confira a matéria, a data e os totais. Os acertos devem estar entre zero e a quantidade feita.');
  return q;
}
export function questionRecord(fields,owner,now=Date.now()){
  const stamp=new Date(now).toISOString();
  return validateQuestion({id:crypto.randomUUID(),user_id:owner,subject_id:fields.subject_id??null,session_id:fields.session_id??null,is_sample:fields.is_sample??false,
    subject_name:fields.subject_name?.trim(),logged_at:fields.logged_at,total_questions:fields.total_questions,correct_answers:fields.correct_answers,
    topic:fields.topic?.trim()||'Geral',created_at:stamp,updated_at:stamp,synced:false});
}
