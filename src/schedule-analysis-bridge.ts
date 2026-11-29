import {useEffect} from 'react';
import {praetor} from './praetor-bridge';
import type {QueryApi} from './QueryReportsTypes';
export const ANALYSIS_UPDATED='aps:schedule-analysis-updated';
export function useScheduleAnalysisBridge(api:QueryApi){
 useEffect(()=>{
  const read=praetor.onCommand('scheduleAnalysis.read',async(payload:unknown)=>api('/workbooks/schedule-analysis/source',payload as object));
  const result=praetor.onCommand('scheduleAnalysis.result',async(payload:unknown)=>{
   const saved=await api('/workbooks/schedule-analysis/result',payload as object);
   window.dispatchEvent(new CustomEvent(ANALYSIS_UPDATED,{detail:saved.analysis}));return saved;
  });
  return()=>{read();result();};
 },[api]);
}
