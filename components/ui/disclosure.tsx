"use client";

import {Collapsible} from "@ark-ui/react/collapsible";
import {useRef,useState,type ReactNode} from "react";
import {focusElement,nestedEscape} from "./workspace-focus";

/** Ark disclosure with the same lazy visual expansion semantics across surfaces.
 * Keep content mounted so collapsing does not silently discard form drafts. */
export function Disclosure({label,children,className="",triggerClassName="",defaultOpen=false,inlineRecord=false,onExpand}:{
 label:ReactNode;children:ReactNode;className?:string;triggerClassName?:string;defaultOpen?:boolean;inlineRecord?:boolean;onExpand?:()=>void;
}){
 const [open,setOpen]=useState(defaultOpen),trigger=useRef<HTMLButtonElement>(null);
 return <Collapsible.Root className={"ccp-ark-disclosure "+className} open={open} onOpenChange={e=>{setOpen(e.open);if(e.open)onExpand?.();}} onKeyDown={e=>{
  if(inlineRecord&&open&&e.key==="Escape"&&!e.defaultPrevented&&e.target instanceof HTMLElement&&(e.target===trigger.current||!nestedEscape(e.target))){e.preventDefault();e.stopPropagation();setOpen(false);focusElement(trigger.current);}
 }}>
  <Collapsible.Trigger ref={trigger} type="button" className={"ccp-ark-disclosure-trigger "+triggerClassName}>
   <span className="min-w-0">{label}</span>
   <Collapsible.Indicator className="ccp-disclosure-indicator"><span aria-hidden="true">⌄</span></Collapsible.Indicator>
  </Collapsible.Trigger>
  <Collapsible.Content className="ccp-ark-disclosure-content">{children}</Collapsible.Content>
 </Collapsible.Root>;
}
