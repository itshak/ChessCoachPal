"use client";
import {useRef,useState} from "react";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
/** Public endpoint or explicitly authorized shareable value. Never auto-copy. */
export function SelectableCopyField({value,label,copyLabel,copiedLabel,manualLabel}:{value:string;label:string;copyLabel:string;copiedLabel:string;manualLabel:string}){
 const input=useRef<HTMLInputElement>(null),[feedback,setFeedback]=useState("");
 async function copy(){
  try{await navigator.clipboard.writeText(value);setFeedback(copiedLabel);}
  catch{input.current?.focus();input.current?.select();setFeedback(manualLabel);}
 }
 return <div className="ccp-selectable-copy"><div className="ccp-selectable-copy-row"><ArkInput ref={input} readOnly value={value} aria-label={label} dir="ltr" onFocus={e=>e.currentTarget.select()}/><ArkButton type="button" title={copyLabel} aria-label={copyLabel} onClick={()=>void copy()}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></ArkButton></div><p role="status" className="text-xs text-muted">{feedback}</p></div>;
}
