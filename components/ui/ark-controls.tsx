"use client";
import {ark} from "@ark-ui/react/factory";
import {Field} from "@ark-ui/react/field";
import {useCheckbox} from "@ark-ui/react/checkbox";
import {forwardRef,type ComponentPropsWithoutRef} from "react";

type InputProps=ComponentPropsWithoutRef<"input">;
/** Use Ark's checkbox machine while retaining the visible native input for
 * existing wrapping labels, constraint validation and form submission. */
const CheckboxInput=forwardRef<HTMLInputElement,InputProps>(
 ({checked,defaultChecked,disabled,required,readOnly,name,form,value,className="",style,...props},ref)=>{
  const checkbox=useCheckbox({checked,defaultChecked,disabled,required,readOnly,name,form,
   value:typeof value==="string"?value:undefined});
  // This adapter renders the input itself, not Ark's hidden-label composite.
  // The outer Field/HTML label supplies its accessible name.
  const {style: _hidden,"aria-labelledby":_label,defaultChecked:_initial,...control}=checkbox.getHiddenInputProps();
  return <ark.input {...control} {...props} ref={ref} checked={checked}
   defaultChecked={checked===undefined?defaultChecked:undefined}
   value={value} className={"ccp-ark-field ccp-ark-checkbox-input "+className} style={style}/>;
 });
CheckboxInput.displayName="CheckboxInput";

/** One foundation for form controls. Ark Field's native inputs/selects retain
 * browser autofill, mobile date/time entry, labels and form semantics. */
export const ArkButton=forwardRef<HTMLButtonElement,ComponentPropsWithoutRef<"button">>(
 ({className="",...props},ref)=><ark.button ref={ref} className={"ccp-ark-button "+className} {...props}/>);
export const ArkInput=forwardRef<HTMLInputElement,InputProps>(
 ({className="",...props},ref)=>props.type==="checkbox"
  ?<CheckboxInput ref={ref} className={className} {...props}/>
  :<Field.Input ref={ref} className={"ccp-ark-field "+className} {...props}/>);
export const ArkSelect=forwardRef<HTMLSelectElement,ComponentPropsWithoutRef<"select">>(
 ({className="",...props},ref)=><Field.Select ref={ref} className={"ccp-ark-field "+className} {...props}/>);
export const ArkTextarea=forwardRef<HTMLTextAreaElement,ComponentPropsWithoutRef<"textarea">>(
 ({className="",...props},ref)=><Field.Textarea ref={ref} className={"ccp-ark-field "+className} {...props}/>);
ArkButton.displayName="ArkButton";
ArkInput.displayName="ArkInput";
ArkSelect.displayName="ArkSelect";
ArkTextarea.displayName="ArkTextarea";
