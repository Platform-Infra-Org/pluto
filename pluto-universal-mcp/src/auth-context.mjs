/** Strictly request-scoped Backstage user token; never persisted or logged. */
import {AsyncLocalStorage} from 'node:async_hooks';
export const userRequestContext=new AsyncLocalStorage();
export function requireUserToken(){
  const token=userRequestContext.getStore()?.token;
  if(typeof token!=='string'||!token)throw new Error('Authenticated user required');
  return token;
}
