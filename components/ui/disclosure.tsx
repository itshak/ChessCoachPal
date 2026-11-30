"use client";

import {Collapsible} from "@ark-ui/react/collapsible";
import type {ReactNode} from "react";

/** Ark disclosure with the same lazy visual expansion semantics across surfaces.
 * Keep content mounted so collapsing does not silently discard form drafts. */
export function Disclosure({label,children,className="",triggerClassName="",defaultOpen=false}:{
 label:ReactNode;children:ReactNode;className?:string;triggerClassName?:string;defaultOpen?:boolean;
}){
 return <Collapsible.Root className={"ccp-ark-disclosure "+className} defaultOpen={defaultOpen}>
  <Collapsible.Trigger type="button" className={"ccp-ark-disclosure-trigger "+triggerClassName}>
   <span className="min-w-0">{label}</span>
   <Collapsible.Indicator className="ccp-disclosure-indicator"><span aria-hidden="true">⌄</span></Collapsible.Indicator>
  </Collapsible.Trigger>
  <Collapsible.Content className="ccp-ark-disclosure-content">{children}</Collapsible.Content>
 </Collapsible.Root>;
}
