import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {assignmentBatch,assignedName} from '../src/services/departmentAssignmentInput.js';
test('accepts individual serial numbers and multiple N/A values',()=>{
 assert.deepEqual(assignmentBatch({quantity:'3',serialNumbers:'["ABC","N/A","na"]'}),{quantity:3,serials:['ABC','N/A','N/A']});
 assert.deepEqual(assignmentBatch({serialNumber:'legacy'}),{quantity:1,serials:['legacy']});
});
test('rejects invalid quantity, duplicate serials, count mismatch and blank serial',()=>{
 for(const body of [{quantity:0},{quantity:101},{quantity:1.1},{quantity:2,serialNumbers:['abc','ABC']},{quantity:2,serialNumbers:['abc']},{quantity:1,serialNumbers:['']},{quantity:2,serialNumbers:'not json'}])
  assert.throws(()=>assignmentBatch(body),{status:400});
});
test('custom name and inventory fallback',()=>{
 assert.equal(assignedName(' Meeting room mouse '),'Meeting room mouse');
 assert.equal(assignedName(undefined,'Mouse'),'Mouse');
 assert.throws(()=>assignedName(' '),{status:400});
});
test('multipart binary upload stores a file and cleans up failed writes; rejects base64 and fake images',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'aspire-dept-photo-'));
 process.env.UPLOAD_DIR=root;
 const {departmentPhoto,withDepartmentPhoto}=await import('../src/middleware/departmentUpload.js');
 const app=express();app.use(express.json());
 app.post('/',departmentPhoto,async(req,res,next)=>{
  try{const photo=await withDepartmentPhoto(req,'department-assignments',async url=>{if(req.body.fail==='yes')throw Object.assign(new Error('fail'),{status:409});return url;});res.json({photo,quantity:req.body.quantity});}
  catch(e){next(e);}
 });
 app.use((err,req,res,next)=>res.status(err.status||500).json({message:err.message}));
 const server=app.listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port;
 // Valid PNG signature; upload currently validates file type signature, not pixels.
 const pixels=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
 const payload=(bytes,fail=false)=>{const f=new FormData();f.append('quantity','2');f.append('photo',new Blob([bytes],{type:'image/png'}),'test.png');if(fail)f.append('fail','yes');return f;};
 try{
  const result=await fetch(url,{method:'POST',body:payload(pixels)});
  assert.equal(result.status,200);
  const data=await result.json();assert.equal(data.quantity,'2');assert.ok(data.photo.startsWith('/uploads/department-assignments/'));
  assert.deepEqual(await fs.readFile(path.join(root,'department-assignments',path.basename(data.photo))),pixels);
  const fail=await fetch(url,{method:'POST',body:payload(pixels,true)});assert.equal(fail.status,409);
  assert.equal((await fs.readdir(path.join(root,'department-assignments'))).length,1);
  const fake=await fetch(url,{method:'POST',body:payload(Buffer.from('not image'))});assert.equal(fake.status,400);
  const b64=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({photo:'data:image/png;base64,AAAA'})});assert.equal(b64.status,400);
 }finally{await new Promise(r=>server.close(r));await fs.rm(root,{recursive:true,force:true});}
});
