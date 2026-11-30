// Recorded in each new day-model result; old results keep their original rules.
export const DAY_WAIT_CONTRACT='day-zero-wait-4h-v1';
export const dayMaxWaitMinutes=value=>Number(value)===0?240:Number(value)*1440;
export const hasDayWaitContract=plan=>plan?.waitingContract===DAY_WAIT_CONTRACT;
