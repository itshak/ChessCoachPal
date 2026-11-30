"use client";
import {ark} from "@ark-ui/react/factory";
import {forwardRef,type ComponentPropsWithoutRef} from "react";

/** Basic controls keep native form, label, autofill and keyboard semantics.
 * Composite controls (dialogs, checkboxes, disclosures, menus) use the
 * corresponding Ark state-machine components at the interaction boundary. */
export const ArkButton=forwardRef<HTMLButtonElement,ComponentPropsWithoutRef<"button">>(
 ({className="",...props},ref)=><ark.button ref={ref} className={"ccp-ark-button "+className} {...props}/>);
export const ArkInput=forwardRef<HTMLInputElement,ComponentPropsWithoutRef<"input">>(
 ({className="",...props},ref)=><ark.input ref={ref} className={"ccp-ark-field "+className} {...props}/>);
export const ArkSelect=forwardRef<HTMLSelectElement,ComponentPropsWithoutRef<"select">>(
 ({className="",...props},ref)=><ark.select ref={ref} className={"ccp-ark-field "+className} {...props}/>);
export const ArkTextarea=forwardRef<HTMLTextAreaElement,ComponentPropsWithoutRef<"textarea">>(
 ({className="",...props},ref)=><ark.textarea ref={ref} className={"ccp-ark-field "+className} {...props}/>);
ArkButton.displayName="ArkButton";
ArkInput.displayName="ArkInput";
ArkSelect.displayName="ArkSelect";
ArkTextarea.displayName="ArkTextarea";
