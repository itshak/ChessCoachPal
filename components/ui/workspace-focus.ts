"use client";
export const focusable='button:not(:disabled),a[href],input:not(:disabled):not([type="hidden"]),select:not(:disabled),textarea:not(:disabled),[tabindex="0"],summary';
export function available(node:HTMLElement|null|undefined):node is HTMLElement{
 return !!node&&node.isConnected&&!node.matches(':disabled,[aria-disabled="true"]')&&!node.closest('[hidden],[inert],[aria-hidden="true"]')&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=="hidden";
}
export function focusElement(node:HTMLElement|null|undefined){
 if(!available(node))return false;
 node.scrollIntoView({block:"nearest",inline:"nearest"});node.focus({preventScroll:true});return document.activeElement===node;
}
export function firstAvailable(root:ParentNode|null|undefined,selector=focusable){return root?Array.from(root.querySelectorAll<HTMLElement>(selector)).find(available):undefined;}
export function rowTarget<T extends HTMLElement>(row:T,rows:T[],key:string){
 const i=rows.indexOf(row);if(i<0)return undefined;
 if(key==="Home")return rows[0];if(key==="End")return rows[rows.length-1];
 if(key==="ArrowDown")return rows[Math.min(rows.length-1,i+1)];if(key==="ArrowUp")return rows[Math.max(0,i-1)];
 return undefined;
}
export function textEditing(node:HTMLElement){return !!node.closest('input,textarea,select,[contenteditable="true"],[role="combobox"]');}
export function nestedEscape(node:HTMLElement){
 return !!node.closest('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[aria-expanded="true"],[data-editing="true"]')||
 (node instanceof HTMLInputElement&&node.type==="search"&&!!node.value);
}
export function modalOpen(){return !!firstAvailable(document,'[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]');}
export function enterPane(pane:HTMLElement|null|undefined){return focusElement(firstAvailable(pane,'[data-focus-entry]'))||focusElement(firstAvailable(pane));}
