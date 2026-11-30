"use client";
import {useSyncExternalStore,useRef,type ReactNode} from "react";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useTranslations} from "next-intl";
import "./workspace-layout.css";

type View={id:string;label:string;content:ReactNode;aliases?:string[];href?:string};
function subscribe(callback:()=>void){
 window.addEventListener("hashchange",callback);window.addEventListener("popstate",callback);
 return ()=>{window.removeEventListener("hashchange",callback);window.removeEventListener("popstate",callback);};
}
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
     onClick={async e=>{if(v.id===selected.id)return;if(!dirty.current)return;const href=e.currentTarget.href;e.preventDefault();if(!await confirm({message:t("leaveDraft")}))return;dirty.current=false;window.location.assign(href);}}>{v.label}</a>)}
  </nav>
  <div key={selected.id} id={selected.id} className="ccp-view-content" onChangeCapture={e=>{if(e.target instanceof HTMLElement&&e.target.closest("form"))dirty.current=true;}}>
   {selected.content}
  </div>
 </div>;
}
