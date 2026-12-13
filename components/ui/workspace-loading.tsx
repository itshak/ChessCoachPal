"use client";
import {useTranslations} from "next-intl";
import {usePathname} from "next/navigation";
import "./workspace-layout.css";

type Route="dashboard"|"schedule"|"students"|"coaching"|"learning"|"contacts"|"events"|"billing"|"reports"|"settings"|"account"|"ai-connections"|"help";
const keys={dashboard:"home",schedule:"calendar",students:"students",coaching:"lessons",learning:"learning",contacts:"contacts",events:"events",billing:"billing",reports:"reports",settings:"settings",account:"account","ai-connections":"connections",help:"help"} as const;
export function WorkspaceLoading({route,title}:{route?:Route;title?:string}){
 const nav=useTranslations("nav"),common=useTranslations("common");
 const path=usePathname()?.split("/")[1] as Route|undefined;
 const key=route??path??"dashboard";
 const heading=title??nav(keys[key]??"home");
 const layout=key==="schedule"?"calendar":key==="dashboard"||key==="students"||key==="learning"?"master":key==="account"||key==="settings"?"form":"list";
 return <div data-workspace-loading="true" data-route-shell={key} className="ccp-loading-shell" aria-busy="true">
  <header className="ccp-page-heading"><h1>{heading}</h1></header>
  <span role="status" className="sr-only">{common("loading")}</span>
  <div className="ccp-loading-grid" data-layout={layout} aria-hidden="true">
   <div className="ccp-loading-primary">
    {layout==="calendar"?<><div className="ccp-loading-toolbar"/><div className="ccp-loading-calendar">{Array.from({length:7},(_,i)=><div key={i}/>)}</div></>:
      <>{Array.from({length:layout==="form"?3:6},(_,i)=><div key={i} className="ccp-loading-row"><span/><span/></div>)}</>}
   </div>
   {layout==="master"&&<div className="ccp-loading-inspector"><span/><span/><span/></div>}
  </div>
 </div>;
}
