"use client";
import {useSyncExternalStore,useRef,type ReactNode} from "react";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useTranslations} from "next-intl";
import "./workspace-layout.css";

type View={id:string;label:string;content:ReactNode;aliases?:string[];href?:string;icon?:string};
function subscribe(callback:()=>void){
 window.addEventListener("hashchange",callback);window.addEventListener("popstate",callback);
 return ()=>{window.removeEventListener("hashchange",callback);window.removeEventListener("popstate",callback);};
}
const iconPaths:Record<string,string>={materials:"M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15",overview:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",lessons:"M5 3h14v18H5z M8 7h8 M8 11h8 M8 15h5",ratings:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l4 3",contacts:"M3 5h18v14H3z M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4 M5 16a3 3 0 0 1 6 0 M14 9h4 M14 13h4",finance:"M3 6h18v13H3z M16 11h5v4h-5z M3 6l14-3v3",progress:"M3 20h18 M6 16v-5 M12 16V8 M18 16V4",reports:"M5 3h11l3 3v15H5z M8 10h8 M8 14h8 M8 18h5"};
const hash=()=>window.location.hash.slice(1);
const serverHash=()=>"";
/** A section is a reading destination, not a hidden mounted collection of forms.
 * Existing fragment links remain resolvable through explicit aliases. */
export function WorkspaceViews({label,views,initialView}:{label:string;views:View[];initialView?:string}){
 const t=useTranslations("workspaceViews"),confirm=useConfirm();
 const fragment=useSyncExternalStore(subscribe,hash,serverHash);
 const selected=views.find(v=>v.id===fragment||v.aliases?.includes(fragment))??views.find(v=>v.id===initialView)??views[0];
 const dirty=useRef(false);
 const currentPage="page" as const;
 if(!selected)return null;
 return <div className="ccp-workspace-views">
  <nav aria-label={label} className="ccp-view-nav">
   {views.map(v=><a key={v.id} href={v.href??("#"+v.id)} aria-current={selected.id===v.id?currentPage:undefined}
     onClick={async e=>{if(v.id===selected.id)return;if(!dirty.current)return;const href=e.currentTarget.href;e.preventDefault();if(!await confirm({message:t("leaveDraft")}))return;dirty.current=false;window.location.assign(href);}}>{v.icon&&iconPaths[v.icon]&&<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[v.icon]}/></svg>}{v.label}</a>)}
  </nav>
  <div key={selected.id} id={selected.id} className="ccp-view-content" onChangeCapture={e=>{if(e.target instanceof HTMLElement&&e.target.closest("form"))dirty.current=true;}}>
   {selected.content}
  </div>
 </div>;
}
