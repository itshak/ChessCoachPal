import {NextRequest,NextResponse} from "next/server";
import {createServiceClient} from "@/lib/supabase/server";
import {addDays,toLocalDateString} from "@/lib/schedule";
import {CalendarFeedUnavailable,feedProjection,mergeFeedLessons} from "@/lib/server/calendar-feed-projection";
import {lessonEvent,icsResponse,icsFilename} from "@/lib/calendar-feed";
import {resolvePortalContext,portalCalendarForContext} from "@/lib/server/portal-scope-service";
import {rejectIfTokenLookupsBlocked,recordTokenLookupFailure}
  from "@/lib/server/token-guard";
export const dynamic="force-dynamic";
/**
 * The URL may resemble a previous portal link, but ONLY a new explicit scoped
 * grant authorizes it. Broad old household tokens always return 404.
 */
export async function GET(req:NextRequest,{params}:{params:Promise<{token:string}>}){
  const blocked=rejectIfTokenLookupsBlocked(req);
  if(blocked)return blocked;
  const {token}=await params,db=createServiceClient();
  const ctx=await resolvePortalContext(db,token);
  if(!ctx||!ctx.grant.permissions.has("calendar")){
    recordTokenLookupFailure(req);
    return NextResponse.json({error:"Not found"},{status:404,
      headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  }
  const today=toLocalDateString(new Date(),ctx.workplace.timezone);
  const from=addDays(today,-7),to=addDays(today,84);
  let projected;
  try{projected=await feedProjection(db,token,true,from,to);}
  catch(error){
    // Scope can change after the first authorization but before the
    // service-only projection. Do not disclose that a grant existed.
    const denied=error instanceof CalendarFeedUnavailable&&error.denied;
    return NextResponse.json({error:denied?"Not found":"Calendar unavailable"},{status:denied?404:503,
      headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  }
  const rows=await portalCalendarForContext(db,ctx,from,to);
  const current=await resolvePortalContext(db,token);
  if(!current||current.grant.id!==ctx.grant.id||!current.grant.permissions.has("calendar"))
    return NextResponse.json({error:"Not found"},{status:404,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  const events=mergeFeedLessons(projected,rows).map(l=>lessonEvent(l,ctx.workplace.name,"Chess lesson"));
  const response=icsResponse(events,icsFilename(ctx.student.name));
  response.headers.set("Cache-Control","no-store, private");
  response.headers.set("Referrer-Policy","no-referrer");
  return response;
}
