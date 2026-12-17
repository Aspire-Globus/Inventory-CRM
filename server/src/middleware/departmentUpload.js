import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { UPLOAD_ROOT } from '../utils/urls.js';
import { HttpError } from '../utils/http.js';
const allowed={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'};
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1,fields:20,fieldSize:64*1024,parts:22},fileFilter:(_req,file,cb)=>allowed[file.mimetype]?cb(null,true):cb(new HttpError(400,'Use a JPEG, PNG or WebP image'))}).single('photo');
export function validPhoto(file) {
  const b=file?.buffer;
  if(!Buffer.isBuffer(b))return false;
  switch(file.mimetype){
    case 'image/jpeg': return b.length>3&&b[0]===255&&b[1]===216&&b[2]===255;
    case 'image/png': return b.length>8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    case 'image/webp':return b.length>12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
    default:return false;
  }
}
export function departmentPhoto(req,res,next) {
  const done=err=>{
    if(err)return next(err instanceof multer.MulterError?new HttpError(400,err.code==='LIMIT_FILE_SIZE'?'Image is too large (max 5 MB)':'Invalid image upload'):err);
    if(req.file&&!validPhoto(req.file))return next(new HttpError(400,'File content does not match a supported image'));
    if(req.body?.photo)return next(new HttpError(400,'Send image files as multipart FormData, not text or Base64'));
    next();
  };
  if(req.is('multipart/form-data'))upload(req,res,done);else done();
}
// Write once before the database transaction, then remove the new file if assignment fails.
// The same batch photo may be referenced by several units/history records.
export async function withDepartmentPhoto(req,folder,fn) {
  if(!req.file)return fn('');
  const dir=path.join(UPLOAD_ROOT,folder);
  await fs.mkdir(dir,{recursive:true});
  const name=crypto.randomUUID()+allowed[req.file.mimetype];
  const absolute=path.join(dir,name);
  await fs.writeFile(absolute,req.file.buffer,{flag:'wx'});
  try{return await fn('/uploads/'+folder+'/'+name);}
  catch(err){await fs.unlink(absolute).catch(()=>{});throw err;}
}
