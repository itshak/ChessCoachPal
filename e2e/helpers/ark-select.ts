import type {Locator,Page} from "@playwright/test";

/** Native backing field is used only for state/option assertions; selections
 * themselves always go through the actual visible Ark popup. */
export function selectBacking<T extends Locator|Page>(control:T):T{
 if(!("page" in control))return control;
 const locator=control as Locator,page=locator.page();
 return locator.and(page.locator(":not([data-ccp-select-trigger])")).or(
  locator.locator("xpath=ancestor::*[@data-ccp-select][1]").locator("select[data-ccp-select-native]")
 ) as T;
}
export function visibleSelect(control:Locator):Locator{
 const page=control.page();
 return control.and(page.locator(":not(select[data-ccp-select-native])")).or(
  control.locator("xpath=ancestor::*[@data-ccp-select][1]").locator("[data-ccp-select-trigger]")
 );
}
type Choice=string|{value?:string;label?:string;index?:number};
export async function chooseOption(control:Locator,choice:Choice,options?:{timeout?:number}){
 await control.waitFor({state:"attached",timeout:options?.timeout});
 const trigger=visibleSelect(control);
 if(await trigger.getAttribute("data-ccp-select-trigger")===null){
  await control.selectOption(choice,options);
  return;
 }
 await trigger.click(options);
 const contentId=await trigger.getAttribute("aria-controls");
 if(!contentId)throw new Error("Ark select has no controlled list");
 const list=trigger.page().locator("[id="+JSON.stringify(contentId)+"]");
 const item=typeof choice==="string"?list.locator("[data-ccp-option-value="+JSON.stringify(choice)+"]"):
  choice.value!==undefined?list.locator("[data-ccp-option-value="+JSON.stringify(choice.value)+"]"):
  choice.label!==undefined?list.getByRole("option",{name:choice.label,exact:true}):list.getByRole("option").nth(choice.index??0);
 await item.click(options);
}
