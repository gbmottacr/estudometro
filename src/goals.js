import {startOfDay,startOfWeek} from './dates.js';

export function globalGoals(dailyTotals,now,firstDay,dailyMinutes,weeklyMinutes){
  const today=startOfDay(now),week=startOfWeek(now,firstDay);
  let weeklyTotal=0;
  for(const [day,total] of dailyTotals)if(day>=week && day<=today)weeklyTotal+=total;
  function progress(actual,minutes){
    const target=minutes*60000;
    return {actual,target,fraction:Math.min(1,actual/target),percent:Math.round(100*actual/target)};
  }
  return {daily:progress(dailyTotals.get(today) ?? 0,dailyMinutes),weekly:progress(weeklyTotal,weeklyMinutes)};
}
export function setProgress(bar,goal,label){
  bar.setAttribute('role','progressbar');bar.setAttribute('aria-label',label);
  bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');
  bar.setAttribute('aria-valuenow',Math.round(100*goal.fraction));
  bar.setAttribute('aria-valuetext',goal.percent+'% da meta');
  bar.firstElementChild.style.transform='scaleX('+goal.fraction+')';
}