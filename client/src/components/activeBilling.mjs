import {dateOnly, daysUntil, indiaToday} from './renewalCandidates.mjs';
export const statusTabs=[['all','All'],['active','Active'],['expiring','Expiring soon'],['due','Due today'],['expired','Expired'],['history','Inactive']];
export function renewalState(row,today=indiaToday()){
 if(row.status==='Expired')return 'expired';
 if(row.status!=='Active')return 'history';
 if(row.cycle==='Lifetime')return 'active';
 const date=dateOnly(row.renewalDate);
 if(!date)return 'review';
 const days=daysUntil(date,today);
 return !Number.isFinite(days)?'review':days<0?'expired':days===0?'due':days<=5?'expiring':'active';
}
