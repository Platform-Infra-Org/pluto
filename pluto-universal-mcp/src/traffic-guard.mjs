/** Process-local abuse controls. Global distributed throttling belongs at the gateway. */
import {createHash} from 'node:crypto';
export class TrafficGuard {
  constructor({perMinute=120,maxInflight=32,clock=()=>Date.now()}={}){
    this.perMinute=perMinute; this.maxInflight=maxInflight; this.clock=clock;
    this.buckets=new Map(); this.inflight=0;
  }
  consume(token){
    if(this.inflight>=this.maxInflight)return {ok:false,status:503};
    const key=createHash('sha256').update(token).digest('hex');
    const now=this.clock();
    if(this.buckets.size>20000)for(const [k,v] of this.buckets){if(v.reset<=now)this.buckets.delete(k);}
    if(this.buckets.size>22000)return {ok:false,status:503};
    const item=this.buckets.get(key);
    const bucket=(!item||item.reset<=now)?{count:0,reset:now+60000}:item;
    bucket.count++;this.buckets.set(key,bucket);
    if(bucket.count>this.perMinute)return {ok:false,status:429};
    this.inflight++;
    return {ok:true,done:()=>{this.inflight=Math.max(0,this.inflight-1);}};
  }
}
