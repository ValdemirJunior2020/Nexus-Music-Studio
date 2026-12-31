import {formatTime,type Job} from './api';
// Median of the five newest successful timed runs. The duration of the song
// is not the processing time; older untimed metadata is deliberately ignored.
export function generationEstimate(jobs:Job[]):number|null{
  const history=jobs.filter(j=>j.status==='complete'&&Number.isFinite(j.startedAt)&&Number.isFinite(j.finishedAt)&&j.finishedAt!>j.startedAt!)
    .sort((a,b)=>b.finishedAt!-a.finishedAt!).slice(0,5)
    .map(j=>(j.finishedAt!-j.startedAt!)/1000).sort((a,b)=>a-b);
  if(!history.length)return null;
  const mid=Math.floor(history.length/2);
  return Math.max(1,Math.ceil(history.length%2?history[mid]:(history[mid-1]+history[mid])/2));
}
export function timingLabel(estimate:number|null,elapsed:number|null,active:boolean):string{
  if(!active)return 'Preparando…';
  if(estimate===null||elapsed===null)return 'Calculando histórico';
  const remaining=estimate-elapsed;
  return remaining>0?'≈ '+formatTime(remaining):'Acima da previsão';
}
