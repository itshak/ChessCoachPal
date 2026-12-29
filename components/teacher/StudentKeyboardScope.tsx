"use client";
import {RouteMasterDetail} from "@/components/ui/workspace-layout";
import {InstantStudent,StudentSelection,type RosterIdentity} from "@/app/(teacher)/students/InstantStudent";
import {startTransition,useOptimistic,useCallback,useEffect,useLayoutEffect,useRef,type ReactNode,type KeyboardEvent} from "react";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useTranslations} from "next-intl";
import {useRouter,usePathname} from "next/navigation";
import {available,focusElement,firstAvailable,rowTarget,textEditing,nestedEscape,modalOpen,enterPane} from "@/components/ui/workspace-focus";

let request:{path:string;id:string;target:"row"|"detail";origin:HTMLElement;expires:number}|null=null;
const selector="[data-student-directory-id]";
export function requestStudentFocus(path:string,id:string,target:"row"|"detail",origin:HTMLElement){request={path,id,target,origin,expires:Date.now()+8000};}
export function StudentKeyboardScope({children,selectedId,backHref,detail:record}:{children:ReactNode;selectedId?:string;backHref?:string;detail?:ReactNode}){
 const root=useRef<HTMLDivElement>(null),router=useRouter(),pathname=usePathname(),last=useRef(selectedId??"");
 const st=useTranslations("students");
 const [opening,select]=useOptimistic<{row:RosterIdentity;href:string;back:string}|null>(null);
 const replace=useRef(false);
 function open(row:RosterIdentity,href:string){
  const back="/students"+new URL(href,location.origin).search+"#student-row-"+row.id;
  startTransition(()=>{
   select(row.id===selectedId?null:{row,href,back});
   if(replace.current)router.replace(href,{scroll:false});
   else router.push(href,{scroll:false});
  });
 }
 const confirm=useConfirm(),planner=useTranslations("planner");
 const draft=()=>root.current?.querySelector("[data-student-draft]");
 useEffect(()=>{
  let checking=false;
  function warn(event:BeforeUnloadEvent){if(draft())event.preventDefault();}
  function guard(event:MouseEvent){
   if(!draft()||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const link=event.target instanceof Element?event.target.closest("a[href]"):null;
   if(!(link instanceof HTMLAnchorElement)||link.target||link.hasAttribute("download"))return;
   const url=new URL(link.href);
   if(url.origin!==location.origin||url.pathname===location.pathname&&url.search===location.search)return;
   event.preventDefault();event.stopPropagation();
   if(checking)return;
   checking=true;
   void confirm({message:planner("discard")}).then(approved=>{
    checking=false;
    if(approved)router.push(url.pathname+url.search+url.hash);
   });
  }
  window.addEventListener("beforeunload",warn);
  document.addEventListener("click",guard,true);
  return ()=>{window.removeEventListener("beforeunload",warn);document.removeEventListener("click",guard,true);};
 },[confirm,planner,router]);
 const rows=useCallback(()=>Array.from(root.current?.querySelectorAll<HTMLElement>(selector)??[]).filter(available),[]);
 const detail=()=>root.current?.querySelector<HTMLElement>("[data-student-detail]");
 const selected=useCallback(()=>{
  const visible=rows();
  return visible.find(r=>r.dataset.studentDirectoryId===last.current)??visible.find(r=>r.getAttribute("aria-current")==="page")??visible[0];
 },[rows]);
 const add=()=>firstAvailable(root.current,'[data-testid="add-student-open"]');
 const search=()=>firstAvailable(root.current,'input[type="search"][name="q"]');
 useLayoutEffect(()=>{
  const intent=request;
  if(intent&&intent.path!==pathname&&Date.now()<intent.expires)return;
  let stopped=false;
  const cancel=()=>{stopped=true;if(request===intent)request=null;};
  document.addEventListener("pointerdown",cancel,true);document.addEventListener("keydown",cancel,true);
  const frame=requestAnimationFrame(()=>{
   if(stopped||modalOpen())return;
   const active=document.activeElement as HTMLElement|null;
   if(active&&textEditing(active)){cancel();return;}
   if(intent&&intent.path===pathname&&Date.now()<intent.expires){
    if(active&&active!==document.body&&active!==intent.origin&&available(active)&&!active.matches('main,h1,[data-student-detail],.ccp-inspector')&&!active.closest("[data-student-detail]")){request=null;return;}
    last.current=intent.id;
    if(intent.target==="detail"){enterPane(detail());}else if(!focusElement(selected())){focusElement(add());}
    request=null;return;
   }
   if(intent)request=null;
   // Route entry only, never refocus after a profile refresh or data update.
   if(active&&active!==document.body&&available(active)&&!active.matches("main,.ccp-inspector")&&!active.matches('.ccp-nav-link[aria-current="page"]'))return;
   if(root.current?.querySelector('[data-testid="inline-student-create"]'))return;
   if(!focusElement(selected())){if(!enterPane(detail()))focusElement(add());}
  });
  return()=>{cancelAnimationFrame(frame);document.removeEventListener("pointerdown",cancel,true);document.removeEventListener("keydown",cancel,true);};
 },[pathname,selected]);
 useEffect(()=>{
  const cancelPending=()=>{if(request)request=null;};
  const handle=(e:globalThis.KeyboardEvent)=>{
   if(e.defaultPrevented||e.repeat||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||modalOpen())return;
   const target=e.target;if(!(target instanceof HTMLElement)||textEditing(target))return;
   const code=e.code;
   if(code==="KeyF"&&search()){e.preventDefault();focusElement(search());}
   if(code==="KeyN"&&add()){e.preventDefault();add()?.click();}
  };
  document.addEventListener("pointerdown",cancelPending,true);document.addEventListener("keydown",cancelPending,true);document.addEventListener("keydown",handle);return()=>{document.removeEventListener("pointerdown",cancelPending,true);document.removeEventListener("keydown",cancelPending,true);document.removeEventListener("keydown",handle);};
 },[]);
 function keys(e:KeyboardEvent<HTMLDivElement>){
  const target=e.target;if(e.defaultPrevented||!(target instanceof HTMLElement)||!root.current?.contains(target)||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  const row=target.closest<HTMLAnchorElement>(selector);
  if(row&&row===target){
   // On the directory grid, left and right move focus without opening a
   // profile. Up and down retain the roster's existing quick-preview keys.
   if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
    const forward=(e.key==="ArrowRight")!==row.matches(":dir(rtl)");
    const neighbor=forward?row.nextElementSibling:row.previousElementSibling;
    if(neighbor instanceof HTMLAnchorElement&&neighbor.offsetTop===row.offsetTop){
     e.preventDefault();focusElement(neighbor);
    }
    return;
   }
   const next=rowTarget(row,rows(),e.key);
   if(next){e.preventDefault();if(next===row)return;last.current=next.dataset.studentDirectoryId??"";focusElement(next);
    // A dirty inline create retains its existing navigation confirmation; do not
    // replace the route from an arrow while that editor is open.
    if(root.current.querySelector('[data-testid="inline-student-create"],[data-student-draft]'))return;
    const href=(next as HTMLAnchorElement).href;if(href){const path=new URL(href).pathname;requestStudentFocus(path,last.current,"row",next);replace.current=true;try{next.click();}finally{replace.current=false;}}return;}
   if(e.key==="Enter"||e.key===" "){
    e.preventDefault();last.current=row.dataset.studentDirectoryId??"";
    if(last.current===selectedId&&enterPane(detail()))return;
    requestStudentFocus(new URL(row.href).pathname,last.current,"detail",row);row.click();return;
   }
  }
  if(e.key==="Escape"&&!nestedEscape(target)){
   if(detail()?.contains(target)){
    e.preventDefault();e.stopPropagation();
    if(!focusElement(selected())&&backHref){if(draft()){void confirm({message:planner("discard")}).then(ok=>{if(ok)router.push(backHref);});return;}requestStudentFocus("/students",last.current||selectedId||"","row",target);router.push(backHref,{scroll:false});}
    else if(!available(selected()))focusElement(add());
   }else if(root.current.contains(target)){
    if(target===selected()){const nav=firstAvailable(document,'.ccp-nav-link[aria-current="page"]');if(focusElement(nav))e.preventDefault();}
    else if(focusElement(selected()))e.preventDefault();
   }
  }
 }
 return <div ref={root} data-student-keyboard-scope onKeyDown={keys} onFocusCapture={e=>{if(e.target instanceof HTMLElement&&e.target.matches(selector))last.current=e.target.dataset.studentDirectoryId??"";}}>
  <StudentSelection.Provider value={{selected:opening?.row.id??selectedId,open}}>
   {opening||record?<div className="ccp-student-workspace">
    <RouteMasterDetail compactToggle masterLabel={st("title")} detailLabel={st("profile")} mobileDetail
      backHref={opening?.back??backHref??"/students"} showMobileBack={false}
      master={children} detail={opening?<InstantStudent {...opening}/>:record}/>
   </div>:children}
  </StudentSelection.Provider>
 </div>;
}
