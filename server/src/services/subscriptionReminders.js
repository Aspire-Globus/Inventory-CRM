import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Subscription from '../models/Subscription.js';
import Notification from '../models/Notification.js';
import { renewalCandidates, daysUntil, indiaToday } from './renewalCandidates.mjs';
export function daysRemaining(date,now=new Date()){return daysUntil(date,indiaToday(now));}
export async function checkSubscriptionReminders(now=new Date()){
  const saved=await Subscription.find({status:'Active'}).select('name plan accountEmail status cycle renewalDate billingType').lean();
  const alerts=renewalCandidates(saved,indiaToday(now));
  for(const r of alerts){
    if(r.days<1)continue; // Daily reminders on days 5, 4, 3, 2, 1.
    const date=r.alertDate, remaining=r.days;
    // Retain existing deterministic IDs to avoid duplicating prior reminders.
    const key=`subscription-renewal:${r._id}:${date}:${remaining}`;
    const id=new mongoose.Types.ObjectId(crypto.createHash('sha256').update(key).digest('hex').slice(0,24));
    const name=r.name;
    const message=`${name} renews in ${remaining} ${remaining===1?'day':'days'} (${date}).`;
    try {
      await Notification.updateOne({_id:id},{$setOnInsert:{action:'subscription_renewal',entity:'Subscription',entityId:r._id,entityName:name,message,actor:{name:'System',role:'System'},meta:{link:'/subscriptions',renewalDate:date,daysRemaining:remaining,estimated:false},readBy:[],createdAt:now,updatedAt:now}},{upsert:true,timestamps:false});
    } catch(e){if(e.code!==11000)throw e;}
  }
  return alerts.filter(r=>r.days>0).length;
}
let started=false;
export function startSubscriptionReminders(){
  if(started)return;started=true;let running=false;
  const tick=async()=>{if(running)return;running=true;try{await checkSubscriptionReminders();}catch(e){console.warn('Subscription reminder check failed:',e.message);}finally{running=false;}};
  void tick();setInterval(tick,15*60000).unref();
}
