// Dry-run by default. Only --apply deletes the retired Gmail integration's data.
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
dotenv.config({path:fileURLToPath(new URL('../../../.env',import.meta.url))});
dotenv.config({path:fileURLToPath(new URL('../../.env',import.meta.url))});
const apply=process.argv.includes('--apply');
if(!process.env.MONGODB_URI) {
 console.error('MONGODB_URI is missing. Configure the intended database first.');
 process.exit(1);
}
const targets=[
 ['gmailaccounts',{}],
 ['gmaildetections',{}],
 ['gmailstates',{}],
 ['notifications',{action:'subscription_renewal',entity:'Subscription','meta.estimated':true}]
];
try {
 await mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000,family:4});
 const db=mongoose.connection.db;
 console.log('Database:',db.databaseName);
 const names=new Set((await db.listCollections({},{nameOnly:true}).toArray()).map(r=>r.name));
 for (const [name,filter] of targets) {
   if(!names.has(name)){console.log(name+': absent');continue;}
   const collection=db.collection(name);
   const count=await collection.countDocuments(filter);
   console.log(name+': '+count+' matching records');
   if(apply)console.log('Deleted:',(await collection.deleteMany(filter)).deletedCount);
 }
 console.log(apply?'Billing-email data cleanup finished.':'Dry-run only. No records deleted. Back up the database and use --apply to confirm deletion.');
 console.log('Saved subscriptions, inventory, employees, and actual Gmail messages are not modified.');
} catch(e) {
 console.error('Cleanup failed:',e.name||'Error');
 process.exitCode=1;
} finally {await mongoose.disconnect();}
