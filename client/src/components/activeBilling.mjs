import {dateOnly, daysUntil, indiaToday} from './renewalCandidates.mjs';
export const statusTabs=[['all','All'],['active','Active'],['expiring','Expiring soon'],['due','Due today'],['expired','Expired'],['history','Inactive']];
export function renewalState(row,today=indiaToday()){
 if(row.status==='Expired')return 'expired';
 if(row.status!=='Active')return 'history';
 if(row.billingType==='Usage-based'||row.cycle==='Lifetime')return 'active';
 const date=dateOnly(row.renewalDate);
 if(!date)return 'review';
 const days=daysUntil(date,today);
 return !Number.isFinite(days)?'review':days<0?'expired':days===0?'due':days<=5?'expiring':'active';
}

// Active is a membership view, not only the green status badge: memberships that
// are approaching renewal or due today are still current until their date passes.
export const defaultSubscriptionTab = 'active';
export function matchesSubscriptionTab(row, tab, today=indiaToday()) {
 const state=renewalState(row,today);
 return tab==='all'||(tab==='active'?['active','expiring','due'].includes(state):state===tab);
}
export const purchaseDateRanges = [['','All dates'],['3','Last 3 months'],['6','Last 6 months'],['custom','Custom range']];
export function matchesPurchaseDate(value, filters, today=indiaToday()) {
 if(!filters.range)return true;
 const date=dateOnly(value);
 if(!date)return false;
 if(filters.range==='custom')return (!filters.from||date>=filters.from)&&(!filters.to||date<=filters.to)&&(!filters.from||!filters.to||filters.from<=filters.to);
 const months=Number(filters.range);
 if(![3,6].includes(months)||!dateOnly(today))return false;
 // Calendar months, clamped to the last day of the target month.
 const start=new Date(today+'T00:00:00Z'), day=start.getUTCDate();
 start.setUTCDate(1);
 start.setUTCMonth(start.getUTCMonth()-months);
 const last=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();
 start.setUTCDate(Math.min(day,last));
 return date>=start.toISOString().slice(0,10)&&date<=today;
}
