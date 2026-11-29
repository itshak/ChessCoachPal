"use client";
import {useLocale,useTranslations} from "next-intl";
import {LocaleProvider} from "@ark-ui/react/locale";
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {Dialog} from "@ark-ui/react/dialog";
import {Portal} from "@ark-ui/react/portal";
import {Button} from "@/components/ui/button";
import "./workspace-shell.css";
import "./workspace-layout.css";

export type ConfirmOptions={
 title?:string;message:string;confirmLabel?:string;cancelLabel?:string;variant?:"danger"|"primary";
};
type ConfirmContextValue={confirm:(options:ConfirmOptions)=>Promise<boolean>};
const ConfirmContext=createContext<ConfirmContextValue|null>(null);
export function useConfirm():ConfirmContextValue["confirm"]{
 const ctx=useContext(ConfirmContext);
 if(!ctx)throw new Error("useConfirm must be used inside ConfirmDialogProvider");
 return ctx.confirm;
}
type PendingConfirm={options:ConfirmOptions;resolve:(result:boolean)=>void};
/** A cancellation (including Escape, outside click and replacement) is never
 * approval. Resolve outside React state updaters so Strict Mode cannot replay
 * a business confirmation. Ark owns modal focus trapping and restoration. */
export function ConfirmDialogProvider({children}:{children:ReactNode}){
 const t=useTranslations("dialogCommon"),locale=useLocale();
 const [pending,setPending]=useState<PendingConfirm|null>(null);
 const active=useRef<PendingConfirm|null>(null),returnFocus=useRef<HTMLElement|null>(null);
 const cancel=useRef<HTMLButtonElement>(null);
 const confirm=useCallback((options:ConfirmOptions)=>new Promise<boolean>(resolve=>{
  if(active.current)active.current.resolve(false);
  else returnFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const next={options,resolve};active.current=next;setPending(next);
 }),[]);
 const close=useCallback((result:boolean)=>{
  const current=active.current;if(!current)return;
  active.current=null;setPending(null);current.resolve(result);
 },[]);
 useEffect(()=>()=>{active.current?.resolve(false);active.current=null;},[]);
 const value=useMemo(()=>({confirm}),[confirm]),options=pending?.options;
 return <ConfirmContext.Provider value={value}>
  {children}
  <LocaleProvider locale={locale}><Dialog.Root open={!!options} onOpenChange={e=>{if(!e.open)close(false);}}
   role="alertdialog" closeOnEscape closeOnInteractOutside
   initialFocusEl={()=>cancel.current} finalFocusEl={()=>returnFocus.current} lazyMount unmountOnExit>
   <Portal><Dialog.Backdrop className="ccp-dialog-backdrop"/><Dialog.Positioner className="ccp-dialog-positioner ccp-confirm-positioner">
    <Dialog.Content className="ccp-dialog space-y-4">{options&&<>
     <Dialog.Title className="text-lg font-semibold">{options.title??t("areYouSure")}</Dialog.Title>
     <Dialog.Description className="text-sm text-muted whitespace-pre-line [overflow-wrap:anywhere]">{options.message}</Dialog.Description>
     <div className="ccp-confirm-actions">
      <Button ref={cancel} type="button" variant="secondary" size="sm" onClick={()=>close(false)}>{options.cancelLabel??t("cancel")}</Button>
      <Button type="button" variant={options.variant==="danger"?"error":"primary"} size="sm" onClick={()=>close(true)}>{options.confirmLabel??t("confirm")}</Button>
     </div>
    </>}</Dialog.Content>
   </Dialog.Positioner></Portal>
  </Dialog.Root></LocaleProvider>
 </ConfirmContext.Provider>;
}
