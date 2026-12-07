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
}
export function startSubscriptionReminders(){let running=false;const tick=async()=>{if(running)return;running=true;try{await checkSubscriptionReminders();}catch(e){console.warn('Subscription reminder check failed:',e.message);}finally{running=false;}};void tick();setInterval(tick,15*60000).unref();}
