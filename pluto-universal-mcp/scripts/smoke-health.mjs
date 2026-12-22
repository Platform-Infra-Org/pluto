/** Safe local/deployed probe: no token or secret expected here. */
const base=process.env.MCP_HEALTH_URL||'http://127.0.0.1:3100';
for(const path of ['/healthz','/readyz']){
  const res=await fetch(new URL(path,base),{redirect:'error',signal:AbortSignal.timeout(4000)});
  if(res.status!==200){console.error(`FAIL ${path}: HTTP ${res.status}`);process.exitCode=1;}
  else console.log(`PASS ${path}: HTTP 200`);
}
