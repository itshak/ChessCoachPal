"use client";
import {useRef,useState,type PointerEvent,type KeyboardEvent} from "react";
import "./strength-dial.css";

type Props={value:number|null;label:string;unsetLabel:string;disabled?:boolean;onCommit:(value:number|null)=>void};
const START=135,SWEEP=270;
const point=(angle:number,r:number)=>[60+Math.cos(angle*Math.PI/180)*r,60+Math.sin(angle*Math.PI/180)*r] as const;
function segment(i:number){const a=point(START+i*27+6,46),b=point(START+(i+1)*27-6,46);return "M"+a.join(" ")+" A46 46 0 0 1 "+b.join(" ");}
function polar(e:PointerEvent<HTMLDivElement>){const r=e.currentTarget.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;return {angle:(Math.atan2(y,x)*180/Math.PI-START+720)%360,radial:Math.hypot(x,y)/Math.min(r.width,r.height)};}
function step(angle:number){if(angle>SWEEP)return angle>315?1:10;return Math.max(1,Math.min(10,Math.floor(angle/27)+1));}

/** A direct manipulation instrument. Preview is local; one committed change on
 * release, never writes during hover/drag. Keyboard and touch use the same path. */
export function StrengthDial({value,label,unsetLabel,disabled=false,onCommit}:Props){
 const [preview,setPreview]=useState<number|undefined>(),[dragging,setDragging]=useState(false);
 const drag=useRef<{id:number;startX:number;startY:number;startValue:number;center:boolean;next:number|null}|null>(null);
 const shown=preview??value;
 const active=shown??0;
 const knob=point(START+(Math.max(1,active)-.5)*27,46);
 const commit=(next:number|null)=>{setPreview(undefined);if(!disabled&&next!==value)onCommit(next);};
 function begin(e:PointerEvent<HTMLDivElement>){
  if(disabled||e.button!==0)return;
  e.preventDefault();e.currentTarget.focus({preventScroll:true});
  const p=polar(e),center=p.radial<.24,next=center?value:step(p.angle);
  drag.current={id:e.pointerId,startX:e.clientX,startY:e.clientY,startValue:value??1,center,next};
  e.currentTarget.setPointerCapture(e.pointerId);setDragging(true);setPreview(next??undefined);
 }
 function move(e:PointerEvent<HTMLDivElement>){
  if(disabled)return;
  const p=polar(e),d=drag.current;
  if(d&&d.id===e.pointerId){
   if(d.center){const delta=(e.clientX-d.startX)-(e.clientY-d.startY);if(Math.abs(delta)>=7)d.next=Math.max(1,Math.min(10,d.startValue+Math.round(delta/14)));}
   else if(p.radial>=.13)d.next=step(p.angle);
   setPreview(d.next??undefined);
  }else if(e.pointerType==="mouse"&&p.radial>=.24){setPreview(step(p.angle));}else setPreview(undefined);
 }
 function end(e:PointerEvent<HTMLDivElement>,cancel=false){
  const d=drag.current;if(!d||d.id!==e.pointerId)return;
  drag.current=null;setDragging(false);
  if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  if(cancel)setPreview(undefined);else commit(d.next);
 }
 function key(e:KeyboardEvent<HTMLDivElement>){
  if(disabled)return;
  let next:number|null;
  switch(e.key){
   case "ArrowRight":case "ArrowUp":next=Math.min(10,(value??0)+1);break;
   case "ArrowLeft":case "ArrowDown":next=Math.max(1,(value??2)-1);break;
   case "Home":next=1;break;case "End":next=10;break;
   case "Delete":case "Backspace":next=null;break;
   case "Escape":setPreview(undefined);return;
   default:return;
  }e.preventDefault();commit(next);
 }
 return <div className="ccp-direct-dial" role="slider" tabIndex={disabled?-1:0} aria-label={label} aria-valuemin={0} aria-valuemax={10} aria-valuenow={value??0} aria-valuetext={value===null?unsetLabel:value+" / 10"} aria-disabled={disabled} title={label+" · "+(value??unsetLabel)} data-dragging={dragging} data-preview={preview!==undefined}
  onPointerDown={begin} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onPointerLeave={()=>{if(!drag.current)setPreview(undefined)}} onBlur={()=>{if(!drag.current)setPreview(undefined)}} onKeyDown={key}>
  <svg viewBox="0 0 120 120" aria-hidden="true">
   {Array.from({length:10},(_,i)=><path key={i} className="ccp-dial-segment" data-lit={i<active} d={segment(i)} fill="none" strokeWidth="7" strokeLinecap="round"/>)}
   {active>0&&<circle className="ccp-dial-knob" cx={knob[0]} cy={knob[1]} r="5" />}
   <path className="ccp-dial-glyph" d="M52 91h16 M55 86l5-5 5 5" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
  <span className="ccp-dial-number" aria-hidden="true">{shown??"—"}</span>
 </div>;
}
