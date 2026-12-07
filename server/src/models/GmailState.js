import mongoose from 'mongoose';
const schema=new mongoose.Schema({digest:{type:String,unique:true},userId:String,expiresAt:{type:Date,expires:0}});
export default mongoose.model('GmailState',schema);
