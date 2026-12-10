import dotenv from 'dotenv';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runDueGmailSync } from './gmailService.js';
import { checkSubscriptionReminders } from './subscriptionReminders.js';
export async function runCron(){
 // Host-provided variables take priority. Fall back to existing project env files.
 dotenv.config({path:fileURLToPath(new URL('../../../.env',import.meta.url))});
 dotenv.config({path:fileURLToPath(new URL('../../.env',import.meta.url))});
 const owner=crypto.randomUUID();let locks;let acquired=false;
 try{
  if(!process.env.MONGODB_URI)throw new Error('missing database configuration');
  await mongoose.connect(process.env.MONGODB_URI,{maxPoolSize:4,serverSelectionTimeoutMS:15000,family:4});
  locks=mongoose.connection.collection('scheduler_locks');const now=new Date();
  try{const lock=await locks.findOneAndUpdate({_id:'gmail-renewal-cron',$or:[{until:{$lte:now}},{until:null}]},{$set:{owner,until:new Date(+now+25*60000)}},{upsert:true,returnDocument:'after'});acquired=lock?.owner===owner;}catch(e){if(e.code!==11000)throw e;}
  if(!acquired){console.log('[cron] previous job still running');return;}
  console.log('[cron] started');
  try{const n=await checkSubscriptionReminders();console.log('[cron] renewal candidates',n);}catch{console.error('[cron] reminder check failed');process.exitCode=1;}
  try{await runDueGmailSync();}catch{console.error('[cron] Gmail worker failed');process.exitCode=1;}
  try{await checkSubscriptionReminders();}catch{console.error('[cron] final reminder check failed');process.exitCode=1;}
  console.log('[cron] finished');
 }catch{console.error('[cron] startup failed; check MongoDB configuration and connection');process.exitCode=1;}
 finally{try{if(acquired)await locks.deleteOne({_id:'gmail-renewal-cron',owner});}finally{await mongoose.disconnect();}}
}
