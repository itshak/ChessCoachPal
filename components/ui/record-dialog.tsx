"use client";
import {Dialog} from "@ark-ui/react/dialog";
import {Portal} from "@ark-ui/react/portal";
import {LocaleProvider} from "@ark-ui/react/locale";
import {useLocale,useTranslations} from "next-intl";
import type {ReactNode} from "react";
import "./workspace-shell.css";
import "./workspace-layout.css";

/** Common record editor surface. Callers own persistence and draft state. */
export function RecordDialog({open,title,description,busy=false,dirty=false,onClose,trigger,children,initialFocusEl,finalFocusEl,wide=false}:{
 open:boolean;title:string;description?:string;busy?:boolean;dirty?:boolean;
 onClose:()=>void;trigger?:ReactNode;children:ReactNode;
 initialFocusEl?:()=>HTMLElement|null;finalFocusEl?:()=>HTMLElement|null;wide?:boolean;
}){
 const locale=useLocale(),common=useTranslations("common");
 const contentClass="ccp-dialog ccp-record-dialog"+(wide?" ccp-record-dialog-wide":"");
 return <LocaleProvider locale={locale}><Dialog.Root open={open}
  onOpenChange={e=>{if(!e.open&&!busy)onClose();}}
  closeOnEscape={!busy&&!dirty} closeOnInteractOutside={!busy&&!dirty}
  initialFocusEl={initialFocusEl} finalFocusEl={finalFocusEl} lazyMount unmountOnExit>
  {trigger}
  <Portal><Dialog.Backdrop className="ccp-dialog-backdrop"/>
   <Dialog.Positioner className="ccp-dialog-positioner ccp-record-dialog-positioner">
    <Dialog.Content className={contentClass} aria-busy={busy}>
     <header className="ccp-dialog-header">
      <Dialog.Title>{title}</Dialog.Title>
      <Dialog.CloseTrigger type="button" className="ccp-edit-action" data-action="cancel" disabled={busy} aria-label={common("close")} title={common("close")}>
       <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </Dialog.CloseTrigger>
     </header>
     {description&&<Dialog.Description className="text-sm text-muted">{description}</Dialog.Description>}
     {children}
    </Dialog.Content>
   </Dialog.Positioner>
  </Portal>
 </Dialog.Root></LocaleProvider>;
}
