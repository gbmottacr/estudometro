import {subject,draft,complete} from './model.js';
import {shiftDay} from './stats.js';
export function examples(now=Date.now()) {
  const subjects=[['Matemática','#8ab2dd','📐'],['Biologia','#a4bf91','🌱'],['História','#eac89b','📜'],['Física','#c89cbb','🔭']]
    .map(args=>({...subject(...args),isExample:true}));
  const sessions=[];
  for(let ago=68;ago>=0;ago--) {
    if(ago%9===5)continue;
    for(let i=0;i<(ago%3===0?2:1);i++) {
      const day=new Date(shiftDay(now,-ago));
      day.setHours(i===1?18:8+ago%6,ago%4*10);
      const start=+day,end=start+(25+(ago*7+i*9)%68)*60000;
      if(end>now)continue;
      const course=subjects[(ago+i)%subjects.length];
      sessions.push({...complete(draft(course.id,start),end,3+ago%3,'Sessão de exemplo'),isExample:true});
    }
  }
  return {subjects,sessions};
}
