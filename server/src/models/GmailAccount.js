import mongoose from 'mongoose';
const schema = new mongoose.Schema({email:{type:String,unique:true,required:true},token:{type:String,required:true,select:false},renewalScanVersion:Number,lastSynced:Date,lastError:String,leaseUntil:Date},{timestamps:true});
export default mongoose.model('GmailAccount',schema);
