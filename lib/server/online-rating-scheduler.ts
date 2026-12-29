import "server-only";
import {runOnlineRatingBatch} from "./online-rating-batch";

type Dependencies=Parameters<typeof runOnlineRatingBatch>[1];
const limits={lichess:{enqueue:8,work:2},chesscom:{enqueue:8,work:2}};

/** Construct once per operator-owned runtime. No timer on import. Postgres
 * retains due dates, provider budgets and leases across process restarts. */
export function ratingScheduler(deps:Dependencies){
 let timer:ReturnType<typeof setTimeout>|undefined;
 let running=false;
 let active=false;
 let failures=0;
 const enabled=()=>active&&deps.enabled?.()===true;
 async function tick(){
  if(!active||running)return;
  running=true;
  try{
   const result=await runOnlineRatingBatch(limits,{...deps,enabled});
   failures=result.unavailable>0?Math.min(5,failures+1):0;
  }catch{
   failures=Math.min(5,failures+1);
  }finally{
   running=false;
   if(active)timer=setTimeout(tick,60_000*2**failures);
  }
 }
 return {
  start(){
   if(active)return;
   active=true;
   void tick();
  },
  stop(){
   active=false;
   clearTimeout(timer);
  },
 };
}
