import "server-only";
import {createServerClient,parseCookieHeader,serializeCookieHeader} from "@supabase/ssr";
import {defaultLocale,isAppLocale,localeCookie,negotiateLocale,type AppLocale} from "@/i18n/locales";

/** A request-scoped browser session; no shared mutable cookie jar or privileged
 * service-role identity. Supabase owns cookie encoding, chunking and refresh. */
export function createConsentContext(req:Request){
  const cookies=new Map<string,string>();
  for(const {name,value} of parseCookieHeader(req.headers.get("cookie")??"")){
    if(typeof value==="string")cookies.set(name,value);
  }
  const outgoing:string[]=[];
  const db=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    cookies:{
      getAll:()=>Array.from(cookies,([name,value])=>({name,value})),
      setAll(values){
        for(const {name,value,options} of values){
          cookies.set(name,value);
          outgoing.push(serializeCookieHeader(name,value,options));
        }
      },
    },
  });
  return {
    db,
    cookie:(name:string)=>cookies.get(name),
    async locale():Promise<AppLocale>{
      const saved=cookies.get(localeCookie);
      const hinted=isAppLocale(saved)?saved:negotiateLocale(req.headers.get("accept-language"));
      try{
        const {data:{user}}=await db.auth.getUser();
        if(!user)return hinted;
        const {data}=await db.from("teachers").select("preferred_locale").eq("id",user.id).maybeSingle();
        return isAppLocale(data?.preferred_locale)?data.preferred_locale:defaultLocale;
      }catch{return hinted;}
    },
    finish(response:Response){
      for(const cookie of outgoing)response.headers.append("Set-Cookie",cookie);
      return response;
    },
  };
}
