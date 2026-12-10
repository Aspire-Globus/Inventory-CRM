export function classifyGmailError(error,stage='sync'){
  const data=error?.response?.data;
  const code=typeof data?.error==='string'?data.error:'';
  const subtype=data?.error_subtype;
  const status=Number(error?.response?.status||error?.status||error?.code);
  const reasons=safeGmailDiagnostic(error).reasons;
  const rate=status===429||reasons.some(x=>['rateLimitExceeded','userRateLimitExceeded','quotaExceeded','dailyLimitExceeded','dailyLimitExceededUnreg','RATE_LIMIT_EXCEEDED','USER_RATE_LIMIT_EXCEEDED','QUOTA_EXCEEDED','RESOURCE_EXHAUSTED'].includes(x));
  if(stage==='decrypt')return {code:'token_decryption',message:'Stored Gmail token could not be decrypted. Check the original encryption key; do not disconnect.',retry:false};
  if(stage==='config')return {code:'configuration',message:'Gmail OAuth or encryption configuration is missing or invalid.',retry:false};
  if(code==='invalid_grant'&&subtype==='invalid_rapt')return {code:'invalid_rapt',message:'Google Workspace requires renewed authorization (invalid_rapt). Check your administrator session policy.',retry:false};
  if(code==='invalid_grant')return {code:'invalid_grant',message:'Google rejected the refresh token (invalid_grant). Reauthorize this account using Connect Gmail.',retry:false};
  if(code==='invalid_client'||code==='unauthorized_client')return {code:'invalid_client',message:'Google rejected the OAuth client. Check the deployed client ID and secret.',retry:false};
  if(rate)return {code:'rate_limit',message:'Google API quota or rate limit reached. Automatic sync will retry.',retry:true};
  if(status===401)return {code:'unauthorized',message:'Google returned HTTP 401 after token refresh. Check account authorization.',retry:false};
  if(status===403)return {code:'forbidden',message:'Google denied Gmail access (HTTP 403). Check Gmail API permissions and Workspace policies.',retry:false};
  if(status>=500&&status<=599||['ETIMEDOUT','ECONNRESET','EAI_AGAIN','ENOTFOUND','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT'].includes(error?.code))return {code:'temporary',message:'Temporary Gmail service or network error. Automatic sync will retry.',retry:true};
  return {code:'sync_error',message:'Billing sync failed unexpectedly. Check the server runtime log for the safe diagnostic code.',retry:false};
}
export async function retryGmail(fn){
  for(let attempt=0;;attempt++){
    try{return await fn();}
    catch(e){if(attempt>=2||!classifyGmailError(e).retry||classifyGmailError(e).code==='rate_limit'||retryAfterMs(e)>5000)throw e;await new Promise(r=>setTimeout(r,1000*2**attempt));}
  }
}

// Never log raw Gaxios errors, URLs, headers, tokens or email content.
export function safeGmailDiagnostic(e){
 const d=e?.response?.data;const n=Number(e?.response?.status||e?.status||e?.code);
 const known=new Set(['rateLimitExceeded','userRateLimitExceeded','quotaExceeded','dailyLimitExceeded','dailyLimitExceededUnreg','backendError','forbidden','authError','insufficientPermissions','notFound','invalidArgument','invalid_grant','invalid_client','invalid_rapt','unauthorized_client','RESOURCE_EXHAUSTED','RATE_LIMIT_EXCEEDED','USER_RATE_LIMIT_EXCEEDED','QUOTA_EXCEEDED','PERMISSION_DENIED','UNAUTHENTICATED']);
 const array=v=>Array.isArray(v)?v:[];
 const reasons=[...array(d?.error?.errors),...array(d?.error?.details)].map(x=>x?.reason).concat([d?.error?.status,typeof d?.error==='string'?d.error:null,d?.error_subtype]).filter(x=>known.has(x));
 return {status:Number.isInteger(n)&&n>=100&&n<=599?n:null,reasons:[...new Set(reasons)],retryAfterSeconds:Math.ceil(retryAfterMs(e)/1000)};
}
export function retryAfterMs(e,now=Date.now()){
 const headers=e?.response?.headers;const v=headers?.get?.('retry-after')??headers?.['retry-after']??headers?.['Retry-After'];
 let delay=0;
 if(v!=null){const n=Number(v);delay=Number.isFinite(n)?n*1000:(Date.parse(v)-now||0);}
 // Some Gmail 429 responses report the retry instant in the message instead of a header.
 // Extract only an ISO timestamp, never log the message itself.
 const message=e?.response?.data?.error?.message;
 if(typeof message==='string'){
   const match=message.match(/retry after\s+(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)/i);
   if(match)delay=Math.max(delay,Date.parse(match[1])-now||0);
 }
 return Number.isFinite(delay)?Math.max(0,Math.min(delay,365*86400000)):0;
}
