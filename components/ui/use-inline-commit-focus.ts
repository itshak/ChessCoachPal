"use client";
import {useLayoutEffect,useRef,type RefObject} from "react";

/** Restore the edited scalar only after React commits the enabled control and
 * any router refresh. Do not steal focus from another user-selected target. */
export function useInlineCommitFocus(control:RefObject<HTMLElement|null>,busy:boolean){
 const pending=useRef(false);
 useLayoutEffect(()=>{
  if(busy||!pending.current)return;
  pending.current=false;
  const target=control.current;
  if(!target||!target.isConnected||target.matches(":disabled"))return;
  const active=document.activeElement;
  if(active===target)return;
  // A removed/disabled save action returns focus to body. Restore that loss,
  // but if the user has deliberately moved elsewhere, leave them there.
  if(!active||active===document.body||target.closest("form")?.contains(active)&&active.closest(".ccp-inline-commit-actions"))
   target.focus({preventScroll:true});
 },[busy,control]);
 return ()=>{pending.current=true;};
}
