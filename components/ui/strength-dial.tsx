"use client";
import {useRef,useState,useEffect,type PointerEvent,type KeyboardEvent} from "react";
import "./strength-dial.css";
type Props={value:number|null;label:string;unsetLabel:string;disabled?:boolean;max?:number;entry?:boolean;decimals?:number;locale?:string;readOnly?:boolean;allowClear?:boolean;editing?:boolean;onEditingChange?:(active:boolean)=>void;onCommit:(value:number|null)=>void};
const START=135,SWEEP=270;
export function gradeColor(value:number,max=10){return value<=0?"#8b8c9e":"hsl("+Math.round(8+(value-1)*132/Math.max(1,max-1))+" 76% 51%)";}
const point=(angle:number,r:number)=>[60+Math.cos(angle*Math.PI/180)*r,60+Math.sin(angle*Math.PI/180)*r] as const;
function segment(i:number,max:number){const span=SWEEP/max,a=point(START+i*span+6,46),b=point(START+(i+1)*span-6,46);return "M"+a.join(" ")+" A46 46 0 0 1 "+b.join(" ");}
function polar(e:PointerEvent<HTMLDivElement>){const r=e.currentTarget.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;return {angle:(Math.atan2(y,x)*180/Math.PI-START+720)%360,radial:Math.hypot(x,y)/Math.min(r.width,r.height)};}
function step(angle:number,max:number){if(angle>SWEEP)return angle>315?1:max;return Math.max(1,Math.min(max,Math.floor(angle/(SWEEP/max))+1));}
export function StrengthDial({value,label,unsetLabel,disabled=false,max=10,entry=false,decimals=0,locale,readOnly=false,allowClear=true,editing,onEditingChange,onCommit}:Props){
 const [internal,setInternal]=useState(false),[preview,setPreview]=useState<number|null|undefined>(),[dragging,setDragging]=useState(false);
 const activeEdit=editing??internal,root=useRef<HTMLDivElement>(null);
 const drag=useRef<{id:number;startX:number;startY:number;startValue:number;center:boolean;next:number|null;wasEditing:boolean;moved:boolean}|null>(null);
 const shown=activeEdit&&!readOnly&&preview!==undefined?preview:value,active=shown??0;
 const format=(n:number|null)=>n===null?"—":new Intl.NumberFormat(locale,{minimumFractionDigits:decimals,maximumFractionDigits:decimals,useGrouping:false}).format(n);
 const knob=point(START+(Math.max(1,active)-.5)*SWEEP/max,46);
 function activate(v:boolean){setInternal(v);onEditingChange?.(v);if(!v)setPreview(undefined);}
 useEffect(()=>{if(!activeEdit)return;function outside(e:globalThis.PointerEvent){if(e.target instanceof Node&&!root.current?.parentElement?.contains(e.target)){setInternal(false);onEditingChange?.(false);setPreview(undefined);}}document.addEventListener("pointerdown",outside);return()=>document.removeEventListener("pointerdown",outside);},[activeEdit,onEditingChange]);
 function commit(next:number|null){activate(false);if(!disabled&&!readOnly&&next!==value)onCommit(next);}
 function begin(e:PointerEvent<HTMLDivElement>){
  if(disabled||e.button!==0||drag.current)return;
  e.preventDefault();e.currentTarget.focus({preventScroll:true});
  if(readOnly){activate(!activeEdit);return;}
  const p=polar(e),center=p.radial<.24;
  drag.current={id:e.pointerId,startX:e.clientX,startY:e.clientY,startValue:value??1,center,next:activeEdit&&!center?step(p.angle,max):value,wasEditing:activeEdit,moved:false};
  activate(true);e.currentTarget.setPointerCapture(e.pointerId);setDragging(true);
 }
 function move(e:PointerEvent<HTMLDivElement>){
  if(disabled||readOnly||!activeEdit)return;
  const p=polar(e),d=drag.current;
  if(d&&d.id===e.pointerId){
   const distance=Math.hypot(e.clientX-d.startX,e.clientY-d.startY);
   if(distance<5&&!d.moved)return;
   d.moved=true;
   if(d.center){const delta=(e.clientX-d.startX)-(e.clientY-d.startY);d.next=Math.max(1,Math.min(max,d.startValue+Math.round(delta/14)));}
   else if(p.radial>=.13)d.next=step(p.angle,max);
   setPreview(d.next??undefined);
  }else if(e.pointerType==="mouse"&&p.radial>=.24){setPreview(step(p.angle,max));}
 }
 function end(e:PointerEvent<HTMLDivElement>,cancel=false){
  const d=drag.current;if(!d||d.id!==e.pointerId)return;
  drag.current=null;setDragging(false);
  if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  if(cancel){activate(false);return;}
  if(d.moved||d.wasEditing&&!d.center)commit(d.next);
  else if(d.wasEditing&&d.center)activate(false);
  else setPreview(undefined);
 }
 function key(e:KeyboardEvent<HTMLDivElement>){
  if(disabled)return;
  if(e.key==="Escape"){if(activeEdit){e.preventDefault();e.stopPropagation();activate(false);}return;}
  if(e.key==="Enter"||e.key===" "){e.preventDefault();if(!activeEdit)activate(true);else if(preview!==undefined)commit(preview);else activate(false);return;}
  if(readOnly||!activeEdit)return;
  const current=preview===undefined?value:preview;
  let next:number|null;
  switch(e.key){case "ArrowRight":case "ArrowUp":next=Math.min(max,(current??0)+1);break;case "ArrowLeft":case "ArrowDown":next=Math.max(1,(current??2)-1);break;case "Home":next=1;break;case "End":next=max;break;case "Delete":case "Backspace":if(!allowClear)return;next=null;break;default:return;}
  e.preventDefault();setPreview(next);
 }
 return <div ref={root} className="ccp-direct-dial" data-unset={shown===null||undefined} data-focus-entry={entry||undefined} role="slider" tabIndex={disabled?-1:0} aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={shown??0} aria-valuetext={shown===null?unsetLabel:format(shown)+" / "+max} aria-disabled={disabled} aria-readonly={readOnly} title={label+" · "+(value===null?unsetLabel:format(value))} data-editing={activeEdit} data-dragging={dragging} style={{"--grade-color":gradeColor(active,max)} as React.CSSProperties}
  onPointerDown={begin} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onPointerLeave={()=>{if(!drag.current)setPreview(undefined)}} onKeyDown={key}>
  <svg viewBox="0 0 120 120" aria-hidden="true">
   {Array.from({length:max},(_,i)=><path key={i} className="ccp-dial-segment" style={{stroke:gradeColor(i+1,max)}} data-lit={i+1<=active} d={segment(i,max)} fill="none" strokeWidth="8" strokeLinecap="round"/>)}
   {active>0&&active<max&&active%1!==0&&<path className="ccp-dial-segment" data-lit={true} d={segment(Math.floor(active),max)} fill="none" stroke={gradeColor(Math.ceil(active),max)} strokeWidth="8" strokeLinecap="round" pathLength="100" strokeDasharray={((active%1)*100)+" 100"}/>}
   {active>0&&<circle className="ccp-dial-knob" cx={knob[0]} cy={knob[1]} r="5"/>}
   <path className="ccp-dial-glyph" d={readOnly?"M54 87h12 M60 81v12":"M52 91h16 M55 86l5-5 5 5"} fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
  <span className="ccp-dial-number" data-decimal={decimals>0} aria-hidden="true">{shown===null&&!readOnly&&!disabled?"+":format(shown)}</span>
 </div>;
}
