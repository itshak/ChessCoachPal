import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {eraseNativeSeriesFixture} from "./native-series";

/** Give a scheduling test its own disposable calendar instead of the shared seed calendar. */
export const isolatedTeacherTest=test.extend<{isolatedTeacher:{email:string;password:string}}>({
  isolatedTeacher:async({},run)=>{
    const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
      auth:{persistSession:false,autoRefreshToken:false},
    });
    const email="isolated-calendar-"+randomUUID()+"@example.invalid";
    const password="SyntheticCalendar-123!";
    const identity=await db.auth.admin.createUser({email,password,email_confirm:true});
    expect(identity.error).toBeNull();
    const id=identity.data.user!.id;
    try{
      const profile=await db.from("teachers").insert({
        id,email,display_name:"Synthetic isolated calendar",
        preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString(),
      });
      expect(profile.error).toBeNull();
      await run({email,password});
    }finally{
      if(process.env.CCP_SUCCESSOR_BROWSER_TEST==="1"){
        const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
        expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
        await eraseNativeSeriesFixture(db,url,id,email,password);
      }else expect((await db.auth.admin.deleteUser(id)).error).toBeNull();
    }
  },
});
