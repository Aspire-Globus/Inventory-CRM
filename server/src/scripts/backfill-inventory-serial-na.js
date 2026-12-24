// Preview by default. Run from server/. This only updates missing item serials.
// Stop all writers and take a verified database backup before --apply.
import 'dotenv/config';
import mongoose from 'mongoose';

const OLD='unique_inventory_serial';
const NEXT='unique_inventory_serial_real_v2';
const indexOptions={
  name:NEXT, unique:true, collation:{locale:'en',strength:2},
  partialFilterExpression:{serialNumber:{$type:'string'},$or:[
    {serialNumber:{$lt:'N/A'}},{serialNumber:{$gt:'N/A'}}
  ]}
};
const simple={collation:{locale:'simple'}};
const needsNA={$and:[
  {$or:[{serialNumber:null},{serialNumber:{$regex:/^\s*(?:N\/?A|-|—)?\s*$/i}}]},
  {serialNumber:{$ne:'N/A'}}
]};
const args=new Set(process.argv.slice(2));
const apply=args.has('--apply');

async function main(){
  if([...args].some(a=>!['--apply','--confirm-backup-and-maintenance'].includes(a)))
    throw Error('Unknown command option');
  if(apply&&!args.has('--confirm-backup-and-maintenance'))
    throw Error('Apply requires a verified backup and all application writers stopped.');
  if(!process.env.MONGODB_URI) throw Error('MONGODB_URI missing. Run from server/.');
  await mongoose.connect(process.env.MONGODB_URI,{autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:10000});
  const c=mongoose.connection.db.collection('items');
  const indexes=await c.indexes();
  const serialOnly=i=>Object.keys(i.key).length===1&&i.key.serialNumber===1;
  const unknown=indexes.filter(i=>i.unique&&serialOnly(i)&&![OLD,NEXT].includes(i.name));
  const old=indexes.find(i=>i.name===OLD);
  if(old&&(!old.unique||!serialOnly(old))) throw Error('Unexpected old index definition. No changes made.');
  const before=await c.countDocuments({});
  const missing=await c.countDocuments(needsNA,simple);
  const placeholders=await c.countDocuments({serialNumber:'N/A'},simple);
  const invalid=await c.countDocuments({serialNumber:{$exists:true,$ne:null,$not:{$type:'string'}}});
  console.log(JSON.stringify({mode:apply?'APPLY':'PREVIEW',totalRecords:before,missingSerials:missing,alreadyNA:placeholders,invalidSerialTypes:invalid,unknownUniqueIndexes:unknown.map(i=>i.name)},null,2));
  if(invalid||unknown.length) throw Error('Review required. No changes made.');
  if(!apply) return console.log('DRY RUN: no records or indexes changed.');
  // Build and verify replacement before dropping the old unique constraint.
  // The new unique index excludes only N/A; real serials stay protected.
  await c.createIndex({serialNumber:1},indexOptions);
  const next=(await c.indexes()).find(i=>i.name===NEXT);
  if(!next?.unique||!serialOnly(next)) throw Error('Replacement index not verified. Old index retained.');
  if(old) await c.dropIndex(OLD);
  const result=await c.updateMany(needsNA,{$set:{serialNumber:'N/A'}},simple);
  const after=await c.countDocuments({});
  const remaining=await c.countDocuments(needsNA,simple);
  if(after!==before||remaining!==0||result.matchedCount!==missing)
    throw Error('Verification failed. Stop and review before restarting the application.');
  console.log(JSON.stringify({totalRecords:after,updatedToNA:result.modifiedCount,remainingMissing:remaining,
    serialNA:await c.countDocuments({serialNumber:'N/A'},simple)},null,2));
  console.log('Completed. Real serials and inventory counts remain unchanged.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>mongoose.disconnect());
