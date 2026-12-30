"use client";
import {CompactEmptyState} from "@/components/ui/compact-empty-state";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";


import {ArkButton,ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from "react";
import {useTranslations} from "next-intl";
import {CONTACT_QUERY_MAX_LENGTH,filterContactsByDisplayName,normalizedDisplayName} from "@/lib/contact-search";
import {Card} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {RecordDialog} from "@/components/ui/record-dialog";
import {isFreshHydration} from "@/lib/navigation-performance";
import {useConfirm} from "@/components/ui/confirm-dialog";

type Contact={
  id:string;displayName:string;kind:"person"|"organization";
  status:"active"|"archived";revision:number;
};
type Detail=Contact&{email:string|null;phone:string|null;preferredLocale:"en"|"he"|"ru"|null};
type Payer={
  id:string;displayName:string;accountKind:"person"|"organization";
  status:"active"|"archived";revision:number;
};
type PayerDetail=Payer&{contactId:string|null};
type Student={id:string;name:string};
type StudentLink={
  id:string;studentId:string;contactId:string;relationshipLabel:string;
  isLegalGuardian:boolean;mayReceiveMessages:boolean;
  emergencyPriority:number|null;activeFrom:string|null;
  activeTo:string|null;revision:number;
};
type ContactForm={
  displayName:string;kind:"person"|"organization";email:string;phone:string;
  preferredLocale:""|"en"|"he"|"ru";status:"active"|"archived";
};
type PayerForm={
  displayName:string;accountKind:"person"|"organization";contactId:string;
  status:"active"|"archived";
};
const emptyContact:ContactForm={
  displayName:"",kind:"person",email:"",phone:"",preferredLocale:"",status:"active",
};
const emptyPayer:PayerForm={
  displayName:"",accountKind:"person",contactId:"",status:"active",
};
const control="w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground";
const label="block text-sm font-medium mb-1";
const activeVariant="primary" as const;
const inactiveVariant="secondary" as const;
async function jsonResponse<T>(response:Response):Promise<T>{
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(
    data&&typeof data.error==="string"?data.error:"REQUEST_FAILED");
  return data as T;
}

type InitialContacts={contacts:Contact[];payers:Payer[];students:Student[];loadedAt:number};
export function ContactsManager({initial=null}:{initial?:InitialContacts|null}){
  const t=useTranslations("contacts"),common=useTranslations("common"),views=useTranslations("workspaceViews");
  const confirm=useConfirm();
  const previousContact=useRef<string|null>(null),previousPayer=useRef<string|null>(null);
  const contactTrigger=useRef<HTMLButtonElement>(null),payerTrigger=useRef<HTMLButtonElement>(null);
  const contactEditTrigger=useRef<HTMLButtonElement>(null),payerEditTrigger=useRef<HTMLButtonElement>(null);
  const [contactEditing,setContactEditing]=useState(false),[payerEditing,setPayerEditing]=useState(false);
  const payerSelection=useRef(0);
  const [contacts,setContacts]=useState<Contact[]>(()=>initial?.contacts??[]);
  const [contactQuery,setContactQuery]=useState("");
  const visibleContacts=useMemo(()=>filterContactsByDisplayName(contacts,contactQuery),[contacts,contactQuery]);
  const duplicateNames=useMemo(()=>{
    const groups=new Map<string,number>();
    for(const row of contacts){
      const name=normalizedDisplayName(row.displayName);
      groups.set(name,(groups.get(name)??0)+1);
    }
    return groups;
  },[contacts]);
  const contactSelection=useRef(0);
  const [payers,setPayers]=useState<Payer[]>(()=>initial?.payers??[]);
  const [students,setStudents]=useState<Student[]>(()=>initial?.students??[]);
  const [loading,setLoading]=useState(!initial);
  const [listAvailable,setListAvailable]=useState(Boolean(initial));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [mode,setMode]=useState<"contacts"|"billing">("contacts");
  const [editingContact,setEditingContact]=useState<string|"new"|null>(null);
  const [contact,setContact]=useState<Detail|null>(null);
  const [contactForm,setContactForm]=useState<ContactForm>(emptyContact);
  const [links,setLinks]=useState<StudentLink[]>([]);
  const [studentId,setStudentId]=useState("");
  const [relationship,setRelationship]=useState("");
  const [isGuardian,setIsGuardian]=useState(false);
  const [mayMessage,setMayMessage]=useState(false);
  const [priority,setPriority]=useState("");
  const [editingPayer,setEditingPayer]=useState<string|"new"|null>(null);
  const [payer,setPayer]=useState<PayerDetail|null>(null);
  const [payerForm,setPayerForm]=useState<PayerForm>(emptyPayer);

  const reloadSequence=useRef(0);
  const reload=useCallback(async()=>{
    const sequence=++reloadSequence.current;
    try{
      const loadRoster=async()=>{
      const learnerRows:Student[]=[];
      for(let offset=0;offset<=20000;offset+=500){
        const result=await fetch("/api/students?limit=500&offset="+offset,{cache:"no-store"}).then(jsonResponse<{students:Student[];nextOffset:number|null}>);
        learnerRows.push(...result.students.map(s=>({id:s.id,name:s.name})));
        if(result.nextOffset===null)return learnerRows;
      }
      throw new Error("ROSTER_TOO_LARGE");
      };
      const [contactRows,payerRows,learnerRows]=await Promise.all([
        fetch("/api/contacts",{cache:"no-store"}).then(jsonResponse<Contact[]>),
        fetch("/api/billing-accounts",{cache:"no-store"}).then(jsonResponse<Payer[]>),loadRoster(),
      ]);
      if(sequence!==reloadSequence.current)return;
      setContacts(contactRows);setPayers(payerRows);setStudents(learnerRows);setListAvailable(true);
      setError("");
    }catch{
      if(sequence===reloadSequence.current)setListAvailable(false);
    }finally{
      if(sequence===reloadSequence.current)setLoading(false);
    }
  },[t]);
  const cancelReload=useCallback(()=>{reloadSequence.current++;},[]);
  const firstHydration=useRef(true);
  useEffect(()=>{
    const first=firstHydration.current;firstHydration.current=false;
    if(!(first&&isFreshHydration(initial?.loadedAt)))void reload();
    return cancelReload;
  },[reload,initial,cancelReload]);

  function resetMessages(){setError("");setNotice("");}
  const contactBaseline:ContactForm=editingContact==="new"?emptyContact:contact?{
    displayName:contact.displayName,kind:contact.kind,email:contact.email??"",phone:contact.phone??"",
    preferredLocale:contact.preferredLocale??"",status:contact.status,
  }:emptyContact;
  const payerBaseline:PayerForm=editingPayer==="new"?emptyPayer:payer?{
    displayName:payer.displayName,accountKind:payer.accountKind,contactId:payer.contactId??"",status:payer.status,
  }:emptyPayer;
  const contactDirty=JSON.stringify(contactForm)!==JSON.stringify(contactBaseline);
  const payerDirty=JSON.stringify(payerForm)!==JSON.stringify(payerBaseline);
  async function closeContact(){
    if(busy||contactDirty&&!await confirm({message:views("leaveDraft")}))return;
    setContactEditing(false);resetMessages();
    if(editingContact==="new"){
      setEditingContact(null);setContact(null);
      if(previousContact.current)await selectContact(previousContact.current);
    }else setContactForm(contactBaseline);
  }
  async function closePayer(){
    if(busy||payerDirty&&!await confirm({message:views("leaveDraft")}))return;
    setPayerEditing(false);resetMessages();
    if(editingPayer==="new"){
      setEditingPayer(null);setPayer(null);
      if(previousPayer.current)await selectPayer(previousPayer.current);
    }else setPayerForm(payerBaseline);
  }
  async function selectContact(id:string){
    const selection=++contactSelection.current;
    resetMessages();setContactEditing(false);setEditingContact(id);setContact(null);setLinks([]);
    try{
      const [detail,history]=await Promise.all([
        fetch("/api/contacts/"+id,{cache:"no-store"}).then(jsonResponse<Detail>),
        fetch("/api/contacts/"+id+"/links",{cache:"no-store"}).then(jsonResponse<StudentLink[]>),
      ]);
      if(selection!==contactSelection.current)return;
      if(detail.id!==id)throw new Error("CONTACT_ID_MISMATCH");
      setContact(detail);setLinks(history);
      setContactForm({
        displayName:detail.displayName,kind:detail.kind,
        email:detail.email??"",phone:detail.phone??"",
        preferredLocale:detail.preferredLocale??"",status:detail.status,
      });
    }catch{if(selection===contactSelection.current)setError(t("loadError"));}
  }
  async function saveContact(event:FormEvent){
    event.preventDefault();
    if(!contactForm.displayName.trim()||busy||
      (editingContact!=="new"&&(!contact||contact.id!==editingContact)))return;
    setBusy(true);resetMessages();
    try{
      const isNew=editingContact==="new";
      const target=isNew?"/api/contacts":"/api/contacts/"+editingContact;
      const payload={
        displayName:contactForm.displayName,kind:contactForm.kind,
        email:contactForm.email.trim()||null,phone:contactForm.phone.trim()||null,
        preferredLocale:contactForm.preferredLocale||null,
        ...(isNew?{}:{status:contactForm.status,expectedRevision:contact!.revision}),
        idempotencyKey:crypto.randomUUID(),
      };
      const saved=await fetch(target,{
        method:isNew?"POST":"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload),
      }).then(jsonResponse<Detail>);
      await reload();
      await selectContact(saved.id);
      setNotice(t(isNew?"contactCreated":"contactUpdated"));
    }catch{setError(t("saveError"));}
    finally{setBusy(false);}
  }
  async function linkStudent(event:FormEvent){
    event.preventDefault();
    if(!contact||!studentId||!relationship.trim()||busy)return;
    setBusy(true);resetMessages();
    try{
      await fetch("/api/students/"+studentId+"/contacts",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          contactId:contact.id,relationshipLabel:relationship,
          isLegalGuardian:isGuardian,mayReceiveMessages:mayMessage,
          emergencyPriority:priority?Number(priority):null,
          idempotencyKey:crypto.randomUUID(),
        }),
      }).then(jsonResponse<StudentLink>);
      setLinks(await fetch("/api/contacts/"+contact.id+"/links",
        {cache:"no-store"}).then(jsonResponse<StudentLink[]>));
      setRelationship("");setPriority("");setIsGuardian(false);setMayMessage(false);
      setNotice(t("linked"));
    }catch{setError(t("saveError"));}
    finally{setBusy(false);}
  }
  async function endLink(record:StudentLink){
    if(!contact||busy||!await confirm({message:t("endLinkConfirm")}))return;
    setBusy(true);resetMessages();
    try{
      await fetch("/api/students/"+record.studentId+"/contacts/"+record.id,{
        method:"DELETE",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({expectedRevision:record.revision,idempotencyKey:crypto.randomUUID()}),
      }).then(jsonResponse<StudentLink>);
      setLinks(await fetch("/api/contacts/"+contact.id+"/links",
        {cache:"no-store"}).then(jsonResponse<StudentLink[]>));
      setNotice(t("unlinkSuccess"));
    }catch{setError(t("saveError"));}
    finally{setBusy(false);}
  }
  async function selectPayer(id:string){
    const selection=++payerSelection.current;
    resetMessages();setPayerEditing(false);setEditingPayer(id);setPayer(null);
    try{
      const detail=await fetch("/api/billing-accounts/"+id,
        {cache:"no-store"}).then(jsonResponse<PayerDetail>);
      if(selection!==payerSelection.current)return;
      if(detail.id!==id)throw new Error("PAYER_ID_MISMATCH");
      setPayer(detail);
      setPayerForm({displayName:detail.displayName,accountKind:detail.accountKind,
        contactId:detail.contactId??"",status:detail.status});
    }catch{if(selection===payerSelection.current)setError(t("loadError"));}
  }
  async function savePayer(event:FormEvent){
    event.preventDefault();
    if(!payerForm.displayName.trim()||busy||(editingPayer!=="new"&&payer?.id!==editingPayer))return;
    setBusy(true);resetMessages();
    try{
      const isNew=editingPayer==="new";
      const target=isNew?"/api/billing-accounts":"/api/billing-accounts/"+editingPayer;
      const payload={
        displayName:payerForm.displayName,accountKind:payerForm.accountKind,
        contactId:payerForm.contactId||null,
        ...(isNew?{}:{status:payerForm.status,expectedRevision:payer!.revision}),
        idempotencyKey:crypto.randomUUID(),
      };
      const saved=await fetch(target,{
        method:isNew?"POST":"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload),
      }).then(jsonResponse<PayerDetail>);
      await reload();
      await selectPayer(saved.id);
      setNotice(t("payerSaved"));
    }catch{setError(t("saveError"));}
    finally{setBusy(false);}
  }

  function startContact(){
    previousContact.current=editingContact==="new"?null:editingContact;
    contactSelection.current++;resetMessages();setContactEditing(true);setEditingContact("new");setContact(null);
    setContactForm(emptyContact);setLinks([]);
  }
  function startPayer(){
    previousPayer.current=editingPayer==="new"?null:editingPayer;
    payerSelection.current++;resetMessages();setPayerEditing(true);setEditingPayer("new");setPayer(null);setPayerForm(emptyPayer);
  }
  return <div className="space-y-6" data-workspace-loading={loading||undefined}>
    <div className="coach-contact-mode" role="group" aria-label={t("title")}>
      <Button aria-pressed={mode==="contacts"} variant={mode==="contacts"?activeVariant:inactiveVariant} size="sm"
        onClick={()=>{setMode("contacts");resetMessages();}}><LibraryIcon name="people"/>{t("contacts")}</Button>
      <Button aria-pressed={mode==="billing"} variant={mode==="billing"?activeVariant:inactiveVariant} size="sm"
        onClick={()=>{setMode("billing");resetMessages();}}><LibraryIcon name="wallet"/>{t("payers")}</Button>
      <Button variant="ghost" size="sm" className="coach-icon" aria-label={t("refresh")} title={t("refresh")} onClick={()=>{setLoading(true);void reload();}}>
        <LibraryIcon name="restore"/>
      </Button>
    </div>
    {!loading&&!listAvailable&&<p role="alert" className="coach-attention-notice">{t("loadError")}</p>}
    {error&&!contactEditing&&!payerEditing&&<p role="alert" className="text-error text-sm">{error}</p>}
    {notice&&<p role="status" className="text-sm">{notice}</p>}
    {loading&&<p className="text-muted">{t("loading")}</p>}
    {mode==="contacts"&&<div className="ccp-contact-workspace" data-selected={editingContact!==null&&editingContact!=="new"}>
      <Card className="ccp-contact-master space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="sr-only">{t("allContacts")}</h2>
          {(loading||contacts.length>0||!listAvailable)&&<Button ref={contactTrigger} size="sm" className="ccp-create-trigger" disabled={busy||loading} onClick={startContact}><span aria-hidden="true" className="ccp-create-plus">+</span>{t("addContact")}</Button>}
        </div>
        {contacts.length>0&&<label className="coach-find"><LibraryIcon name="search"/><span className="sr-only">{t("searchContacts")}</span>
          <ArkInput className={control} type="search" dir="auto" placeholder={t("searchContacts")}
            maxLength={CONTACT_QUERY_MAX_LENGTH} value={contactQuery}
            onChange={e=>setContactQuery(e.target.value)}/>
        </label>}
        <p role="status" className="text-sm text-muted">
          {loading||!listAvailable||contacts.length===0?"":
            visibleContacts.length===0?t("noMatchingContacts"):
            contactQuery.trim()?t("contactMatches",{count:visibleContacts.length}):""}
        </p>
        {!loading&&listAvailable&&contacts.length===0&&<CompactEmptyState icon="people" message={t("emptyContacts")} action={<Button ref={contactTrigger} className="coach-create" disabled={busy} onClick={startContact}><LibraryIcon name="plus"/>{t("addContact")}</Button>}/>}
        <div className="space-y-1 max-h-[38rem] overflow-y-auto">
          {visibleContacts.map(c=><ArkButton key={c.id} type="button"
            className={"ccp-record-row "+
              (editingContact===c.id?"border border-primary":"")}
            aria-pressed={editingContact===c.id}
            onClick={()=>{void selectContact(c.id);}}>
            <span className="coach-monogram" aria-hidden="true">{Array.from(c.displayName.trim())[0]?.toLocaleUpperCase()}</span><div className="font-medium"><bdi dir="auto">{c.displayName}</bdi></div>
            <div className="text-muted">{t(c.kind)} · {t(c.status)}</div>
            {(duplicateNames.get(normalizedDisplayName(c.displayName))??0)>1&&
              <div className="break-all text-xs text-muted">{t("contactReference")}{" "}<bdi dir="ltr">{c.id}</bdi></div>}
          </ArkButton>)}
        </div>
      </Card>
      {editingContact!==null&&editingContact!=="new"&&<div className="ccp-contact-detail">
        <ArkButton type="button" className="ccp-contact-back ccp-quiet-action" disabled={busy} onClick={()=>{contactSelection.current++;setEditingContact(null);setContact(null);resetMessages();}}>{common("back")}</ArkButton>
        <Card className="space-y-4">
          {contact&&<div className="ccp-contact-identity"><div className="ccp-record-title"><div><h2><bdi dir="auto">{contact.displayName}</bdi></h2><p className="ccp-record-meta">{t(contact.kind)} · {t(contact.status)}</p></div><Button ref={contactEditTrigger} size="sm" disabled={busy} onClick={()=>setContactEditing(true)} aria-label={common("edit")} title={common("edit")}><LibraryIcon name="pencil"/></Button></div><dl><div><dt>{t("email")}</dt><dd dir="ltr">{contact.email||common("unknown")}</dd></div><div><dt>{t("phone")}</dt><dd dir="ltr">{contact.phone||common("unknown")}</dd></div><div><dt>{t("language")}</dt><dd>{contact.preferredLocale? t(contact.preferredLocale==="en"?"englishName":contact.preferredLocale==="he"?"hebrewName":"russianName"):t("defaultLanguage")}</dd></div></dl></div>}
          {editingContact!=="new"&&(!contact||contact.id!==editingContact)&&<p role="status" className="text-sm text-muted">{!error&&t("loading")}</p>}
        </Card>
        {editingContact!=="new"&&contact?.id===editingContact&&<Card className="space-y-4">
          <h2 className="font-semibold">{t("studentLinks")}</h2>
          <p className="text-sm text-muted">{t("notShared")}</p>
          {links.length===0?<p className="text-sm text-muted">{t("noLinks")}</p>:
            <div className="space-y-2">{links.map(link=><div key={link.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
              <div><bdi dir="auto">{students.find(x=>x.id===link.studentId)?.name??link.studentId}</bdi>
                <span className="text-muted"> · <bdi dir="auto">{link.relationshipLabel}</bdi></span>
                {link.activeTo&&<span className="text-muted"> · {t("archived")}</span>}
              </div>
              {!link.activeTo&&<Button size="sm" variant="ghost" disabled={busy}
                onClick={()=>{void endLink(link);}}>{t("unlink")}</Button>}
            </div>)}</div>}
          {contact.status==="active"&&<form className="space-y-3" onSubmit={event=>{void linkStudent(event);}}>
            <label className={label}>{t("student")}
              <ArkSelect className={control} value={studentId} required
                onChange={e=>setStudentId(e.target.value)}>
                <option value="">{t("student")}</option>
                {students.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
              </ArkSelect>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>{t("relationship")}
                <ArkInput className={control} required maxLength={80} value={relationship}
                  onChange={e=>setRelationship(e.target.value)}/>
              </label>
              <label className={label}>{t("priority")}
                <ArkInput className={control} type="number" min={1} max={20}
                  value={priority} onChange={e=>setPriority(e.target.value)}/>
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <ArkInput type="checkbox" checked={isGuardian}
                onChange={e=>setIsGuardian(e.target.checked)}/>{t("legalGuardian")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <ArkInput type="checkbox" checked={mayMessage}
                onChange={e=>setMayMessage(e.target.checked)}/>{t("mayMessage")}
            </label>
            <Button type="submit" disabled={busy||!studentId||!relationship.trim()}>
              {t("linkContact")}</Button>
          </form>}
          {contact.status==="archived"&&<p className="text-sm text-muted">{t("archiveHint")}</p>}
        </Card>}
      </div>}
    </div>}
    {mode==="billing"&&<div className="ccp-contact-workspace" data-selected={editingPayer!==null&&editingPayer!=="new"}>
      <Card className="ccp-contact-master space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="sr-only">{t("allPayers")}</h2>
          {(loading||payers.length>0||!listAvailable)&&<Button ref={payerTrigger} size="sm" className="ccp-create-trigger" disabled={busy||loading} onClick={startPayer}><span aria-hidden="true" className="ccp-create-plus">+</span>{t("addPayer")}</Button>}
        </div>
        {!loading&&listAvailable&&payers.length===0&&<CompactEmptyState icon="wallet" message={t("emptyPayers")} action={<Button ref={payerTrigger} className="coach-create" disabled={busy} onClick={startPayer}><LibraryIcon name="plus"/>{t("addPayer")}</Button>}/>}
        <div className="space-y-1 max-h-[38rem] overflow-y-auto">
          {payers.map(p=><ArkButton key={p.id} type="button"
            className={"ccp-record-row "+
              (editingPayer===p.id?"border border-primary":"")}
            aria-pressed={editingPayer===p.id} onClick={()=>{void selectPayer(p.id);}}>
            <span className="coach-monogram"><LibraryIcon name="wallet"/></span><div className="font-medium"><bdi dir="auto">{p.displayName}</bdi></div>
            <div className="text-muted">{t(p.accountKind)} · {t(p.status)}</div>
          </ArkButton>)}
        </div>
      </Card>
      {editingPayer!==null&&editingPayer!=="new"&&<div className="ccp-contact-detail">
      <ArkButton type="button" className="ccp-contact-back ccp-quiet-action" disabled={busy} onClick={()=>{payerSelection.current++;setEditingPayer(null);setPayer(null);resetMessages();}}>{common("back")}</ArkButton>
      <Card className="space-y-4">
        {payer&&payer.id===editingPayer&&<div className="ccp-contact-identity"><div className="ccp-record-title"><div><h2><bdi dir="auto">{payer.displayName}</bdi></h2><p className="ccp-record-meta">{t(payer.accountKind)} · {t(payer.status)}</p></div><Button ref={payerEditTrigger} size="sm" disabled={busy} onClick={()=>setPayerEditing(true)} aria-label={common("edit")} title={common("edit")}><LibraryIcon name="pencil"/></Button></div><dl><div><dt>{t("linkedContact")}</dt><dd><bdi dir="auto">{payer.contactId?(contacts.find(c=>c.id===payer.contactId)?.displayName??common("unknown")):t("noPayerContact")}</bdi></dd></div></dl></div>}
        {!payer&&editingPayer!=="new"&&!error&&<p role="status">{t("loading")}</p>}
        <p className="text-sm text-muted">{t("billingNotice")}</p>
      </Card></div>}
    </div>}
    <RecordDialog open={contactEditing} title={editingContact==="new"?t("addContact"):t("editContact")} busy={busy} dirty={contactDirty}
      onClose={()=>void closeContact()} finalFocusEl={()=>editingContact==="new"?contactTrigger.current:contactEditTrigger.current}>
      <form className="ccp-record-form" onSubmit={event=>{void saveContact(event);}}>
            <label className={label}>{t("contactName")}
              <ArkInput className={control} required maxLength={160}
                value={contactForm.displayName}
                onChange={e=>setContactForm({...contactForm,displayName:e.target.value})}/>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>{t("kind")}
                <ArkSelect className={control} value={contactForm.kind}
                  onChange={e=>setContactForm({...contactForm,kind:e.target.value as ContactForm["kind"]})}>
                  <option value="person">{t("person")}</option>
                  <option value="organization">{t("organization")}</option>
                </ArkSelect>
              </label>
              {editingContact!=="new"&&<label className={label}>{t("status")}
                <ArkSelect className={control} value={contactForm.status}
                  onChange={e=>setContactForm({...contactForm,status:e.target.value as ContactForm["status"]})}>
                  <option value="active">{t("active")}</option>
                  <option value="archived">{t("archived")}</option>
                </ArkSelect>
              </label>}
              <label className={label}>{t("email")}
                <ArkInput className={control} type="email" dir="ltr" maxLength={320}
                  value={contactForm.email}
                  onChange={e=>setContactForm({...contactForm,email:e.target.value})}/>
              </label>
              <label className={label}>{t("phone")}
                <ArkInput className={control} type="tel" dir="ltr" maxLength={80}
                  value={contactForm.phone}
                  onChange={e=>setContactForm({...contactForm,phone:e.target.value})}/>
              </label>
              <label className={label}>{t("language")}
                <ArkSelect className={control} value={contactForm.preferredLocale}
                  onChange={e=>setContactForm({...contactForm,preferredLocale:e.target.value as ContactForm["preferredLocale"]})}>
                  <option value="">{t("defaultLanguage")}</option>
                  <option value="en">{t("englishName")}</option>
                  <option value="he">{t("hebrewName")}</option>
                  <option value="ru">{t("russianName")}</option>
                </ArkSelect>
              </label>
            </div>
            <p className="text-sm text-muted">{t("notShared")}</p>
            {error&&<p role="alert" className="text-error text-sm">{error}</p>}
            <div className="ccp-record-dialog-actions">
              <Button type="submit" disabled={busy||(!contact&&editingContact!=="new")}>
                {busy?t("saving"):t("save")}
              </Button>
              <Button type="button" variant={inactiveVariant} disabled={busy} onClick={()=>void closeContact()}>{t("cancel")}</Button>
            </div>
          </form>
    </RecordDialog>
    <RecordDialog open={payerEditing} title={editingPayer==="new"?t("addPayer"):t("editPayer")} busy={busy} dirty={payerDirty}
      onClose={()=>void closePayer()} finalFocusEl={()=>editingPayer==="new"?payerTrigger.current:payerEditTrigger.current}>
      <form className="ccp-record-form" onSubmit={event=>{void savePayer(event);}}>
          <label className={label}>{t("billingName")}
            <ArkInput className={control} required maxLength={160}
              value={payerForm.displayName}
              onChange={e=>setPayerForm({...payerForm,displayName:e.target.value})}/>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>{t("kind")}
              <ArkSelect className={control} value={payerForm.accountKind}
                onChange={e=>setPayerForm({...payerForm,accountKind:e.target.value as PayerForm["accountKind"]})}>
                <option value="person">{t("person")}</option>
                <option value="organization">{t("organization")}</option>
              </ArkSelect>
            </label>
            <label className={label}>{t("linkedContact")}
              <ArkSelect className={control} value={payerForm.contactId}
                onChange={e=>setPayerForm({...payerForm,contactId:e.target.value})}>
                <option value="">{t("noPayerContact")}</option>
                {contacts.map(c=><option value={c.id} key={c.id}>{c.displayName}</option>)}
              </ArkSelect>
            </label>
            {editingPayer!=="new"&&<label className={label}>{t("status")}
              <ArkSelect className={control} value={payerForm.status}
                onChange={e=>setPayerForm({...payerForm,status:e.target.value as PayerForm["status"]})}>
                <option value="active">{t("active")}</option>
                <option value="archived">{t("archived")}</option>
              </ArkSelect>
            </label>}
          </div>
          <p className="text-sm text-muted">{t("billingNotice")}</p>
          {error&&<p role="alert" className="text-error text-sm">{error}</p>}
          <div className="ccp-record-dialog-actions">
            <Button type="submit" disabled={busy||(!payer&&editingPayer!=="new")}>
              {busy?t("saving"):t("save")}
            </Button>
            <Button type="button" variant={inactiveVariant} disabled={busy} onClick={()=>void closePayer()}>{t("cancel")}</Button>
          </div>
        </form>
    </RecordDialog>
  </div>;
}
