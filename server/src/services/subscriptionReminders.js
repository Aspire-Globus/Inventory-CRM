import GmailDetection from '../models/GmailDetection.js';
import { latestPaidRows } from './billingAlertRows.mjs';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Subscription from '../models/Subscription.js';
import Notification from '../models/Notification.js';
const day = 86400000;
export function daysRemaining(date, now=new Date()) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return Math.round((Date.parse(new Date(date).toISOString().slice(0,10))-Date.parse(`${p.year}-${p.month}-${p.day}`))/day);
}
export async function checkSubscriptionReminders(){
  const now=new Date();
  const rows=await Subscription.find({status:'Active',cycle:{$ne:'Lifetime'},renewalDate:{$gte:new Date(now.getTime()-day),$lte:new Date(now.getTime()+6*day)}}).select('name renewalDate').lean();
  for(const s of rows){
    const remaining=daysRemaining(s.renewalDate,now);if(remaining<1||remaining>5)continue;
    const date=new Date(s.renewalDate).toISOString().slice(0,10);
    const id=new mongoose.Types.ObjectId(crypto.createHash('sha256').update(`subscription-renewal:${s._id}:${date}:${remaining}`).digest('hex').slice(0,24));
    await Notification.updateOne({_id:id},{$setOnInsert:{action:'subscription_renewal',entity:'Subscription',entityId:s._id,entityName:s.name,message:`${s.name} renews in ${remaining} ${remaining===1?'day':'days'} (${date}).`,actor:{name:'System',role:'System'},meta:{link:'/subscriptions',renewalDate:date,daysRemaining:remaining},readBy:[],createdAt:now,updatedAt:now}},{upsert:true,timestamps:false}).catch(e=>{if(e.code!==11000)throw e;});
  }
  // Email-based reminders, including memberships not manually saved. Never include mailbox contents.
  const allowed=(process.env.GMAIL_ALLOWED_EMAILS||process.env.GMAIL_ALLOWED_EMAIL||'developer@aspireglobus.com').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
  const saved=await Subscription.find({}).select('name plan accountEmail').lean();
  const membershipKey=(r,email)=>[email,r.name,r.plan||''].map(v=>String(v||'').trim().toLowerCase()).join('|');
  const savedKeys=new Set(saved.map(r=>membershipKey(r,r.accountEmail)));
  const evidence=await GmailDetection.find({email:{$in:allowed},decision:{$in:['pending','reviewed']}}).select('email name plan subject paidReceipt receivedAt renewalDate periodEnd cycle').lean();
  for(const r of latestPaidRows(evidence)){
    if(savedKeys.has(membershipKey(r,r.email))||r.cycle==='Lifetime')continue;
    const renewal=r.renewalDate||r.periodEnd;if(!renewal||!Number.isFinite(new Date(renewal).getTime()))continue;
    const remaining=daysRemaining(renewal,now);if(remaining<1||remaining>5)continue;
    const date=new Date(renewal).toISOString().slice(0,10);
    const id=new mongoose.Types.ObjectId(crypto.createHash('sha256').update(`gmail-renewal:${membershipKey(r,r.email)}:${date}:${remaining}`).digest('hex').slice(0,24));
    await Notification.updateOne({_id:id},{$setOnInsert:{action:'subscription_renewal',entity:'Subscription',entityName:'Email-based membership',message:`A billing-email membership may renew in ${remaining} ${remaining===1?'day':'days'} (${date}). An administrator should verify its renewal date.`,actor:{name:'System',role:'System'},meta:{link:'/subscriptions',renewalDate:date,daysRemaining:remaining,estimated:true},readBy:[],createdAt:now,updatedAt:now}},{upsert:true,timestamps:false}).catch(e=>{if(e.code!==11000)throw e;});
  }

}
export function startSubscriptionReminders(){let running=false;const tick=async()=>{if(running)return;running=true;try{await checkSubscriptionReminders();}catch(e){console.warn('Subscription reminder check failed:',e.message);}finally{running=false;}};void tick();setInterval(tick,15*60000).unref();}
