"use client";
import {ark} from "@ark-ui/react/factory";
import {useState} from "react";
import {gradeColor} from "./strength-dial";
import "./student-visuals.css";
type Axis={id:string;label:string;value:number|null;previous?:number|null};
const xy=(i:number,n:number,r:number)=>[210+Math.sin(i*2*Math.PI/n)*r,150-Math.cos(i*2*Math.PI/n)*r] as const;
const anchors={middle:"middle",end:"end",start:"start"} as const;
export function SkillRadar({axes,max=5,label,previousLabel}:{axes:Axis[];max?:number;label:string;previousLabel:string}){
 const [compare,setCompare]=useState(false);
 const n=axes.length,complete=n>=3&&axes.every(a=>a.value!==null),previous=n>=3&&axes.every(a=>a.previous!=null);
 const coords=(key:"value"|"previous")=>axes.map((a,i)=>xy(i,n,90*(a[key]??0)/max).join(",")).join(" ");
 return <div className="ccp-skill-radar" aria-label={label}>
 <svg viewBox="0 0 420 300" role="img" aria-label={label+": "+axes.map(a=>a.label+" "+(a.value??"—")+(compare&&previous?", "+previousLabel+" "+a.previous:"")).join(", ")}>
 {Array.from({length:5},(_,i)=><circle key={i} cx="210" cy="150" r={90*(i+1)/5} className="ccp-radar-grid"/>)}
 {axes.map((a,i)=>{const p=xy(i,n,90);return <line key={a.id} x1="210" y1="150" x2={p[0]} y2={p[1]} className="ccp-radar-grid"/>})}
 {compare&&previous&&<polygon points={coords("previous")} className="ccp-radar-previous"/>}
 {complete&&<polygon points={coords("value")} className="ccp-radar-current"/>}
 {axes.map((a,i)=>{const p=xy(i,n,90*(a.value??0)/max),l=xy(i,n,110),center=Math.abs(l[0]-210)<15;const anchor=center?anchors.middle:l[0]<210?anchors.end:anchors.start;
 const words=a.label.split(/\s+/),lines:string[]=[];let line="";for(const word of words){if(line&&line.length+word.length>14){lines.push(line);line="";}line+=(line?" ":"")+word;}if(line)lines.push(line);
 const shown=n>8?[String(i+1)]:lines.slice(0,2).map((x,j)=>x.length>16?x.slice(0,15)+"…":j===1&&lines.length>2?x+"…":x);
 return <g key={a.id}>{a.value!==null&&<circle cx={p[0]} cy={p[1]} r="5" fill={gradeColor(a.value,max)}/>}<text x={l[0]} y={l[1]+4} textAnchor={anchor} className="ccp-radar-number"><title>{a.label}</title>{shown.map((part,j)=><tspan key={j} x={l[0]} dy={j?13:0}>{part}</tspan>)}</text></g>})}
 </svg>
 {previous&&<ark.button type="button" className="ccp-radar-compare" aria-pressed={compare} onClick={()=>setCompare(v=>!v)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 12a8 8 0 1 0 2-5M4 4v5h5"/><path d="M12 8v5l3 2"/></svg>{previousLabel}</ark.button>}
 </div>;
}
export type TrendPoint={date:string;value:number;originalRating?:number|null};
export type RatingPeriod="week"|"month"|"year"|"all";
export function filterRatingPeriod(points:TrendPoint[],period:RatingPeriod,asOf=Date.now()){
 const cutoff=new Date(asOf);
 if(period==="week")cutoff.setUTCDate(cutoff.getUTCDate()-7);
 else if(period==="month"){const day=cutoff.getUTCDate();cutoff.setUTCDate(1);cutoff.setUTCMonth(cutoff.getUTCMonth()-1);const end=new Date(cutoff);end.setUTCMonth(end.getUTCMonth()+1,0);cutoff.setUTCDate(Math.min(day,end.getUTCDate()));}
 else if(period==="year"){const month=cutoff.getUTCMonth();cutoff.setUTCFullYear(cutoff.getUTCFullYear()-1);if(cutoff.getUTCMonth()!==month)cutoff.setUTCDate(0);}
 return points.filter(p=>{const date=Date.parse(p.date);return Number.isFinite(date)&&date<=asOf&&(period==="all"||date>=cutoff.getTime());});
}
export function RatingPeriodControl({value,onChange,labels,label}:{value:RatingPeriod;onChange:(value:RatingPeriod)=>void;labels:Record<RatingPeriod,string>;label:string}){
 return <div className="ccp-rating-periods" role="group" aria-label={label}>{(["week","month","year","all"] as const).map(p=><ark.button key={p} type="button" aria-pressed={value===p} onClick={()=>onChange(p)}>{labels[p]}</ark.button>)}</div>;
}

export function RatingTrend({points,locale,label,emptyLabel,color="#a99ae8",domain,fullDate=false,originalLabel}:{points:TrendPoint[];locale:string;label:string;emptyLabel:string;color?:string;domain?:[number,number];fullDate?:boolean;originalLabel?:(rating:number)=>string}){
 const clean=points.filter(p=>Number.isFinite(p.value)&&Number.isFinite(Date.parse(p.date))).slice().sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 const [selected,setSelected]=useState<number|null>(null),[active,setActive]=useState(false);
 const low=domain?.[0]??(clean.length?Math.floor((Math.min(...clean.map(p=>p.value))-20)/25)*25:0),high=domain?.[1]??(clean.length?Math.ceil((Math.max(...clean.map(p=>p.value))+20)/25)*25:100);
 const ticks=domain?(high===5?[1,2,3,4,5]:[1,2,4,6,8,10]):clean.length?[low,(low+high)/2,high]:[];
 const first=clean.length?Date.parse(clean[0].date):0,last=clean.length?Date.parse(clean[clean.length-1].date):0,span=Math.max(1,last-first);
 const x=(p:TrendPoint)=>54+(last===first?.5:(Date.parse(p.date)-first)/span)*550,y=(p:TrendPoint)=>25+(high-p.value)/Math.max(1,high-low)*156;
 const path=clean.map((p,i)=>(i?"L":"M")+x(p)+" "+y(p)).join(" ");
 const idx=selected===null?clean.length-1:Math.min(selected,clean.length-1),p=clean[idx],delta=clean.length>1?clean[clean.length-1].value-clean[0].value:0;
 const plotRole=p?"slider":undefined;
 const provenance=(point:TrendPoint)=>point.originalRating!=null&&originalLabel?originalLabel(point.originalRating):"";
 const date=(s:string)=>new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",...(fullDate?{year:"numeric"} as const:{}),timeZone:"UTC"}).format(new Date(s));
 return <div className="ccp-rating-trend"><div className="ccp-trend-head"><strong>{p?.value??"—"}</strong>{clean.length>1&&<span style={{color:delta===0?"inherit":delta>0?"#66b989":"#e98585"}}>{delta>0?"+":""}{delta}</span>}<small>{p?date(p.date):""}</small>{p&&provenance(p)&&<small>{provenance(p)}</small>}</div>
 <div className="ccp-trend-plot" role={plotRole} tabIndex={p?0:undefined} aria-label={label} aria-valuemin={p?1:undefined} aria-valuemax={p?clean.length:undefined} aria-valuenow={p?idx+1:undefined} aria-valuetext={p?date(p.date)+" · "+p.value+(provenance(p)?" · "+provenance(p):""):undefined} onFocus={()=>setActive(true)} onBlur={()=>{setActive(false);setSelected(null)}} onKeyDown={e=>{if(!p)return;let next=idx;if(e.key==="ArrowLeft"||e.key==="ArrowDown")next--;else if(e.key==="ArrowRight"||e.key==="ArrowUp")next++;else if(e.key==="Home")next=0;else if(e.key==="End")next=clean.length-1;else if(e.key==="Escape"){setSelected(null);setActive(false);e.stopPropagation();return}else return;e.preventDefault();e.stopPropagation();setActive(true);setSelected(Math.max(0,Math.min(clean.length-1,next)));}}>
 <svg viewBox="0 0 640 214" role="img" aria-label={label+": "+(p?clean.map(p=>date(p.date)+" "+p.value+(provenance(p)?" "+provenance(p):"")).join(", "):emptyLabel)} onPointerMove={e=>{if(!clean.length)return;const matrix=e.currentTarget.getScreenCTM();if(!matrix)return;const at=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()).x;let nearest=0;for(let i=1;i<clean.length;i++)if(Math.abs(x(clean[i])-at)<Math.abs(x(clean[nearest])-at))nearest=i;setSelected(nearest);setActive(true)}} onPointerLeave={()=>{setSelected(null);setActive(false)}} onPointerDown={()=>setActive(true)}>
 {(ticks.length?ticks:[low,(low+high)/2,high]).map(v=><g key={v}><line x1="54" x2="604" y1={y({value:v,date:""})} y2={y({value:v,date:""})} className="ccp-radar-grid"/>{ticks.length>0&&<text x="45" y={y({value:v,date:""})+4} textAnchor="end" className="ccp-trend-axis">{Math.round(v)}</text>}</g>)}
 {clean.length>1&&<path d={path} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>}
 {clean.map((point,i)=><circle key={i} cx={x(point)} cy={y(point)} r={idx===i?4.5:2.5} fill={color}/>)}
 {p&&<>{last===first?<text x="329" y="202" textAnchor="middle" className="ccp-trend-axis">{date(p.date)}</text>:<><text x="54" y="202" className="ccp-trend-axis">{date(clean[0].date)}</text><text x="604" y="202" textAnchor="end" className="ccp-trend-axis">{date(clean[clean.length-1].date)}</text></>}
 {active&&<g className="ccp-trend-crosshair" pointerEvents="none"><line x1={x(p)} x2={x(p)} y1="25" y2="181"/><line x1="54" x2="604" y1={y(p)} y2={y(p)}/><circle cx={x(p)} cy={y(p)} r="6" fill={color} stroke="currentColor" strokeWidth="1.5"/><g transform={"translate("+Math.max(54,Math.min(524,x(p)-40))+" "+Math.max(2,y(p)-33)+")"}><rect width="80" height="26" rx="7"/><text x="40" y="17" textAnchor="middle">{p.value}</text></g></g>}</>}
 </svg></div></div>;
}

export function SkillHistory({series,max=5,locale,labels,asOf,originalLabel}:{series:{id:string;label:string;points:TrendPoint[]}[];max?:number;locale:string;labels:{skill:string;history:string;empty:string;period:string;week:string;month:string;year:string;all:string};asOf?:number;originalLabel?:(rating:number)=>string}){
 const [chosen,setChosen]=useState<string|null>(null),[period,setPeriod]=useState<RatingPeriod>("all");
 const active=series.find(s=>s.id===chosen)??series.find(s=>s.points.length>0)??series[0];
 if(!active)return null;
 const points=filterRatingPeriod(active.points,period,asOf);
 return <section className="ccp-skill-history" aria-label={labels.history}>
 <div className="ccp-skill-history-selector" role="group" aria-label={labels.skill} onKeyDown={e=>{
  if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
  const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button")),i=buttons.indexOf(document.activeElement as HTMLButtonElement);
  if(i<0)return;e.preventDefault();const rtl=locale.split("-")[0]==="he";const next=e.key==="Home"?0:e.key==="End"?buttons.length-1:(i+((e.key==="ArrowRight")!==rtl?1:-1)+buttons.length)%buttons.length;buttons[next].focus();buttons[next].click();
 }}>{series.map(s=><ark.button key={s.id} type="button" aria-pressed={s.id===active.id} onClick={()=>setChosen(s.id)}><bdi>{s.label}</bdi></ark.button>)}</div>
 <RatingTrend key={active.id+":"+period} points={points} locale={locale} label={labels.history+" · "+active.label} emptyLabel={labels.empty} domain={[1,max]} color="#a99ae8" fullDate originalLabel={originalLabel}/>
 <RatingPeriodControl value={period} onChange={setPeriod} labels={labels} label={labels.period}/>
 </section>;
}
