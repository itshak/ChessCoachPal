"use client";

import {useMemo,type Ref} from "react";
import {useLocale} from "next-intl";
import {LocaleProvider} from "@ark-ui/react/locale";
import {Portal} from "@ark-ui/react/portal";
import {Select, createListCollection} from "@ark-ui/react/select";

/** Use the Ark composite for long lists that require predictable scrolling,
 * keyboard typeahead, and collision-aware positioning on every platform. */
export function ArkListSelect({label,value,options,onValueChange,disabled=false,id,triggerRef}:{
  label:string; value:string; options:readonly string[];
  onValueChange:(value:string)=>void; disabled?:boolean; id?:string; triggerRef?:Ref<HTMLButtonElement>;
}) {
  const locale=useLocale();
  const collection=useMemo(()=>createListCollection({
    items:options.map(value=>({label:value,value})),
  }),[options]);
  return <LocaleProvider locale={locale}>
    <Select.Root id={id} collection={collection} value={value?[value]:[]}
      onValueChange={details=>{if(details.value[0])onValueChange(details.value[0]);}}
      disabled={disabled} positioning={{sameWidth:true,placement:"bottom-start",gutter:4}}
      lazyMount unmountOnExit>
      <Select.Label className="block text-xs font-semibold text-muted mb-1">{label}</Select.Label>
      <Select.Control>
        <Select.Trigger ref={triggerRef} className="ccp-ark-list-trigger ccp-ark-field">
          <Select.ValueText className="min-w-0 truncate text-start"/>
          <Select.Indicator aria-hidden="true" className="shrink-0">
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Select.Indicator>
        </Select.Trigger>
      </Select.Control>
      <Portal>
        <Select.Positioner className="ccp-ark-list-positioner">
          <Select.Content className="ccp-ark-list-content">
            {collection.items.map(item=><Select.Item key={item.value} item={item} className="ccp-ark-list-item">
              <Select.ItemText>{item.label}</Select.ItemText>
              <Select.ItemIndicator aria-hidden="true">✓</Select.ItemIndicator>
            </Select.Item>)}
          </Select.Content>
        </Select.Positioner>
      </Portal>
    </Select.Root>
  </LocaleProvider>;
}
