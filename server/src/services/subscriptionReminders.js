import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Subscription from '../models/Subscription.js';
import Notification from '../models/Notification.js';
import GmailDetection from '../models/GmailDetection.js';
import { latestPaidRows } from './billingAlertRows.mjs';
import { renewalCandidates, daysUntil, indiaToday, dateOnly } from './renewalCandidates.mjs';
export function daysRemaining(date,now=new Date()){return daysUntil(date,indiaToday(now));}
export async function checkSubscriptionReminders(now=new Date()){
  const allowed=(process.env.GMAIL_ALLOWED_EMAILS||process.env.GMAIL_ALLOWED_EMAIL||'developer@aspireglobus.com').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
  const [saved,evidence]=await Promise.all([
    Subscription.find({}).select('name plan accountEmail status cycle renewalDate').lean(),
    GmailDetection.find({email:{$in:allowed},decision:{$in:['pending','reviewed']}}).select('email purchasingEmail forwarded originalReceivedAt messageId invoiceNumber name plan subject paidReceipt receivedAt renewalDate renewalSource periodEnd periodStart paymentDate cycle cycleSource billingMonths amount currency subscriptionId').lean()
  ]);
  const alerts=renewalCandidates(saved,evidence,latestPaidRows,indiaToday(now));
  for(const r of alerts){
    if(r.days<1)continue; // Daily reminders on days 5, 4, 3, 2, 1.
    const date=r.alertDate, remaining=r.days;
    // Retain existing deterministic IDs to avoid duplicating prior reminders.
    const key=r.verified?`subscription-renewal:${r._id}:${date}:${remaining}`:`gmail-renewal:${r.alertKey}:${date}:${remaining}`;
    const id=new mongoose.Types.ObjectId(crypto.createHash('sha256').update(key).digest('hex').slice(0,24));
    const name=r.verified?r.name:'Email-based membership';
    const message=r.verified?`${name} renews in ${remaining} ${remaining===1?'day':'days'} (${date}).`:`A billing-email membership may renew in ${remaining} ${remaining===1?'day':'days'} (${date}). Verify the renewal date in Subscriptions.`;
    try {
      await Notification.updateOne({_id:id},{$setOnInsert:{action:'subscription_renewal',entity:'Subscription',...(r.verified?{entityId:r._id}:{}),entityName:name,message,actor:{name:'System',role:'System'},meta:{link:'/subscriptions',renewalDate:date,daysRemaining:remaining,estimated:!r.verified},readBy:[],createdAt:now,updatedAt:now}},{upsert:true,timestamps:false});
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
