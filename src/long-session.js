import {activeIntervals} from './dates.js';
export function elapsedActive(session,end){
  return activeIntervals(session,end).reduce((total,[a,b])=>total+b-a,0);
}
export function longSessionDue(session,now,hours,ack){
  if(!session||session.pauses.at(-1)?.end===null)return false;
  const limit=hours*3600000;
  return elapsedActive(session,Math.max(now,session.start,session.pauses.at(-1)?.end ?? 0))>
    (ack?.id===session.id?ack.elapsed+limit:limit);
}
// Encurtar o registro conserva cada pausa anterior ao novo fim.
export function trimActive(session,end,desired){
  if(!Number.isSafeInteger(desired)||desired<=0)throw Error('Informe uma duração maior que zero.');
  let remaining=desired;
  for(const [a,b] of activeIntervals(session,end)){
    if(remaining<=b-a){
      const cutoff=a+remaining;
      return {session:{...session,pauses:session.pauses.filter(p=>p.start<cutoff)},end:cutoff};
    }
    remaining-=b-a;
  }
  throw Error('A duração informada excede o tempo ativo da sessão.');
}