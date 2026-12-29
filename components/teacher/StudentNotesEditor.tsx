"use client";

import { useState,useRef,useEffect,useLayoutEffect } from "react";
import {useTranslations} from "next-intl";
import { useRouter } from "next/navigation";
import {ArkButton} from "@/components/ui/ark-controls";
import {Collapsible} from "@ark-ui/react/collapsible";
import {LibraryIcon} from "./LibraryIcon";
import {useConfirm} from "@/components/ui/confirm-dialog";
import { EditAction } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { RichTextEditor } from "@/components/ui/RichTextEditor";

export function StudentNotesEditor({
  studentId,
  initialNotes,updatedAt,legacy=false,
}: {
  studentId: string;
  initialNotes: string;updatedAt:string;legacy?:boolean;
}) {
  const router = useRouter();
  const t=useTranslations("studentNotes"),journal=useTranslations("studentJournal");
  const { showToast } = useToast();
  const common=useTranslations("common"),planner=useTranslations("planner");
  const [open,setOpen]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const saved=useRef(initialNotes);
  const revision=useRef(updatedAt);
  const [conflict,setConflict]=useState(false);
  const [generation,setGeneration]=useState(0);
  const [notes, setNotes] = useState(initialNotes);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(()=>{
    if(open||dirty||Date.parse(updatedAt)<=Date.parse(revision.current))return;
    saved.current=initialNotes;revision.current=updatedAt;setNotes(initialNotes);
  },[updatedAt,initialNotes,open,dirty]);
  const confirm=useConfirm();
  const restoreFocus=useRef(false);
  useLayoutEffect(()=>{
    if(!restoreFocus.current||saving)return;
    restoreFocus.current=false;
    trigger.current?.focus();
  },[open,saving,generation]);
  function close(){
    restoreFocus.current=true;
    setConflict(false);setNotes(saved.current);setDirty(false);setOpen(false);

  }
  async function cancel(){
    if(saving||dirty&&!await confirm({message:planner("discard")}))return;
    close();
  }

  async function reload(){
    if(saving||!await confirm({message:t("replace")}))return;
    setSaving(true);
    try{
      const response=await fetch("/api/students/"+studentId,{cache:"no-store"});
      if(!response.ok)throw new Error();
      const profile=await response.json();
      if(profile.id!==studentId||!profile.updated_at||typeof profile.teacher_notes!=="string")throw new Error();
      saved.current=profile.teacher_notes;revision.current=profile.updated_at;
      setNotes(saved.current);setDirty(false);setConflict(false);setGeneration(n=>n+1);
      restoreFocus.current=true;
    }catch{showToast(t("connectionFailed"),"error");}
    finally{setSaving(false);}
  }
  async function handleSave() {
    setSaving(true);
    try {
      const response = await fetch(`/api/students/${studentId}`,{
        method:"PUT",headers:{"Content-Type":"application/json","If-Match":JSON.stringify(revision.current)},
        body:JSON.stringify({teacherNotes:notes}),
      });
      if(response.status===409){
        // A lost acknowledgement may mean the exact note was already saved.
        const latest=await fetch("/api/students/"+studentId,{cache:"no-store"});
        if(!latest.ok)throw new Error();
        const profile=await latest.json();
        if(profile.teacher_notes!==notes){setConflict(true);return;}
        revision.current=profile.updated_at;
      }else if (!response.ok) {
        showToast(t("saveFailed"),"error");
        return;
      }
      if(response.ok)revision.current=(await response.json()).updated_at;
      saved.current=notes;close();
      router.refresh();
    } catch {
      showToast(t("connectionFailed"),"error");
    } finally {
      setSaving(false);
    }
  }

  return <Collapsible.Root className="sp-private" open={open} lazyMount unmountOnExit
    onOpenChange={e=>{if(e.open)setOpen(true);else void cancel();}}
    data-student-draft={dirty||undefined} onKeyDownCapture={e=>{if(open&&e.key==="Escape"&&!e.defaultPrevented){e.stopPropagation();e.preventDefault();void cancel();}}}>
    <div className="sp-note-tools">
      <Collapsible.Trigger ref={trigger} type="button" disabled={saving}>
        <LibraryIcon name="shield"/>{legacy?journal("legacyNotes"):t("title")}
        {!open&&<LibraryIcon name="pencil"/>}
      </Collapsible.Trigger>
      {open&&<>
        <EditAction kind="cancel" type="button" label={common("cancel")} onClick={()=>void cancel()} disabled={saving}/>
        <EditAction kind="save" type="button" label={saving?t("saving"):t("save")} onClick={handleSave} disabled={!dirty||saving||conflict}/>
      </>}
    </div>
    <Collapsible.Content>
      <p className="text-sm text-muted">{legacy?journal("legacyHint"):t("hint")}</p>
      {conflict&&<div className="sp-conflict">
        <p role="alert">{t("conflict")}</p>
        <ArkButton type="button" className="ccp-quiet-action" disabled={saving} onClick={reload}>{t("reload")}</ArkButton>
      </div>}
      {open&&<div inert={saving} data-editing="true">
        <RichTextEditor key={generation} value={notes} onChange={html=>{setNotes(html);setDirty(html!==saved.current);}}
          placeholder={t("placeholder")} minHeightClass="min-h-[160px]" />
      </div>}
    </Collapsible.Content>
  </Collapsible.Root>;
}
