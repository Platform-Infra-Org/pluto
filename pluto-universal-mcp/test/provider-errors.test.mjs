import test from 'node:test';
import assert from 'node:assert/strict';
import { formatProviderError } from '../src/provider-error.mjs';

test('404 shows provider explanation without displaying the API key',async()=>{
  const token = 'sk-or-v1-supersecretproviderkey';
  const response = new Response(JSON.stringify({error:{code:404,message:`No endpoints found supporting tools. Token ${token}`}}), {status:404,headers:{'content-type':'application/json'}});
  const msg = await formatProviderError(response, token);
  assert.match(msg,/404/);
  assert.match(msg,/No endpoints found supporting tools/);
  assert.doesNotMatch(msg,/supersecretproviderkey/);
});
test('non-JSON error body is not printed',async()=>{
  const msg = await formatProviderError(new Response('<html>private internal response</html>', {status:404}), 'key');
  assert.match(msg,/Qwen API HTTP 404/);
  assert.doesNotMatch(msg,/private internal/);
});
test('long provider errors are truncated',async()=>{
  const msg=await formatProviderError(new Response(JSON.stringify({error:{message:'A'.repeat(9000)}}),{status:400}),'secret');
  assert(msg.length<650);
});
