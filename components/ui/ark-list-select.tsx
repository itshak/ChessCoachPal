"use client";

import {Children,forwardRef,isValidElement,useId,useLayoutEffect,useMemo,useRef,type ComponentPropsWithoutRef,type ReactNode} from "react";
import {useLocale} from "next-intl";
import {LocaleProvider} from "@ark-ui/react/locale";
import {Portal} from "@ark-ui/react/portal";
import {Select, createListCollection} from "@ark-ui/react/select";

type Item={value:string;label:string;disabled?:boolean};
type OptionProps=ComponentPropsWithoutRef<"option">;
type Props=Omit<ComponentPropsWithoutRef<"select">,"onChange"|"value"|"defaultValue"|"multiple"|"size"> & {
 value?:string|number;defaultValue?:string|number;onValueChange?:(value:string)=>void;label?:string;
};
function optionText(children:ReactNode):string{
 return Children.toArray(children).map(child=>typeof child==="string"||typeof child==="number"?String(child):isValidElement<{children?:ReactNode}>(child)?optionText(child.props.children):"").join("");
}
function readOptions(children:ReactNode):Item[]{
 const items:Item[]=[];
 Children.forEach(children,child=>{
  if(!isValidElement<OptionProps>(child))return;
  if(child.type==="option"){
   const label=child.props.label??optionText(child.props.children);
   items.push({value:String(child.props.value??label),label,disabled:child.props.disabled});
  }else if(child.props.children)items.push(...readOptions(child.props.children));
 });
 return items;
}

/** Shared composite for ordinary selects. Ark owns keyboard navigation,
 * focus, dismissal, collision positioning and native form submission. */
export const ArkCompositeSelect=forwardRef<HTMLButtonElement,Props>(function ArkCompositeSelect(
 {children,id,className="",value,defaultValue,onValueChange,disabled,required,name,form,autoComplete,label,
  "aria-label":ariaLabel,"aria-labelledby":labelledBy,"aria-describedby":describedBy,...attributes},ref){
 const locale=useLocale(),generatedId=useId(),triggerId=id??generatedId+"-trigger";
 const trigger=useRef<HTMLButtonElement|null>(null);
 const items=useMemo(()=>readOptions(children),[children]);
 const collection=useMemo(()=>createListCollection({items}),[items]);
 const controlled=value===undefined?undefined:[String(value)];
 const initial=defaultValue!==undefined?[String(defaultValue)]:items.length?[items.find(item=>!item.disabled)?.value??items[0].value]:[];
 // Existing screens use both wrapping labels and explicit htmlFor. Exclude
 // the selected value from the label text; preserve existing accessible names.
 useLayoutEffect(()=>{
  const el=trigger.current;
  if(!el||ariaLabel||label||labelledBy)return;
  const texts=Array.from(el.labels??[]).map(node=>{
   const clone=node.cloneNode(true) as HTMLElement;
   clone.querySelectorAll("[data-ccp-select]").forEach(control=>control.remove());
   return clone.textContent?.trim()??"";
  }).filter(Boolean);
  if(texts.length)el.setAttribute("aria-label",texts.join(" "));
 });
 const setTrigger=(node:HTMLButtonElement|null)=>{
  trigger.current=node;
  if(typeof ref==="function")ref(node);else if(ref)ref.current=node;
 };
 // Keep public data attributes available on the trigger and the native
 // form field where legacy DOM callers query select[data-*].
 const dataAttributes=Object.fromEntries(Object.entries(attributes).filter(([key])=>key.startsWith("data-")&&key!=="data-testid"));
 return <LocaleProvider locale={locale}>
  <Select.Root asChild id={generatedId} ids={{trigger:triggerId}} collection={collection}
   value={controlled} defaultValue={initial} onValueChange={details=>onValueChange?.(details.value[0]??"")}
   disabled={disabled} required={required} name={name} form={form} autoComplete={autoComplete}
   positioning={{sameWidth:true,fitViewport:true,placement:"bottom-start",gutter:6}}
   lazyMount unmountOnExit>
   <span data-ccp-select="" className="ccp-ark-select-root">
    {label&&<Select.Label className="block text-sm font-medium mb-1">{label}</Select.Label>}
    <Select.Control asChild><span className="ccp-ark-select-control">
     <Select.Trigger ref={setTrigger} data-ccp-select-trigger="" className={"ccp-ark-list-trigger ccp-ark-field "+className}
      aria-label={ariaLabel??label} aria-labelledby={labelledBy??(label?undefined:"")} aria-describedby={describedBy}
      {...dataAttributes} data-testid={(attributes as Record<string,unknown>)["data-testid"] as string|undefined}>
      <Select.ValueText className="min-w-0 truncate text-start"/>
      <Select.Indicator aria-hidden="true" className="shrink-0">
       <svg viewBox="0 0 16 16" width="18" height="18" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </Select.Indicator>
     </Select.Trigger>
    </span></Select.Control>
    <Select.HiddenSelect data-ccp-select-native="" {...dataAttributes}/>
    <Portal>
     <Select.Positioner className="ccp-ark-list-positioner">
      <Select.Content className="ccp-ark-list-content">
       {collection.items.map(item=><Select.Item key={item.value} item={item} className="ccp-ark-list-item" data-ccp-option-value={item.value}>
        <Select.ItemText className="min-w-0"><bdi dir="auto">{item.label}</bdi></Select.ItemText>
        <Select.ItemIndicator aria-hidden="true">✓</Select.ItemIndicator>
       </Select.Item>)}
      </Select.Content>
     </Select.Positioner>
    </Portal>
   </span>
  </Select.Root>
 </LocaleProvider>;
});

export function ArkListSelect({label,value,options,onValueChange,disabled=false,id}:{
 label:string;value:string;options:readonly string[];
 onValueChange:(value:string)=>void;disabled?:boolean;id?:string;
}){
 return <ArkCompositeSelect label={label} value={value} onValueChange={onValueChange}
  disabled={disabled} id={id} className="w-full">
  {options.map(option=><option key={option} value={option}>{option}</option>)}
 </ArkCompositeSelect>;
}
