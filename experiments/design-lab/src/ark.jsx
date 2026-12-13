import {Combobox,createListCollection} from "@ark-ui/react/combobox";
import {Dialog} from "@ark-ui/react/dialog";
import {Menu} from "@ark-ui/react/menu";
import {Field} from "@ark-ui/react/field";
import {Checkbox} from "@ark-ui/react/checkbox";
import {LocaleProvider} from "@ark-ui/react/locale";
import {Portal} from "@ark-ui/react/portal";
import {useMemo,useState,useRef} from "react";
export function Provider({locale,children}) {return <LocaleProvider locale={locale}>{children}</LocaleProvider>;}
export function Picker({label,items,onPick}) {
  const [query,setQuery]=useState("");
  const collection=useMemo(()=>createListCollection({items:items.filter(i=>i.label.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(i=>({label:i.label,value:i.id}))}),[items,query]);
  return <Combobox.Root collection={collection} onInputValueChange={e=>setQuery(e.inputValue)} onValueChange={e=>{if(e.value[0])onPick(e.value[0]);}}>
    <Combobox.Label>{label}</Combobox.Label><Combobox.Control className="combo"><Combobox.Input/><Combobox.Trigger aria-label={label+" options"}>⌄</Combobox.Trigger></Combobox.Control>
    <Combobox.Positioner className="positioner"><Combobox.Content className="popup">{collection.items.map(item=><Combobox.Item className="option" key={item.value} item={item}><Combobox.ItemText>{item.label}</Combobox.ItemText></Combobox.Item>)}</Combobox.Content></Combobox.Positioner>
  </Combobox.Root>;
}
export function Actions({label,items,onPick}) {
  return <Menu.Root onSelect={e=>onPick(e.value)}><Menu.Trigger type="button">{label}</Menu.Trigger><Menu.Positioner className="positioner"><Menu.Content className="popup">{items.map(i=><Menu.Item className="option" key={i.id} value={i.id}>{i.label}</Menu.Item>)}</Menu.Content></Menu.Positioner></Menu.Root>;
}
export function ActionGlyph({kind}){return <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={kind==="save"?"m5 12 4 4L19 6":"M6 6l12 12M18 6 6 18"}/></svg>}
export function IconAction({kind,label,className="",...props}){return <button {...props} className={"review-action "+className} data-action={kind} aria-label={label} title={label}><ActionGlyph kind={kind}/></button>}
export function Modal({open,onOpenChange,label,children,returnFocus,closeLabel="Close"}) {
  const content=useRef(null);
  return <Dialog.Root open={open} onOpenChange={e=>onOpenChange(e.open)} closeOnEscape initialFocusEl={()=>content.current?.querySelector('input:not([type="hidden"]):not([type="file"]),textarea,select,[role="combobox"]')||null} finalFocusEl={()=>returnFocus?.current||null} lazyMount unmountOnExit><Portal><Dialog.Backdrop className="backdrop"/><Dialog.Positioner className="ark-dialog-positioner"><Dialog.Content ref={content} className="modal ark-dialog"><header className="review-dialog-header"><Dialog.Title>{label}</Dialog.Title><Dialog.CloseTrigger type="button" className="review-action" data-action="cancel" aria-label={closeLabel} title={closeLabel}><ActionGlyph kind="cancel"/></Dialog.CloseTrigger></header>{children}</Dialog.Content></Dialog.Positioner></Portal></Dialog.Root>;
}
export function Objective({label,value,onChange,invalid,error}) {
  return <Field.Root invalid={invalid} required><Field.Label>{label}</Field.Label><Field.Input value={value} onChange={e=>onChange(e.target.value)}/><Field.ErrorText>{error}</Field.ErrorText></Field.Root>;
}
export function Check({label,checked,onChange}) {
  return <Checkbox.Root className="check" checked={checked} onCheckedChange={e=>onChange(e.checked===true)}><Checkbox.HiddenInput/><Checkbox.Control><Checkbox.Indicator>✓</Checkbox.Indicator></Checkbox.Control><Checkbox.Label>{label}</Checkbox.Label></Checkbox.Root>;
}

export function AnchoredActions({triggerRef,label,trigger,items,onPick}){return <Menu.Root positioning={{placement:"bottom-end",gutter:6}} onSelect={e=>onPick(e.value)}><Menu.Trigger ref={triggerRef} type="button" className="review-symbol-button" aria-label={label} title={label}>{trigger}</Menu.Trigger><Portal><Menu.Positioner className="review-more-positioner"><Menu.Content className="review-more-menu">{items.map(i=><Menu.Item key={i.id} value={i.id} className="review-more-item">{i.icon}<span>{i.label}</span></Menu.Item>)}</Menu.Content></Menu.Positioner></Portal></Menu.Root>;}
