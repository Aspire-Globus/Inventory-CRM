import dotenv from 'dotenv';
import mongoose from 'mongoose';
import GmailDetection from '../models/GmailDetection.js';
import GmailAccount from '../models/GmailAccount.js';
dotenv.config();
const email='samiksha12042000@gmail.com';
if(!process.env.MONGODB_URI)throw Error('MONGODB_URI missing');
await mongoose.connect(process.env.MONGODB_URI);
try {
 if(await GmailAccount.exists({email}))throw Error('Disconnect personal Gmail in the app first.');
 const count=await GmailDetection.countDocuments({email});
 console.log('Personal imported detections:',count);
 if(process.argv.includes('--apply'))console.log('Removed:',(await GmailDetection.deleteMany({email})).deletedCount);
 else console.log('Dry run only. Use --apply after backup.');
}finally{await mongoose.disconnect();}
