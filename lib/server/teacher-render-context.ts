import "server-only";
import {cache} from "react";
import {createClient} from "@/lib/supabase/server";
import {teacherWorkplaceContextGet} from "@/lib/server/teacher-workplace-context";

/** React server-render lifetime only. Never a persistent or shared tenant cache. */
export const teacherRenderAuth=cache(async()=>{
 const db=await createClient();
 const {data:{user}}=await db.auth.getUser();
 return {db,user};
});

/** Layout, metadata and page readers share this exact RLS-scoped snapshot. */
export const teacherRenderWorkplaceContext=cache(async()=>{
 const {db,user}=await teacherRenderAuth();
 if(!user)throw new Error("Unauthorized teacher render");
 return teacherWorkplaceContextGet(db,user.id);
});
