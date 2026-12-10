import mongoose from 'mongoose';
const schema = new mongoose.Schema({email:{type:String,unique:true,required:true},token:{type:String,required:true,select:false},renewalScanVersion:Number,lastSynced:Date,lastError:String,leaseUntil:Date,leaseOwner:String,nextSyncAt:Date,retryCount:Number,needsAuthorization:Boolean,requestedAt:Date,rescanRequested:Boolean,scan:{type:mongoose.Schema.Types.Mixed,default:undefined}},{timestamps:true});
export default mongoose.model('GmailAccount',schema);
