import mongoose from 'mongoose';
const schema=new mongoose.Schema({email:String,purchasingEmail:String,forwarded:Boolean,originalReceivedAt:Date,messageId:String,name:String,subject:String,plan:String,billingMonths:Number,invoiceNumber:String,invoiceTotal:Number,invoiceCurrency:String,lineItems:[{_id:false,plan:String,billingMonths:Number,periodStart:Date,periodEnd:Date,amount:Number,currency:String}],periodStart:Date,periodEnd:Date,receivedAt:Date,paymentDate:Date,renewalDate:Date,renewalSource:String,cycleSource:String,paidReceipt:Boolean,amount:Number,currency:String,cycle:String,decision:{type:String,enum:['pending','reviewed','dismissed'],default:'pending'}},{timestamps:true});
schema.index({email:1,messageId:1},{unique:true});
export default mongoose.model('GmailDetection',schema);
