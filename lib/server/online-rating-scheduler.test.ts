import {afterEach,expect,it,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ratingScheduler} from "./online-rating-scheduler";

afterEach(()=>{vi.useRealTimers();});
it("serializes starts, bounds recovery and resumes with the live provider grant",async()=>{
 vi.useFakeTimers();
 let allowed=true;
 const rpc=vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({data:{status:"paused"}});
 const schedule=ratingScheduler({
  db:{rpc} as unknown as SupabaseClient,transport:vi.fn(),enabled:()=>true,
  providerEnabled:key=>key==="lichess"&&allowed,
 });
 expect(rpc).not.toHaveBeenCalled();
 schedule.start();schedule.start();
 await vi.advanceTimersByTimeAsync(119999);
 expect(rpc).toHaveBeenCalledTimes(1);
 expect(rpc).toHaveBeenCalledWith("ccp_online_rating_enqueue_due",{p_provider:"lichess",p_limit:8});
 await vi.advanceTimersByTimeAsync(1);
 expect(rpc).toHaveBeenCalledTimes(2);
 allowed=false;
 await vi.advanceTimersByTimeAsync(60000);
 expect(rpc).toHaveBeenCalledTimes(2);
 schedule.stop();allowed=true;
 await vi.advanceTimersByTimeAsync(900000);
 expect(rpc).toHaveBeenCalledTimes(2);
 schedule.start();
 await vi.advanceTimersByTimeAsync(0);
 expect(rpc).toHaveBeenCalledTimes(3);
 schedule.stop();
 expect(vi.getTimerCount()).toBe(0);
});
