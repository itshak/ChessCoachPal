"use client";
import {useLocale,useTranslations} from "next-intl";
import {LocaleProvider} from "@ark-ui/react/locale";
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {Dialog} from "@ark-ui/react/dialog";
import {Field} from "@ark-ui/react/field";
import {Portal} from "@ark-ui/react/portal";
import {Button} from "@/components/ui/button";
import "./workspace-shell.css";
import "./workspace-layout.css";

export type ConfirmOptions={
 title?:string;message:string;confirmLabel?:string;cancelLabel?:string;variant?:"danger"|"primary";
};
type PromptOptions={message:string;defaultValue?:string;inputType?:"text"|"date"};
type ConfirmContextValue={
 confirm:(options:ConfirmOptions)=>Promise<boolean>;
 prompt:(options:PromptOptions)=>Promise<string|null>;
};
const ConfirmContext=createContext<ConfirmContextValue|null>(null);
function useDialogContext(){
 const ctx=useContext(ConfirmContext);
 if(!ctx)throw new Error("Dialog hooks must be used inside ConfirmDialogProvider");
 return ctx;
}
export function useConfirm(){return useDialogContext().confirm;}
export function usePrompt(){return useDialogContext().prompt;}
type Pending=
 |{kind:"confirm";options:ConfirmOptions;resolve:(result:boolean)=>void}
 |{kind:"prompt";options:PromptOptions;resolve:(result:string|null)=>void};
/** Cancellation/replacement never approves an operation. Both dialogs use the
 * Ark focus trap and restore the initiating control. */
function cancelPending(p:Pending|null){if(p?.kind==="confirm")p.resolve(false);else p?.resolve(null);}
export function ConfirmDialogProvider({children}:{children:ReactNode}){
 const t=useTranslations("dialogCommon"),locale=useLocale();
 const [pending,setPending]=useState<Pending|null>(null),[input,setInput]=useState("");
 const active=useRef<Pending|null>(null),returnFocus=useRef<HTMLElement|null>(null);
 const cancel=useRef<HTMLButtonElement>(null),field=useRef<HTMLInputElement>(null);
 const begin=useCallback((next:Pending)=>{
  if(active.current)cancelPending(active.current);
  else returnFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  active.current=next;setInput(next.kind==="prompt"?next.options.defaultValue??"":"");setPending(next);
 },[]);
 const confirm=useCallback((options:ConfirmOptions)=>new Promise<boolean>(resolve=>begin({kind:"confirm",options,resolve})),[begin]);
 const prompt=useCallback((options:PromptOptions)=>new Promise<string|null>(resolve=>begin({kind:"prompt",options,resolve})),[begin]);
 const close=useCallback((approved:boolean,value="")=>{
  const current=active.current;if(!current)return;
  active.current=null;setPending(null);
  if(current.kind==="confirm")current.resolve(approved);
  else current.resolve(approved?value:null);
 },[]);
 useEffect(()=>()=>{cancelPending(active.current);active.current=null;},[]);
 const value=useMemo(()=>({confirm,prompt}),[confirm,prompt]);
 const options=pending?.kind==="confirm"?pending.options:null;
 const dialogRole=pending?.kind==="prompt"?"dialog":"alertdialog";
 return <ConfirmContext.Provider value={value}>
  {children}
  <LocaleProvider locale={locale}><Dialog.Root open={!!pending} onOpenChange={e=>{if(!e.open)close(false);}}
   role={dialogRole} closeOnEscape closeOnInteractOutside
   initialFocusEl={()=>pending?.kind==="prompt"?field.current:cancel.current} finalFocusEl={()=>returnFocus.current} lazyMount unmountOnExit>
   <Portal><Dialog.Backdrop className="ccp-dialog-backdrop"/><Dialog.Positioner className="ccp-dialog-positioner ccp-confirm-positioner">
    <Dialog.Content className="ccp-dialog space-y-4">{options&&<>
     <Dialog.Title className="text-lg font-semibold">{options.title??t("areYouSure")}</Dialog.Title>
     <Dialog.Description className="text-sm text-muted whitespace-pre-line [overflow-wrap:anywhere]">{options.message}</Dialog.Description>
     <div className="ccp-confirm-actions">
      <Button ref={cancel} type="button" variant="secondary" size="sm" onClick={()=>close(false)}>{options.cancelLabel??t("cancel")}</Button>
      <Button type="button" variant={options.variant==="danger"?"error":"primary"} size="sm" onClick={()=>close(true)}>{options.confirmLabel??t("confirm")}</Button>
     </div>
    </>}
    {pending?.kind==="prompt"&&<>
     <Dialog.Title className="text-lg font-semibold">{pending.options.message}</Dialog.Title>
     <form className="ccp-record-form" onSubmit={e=>{e.preventDefault();close(true,input);}}>
      <Field.Root required><Field.Label className="sr-only">{pending.options.message}</Field.Label>
       <Field.Input ref={field} className="ccp-field-control" type={pending.options.inputType??"text"} value={input} onChange={e=>setInput(e.target.value)}/>
      </Field.Root>
      <div className="ccp-confirm-actions">
       <Button type="button" variant="secondary" size="sm" onClick={()=>close(false)}>{t("cancel")}</Button>
       <Button type="submit" size="sm" disabled={!input.trim()}>{t("confirm")}</Button>
      </div>
     </form>
    </>}</Dialog.Content>
   </Dialog.Positioner></Portal>
  </Dialog.Root></LocaleProvider>
 </ConfirmContext.Provider>;
}
