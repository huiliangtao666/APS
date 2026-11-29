import {validateMaxLateDays} from './workbook-delivery-limit.mjs';
import {validateDemandMerge} from './workbook-demand-merge.mjs';

export const shiftBackfillEnabled=selection=>selection.allowShiftBackfill!==false;

export function validateSchedulingPolicy(input,selection){
 validateMaxLateDays(selection.maxLateDays);
 validateDemandMerge(input,selection);
 const backfill=selection.allowShiftBackfill;
 if(backfill!==undefined&&typeof backfill!=='boolean')throw Error('补排选项须为布尔值');
}

export function schedulingPolicy(selection){
 return {maxLateDays:selection.maxLateDays??null,allowDemandMerge:selection.allowDemandMerge===true,allowShiftBackfill:shiftBackfillEnabled(selection)};
}
