export function classifyGmailError(error,stage='sync'){
  const data=error?.response?.data;
  const code=typeof data?.error==='string'?data.error:'';
  const subtype=data?.error_subtype;
  const status=Number(error?.response?.status||error?.status||error?.code);
  const reasons=Array.isArray(data?.error?.errors)?data.error.errors.map(x=>x.reason):[];
  const rate=status===429||reasons.some(x=>['rateLimitExceeded','userRateLimitExceeded','quotaExceeded','dailyLimitExceeded'].includes(x));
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
    catch(e){if(attempt>=2||!classifyGmailError(e).retry)throw e;await new Promise(r=>setTimeout(r,1000*2**attempt));}
  }
}
