"use client";
import {ark} from "@ark-ui/react/factory";
import {useState} from "react";
import {gradeColor} from "./strength-dial";
import "./student-visuals.css";
type Axis={id:string;label:string;value:number|null;previous?:number|null};
const xy=(i:number,n:number,r:number)=>[210+Math.sin(i*2*Math.PI/n)*r,150-Math.cos(i*2*Math.PI/n)*r] as const;
const anchors={middle:"middle",end:"end",start:"start"} as const;
export function SkillRadar({axes,max=5,label,previousLabel,onSelect}:{axes:Axis[];max?:number;label:string;previousLabel:string;onSelect?:(id:string)=>void}){
 const [compare,setCompare]=useState(false);
 const n=axes.length,complete=n>=3&&axes.every(a=>a.value!==null),previous=n>=3&&axes.every(a=>a.previous!=null);
 const coords=(key:"value"|"previous")=>axes.map((a,i)=>xy(i,n,90*(a[key]??0)/max).join(",")).join(" ");
 return <div className="ccp-skill-radar" aria-label={label}>
 <svg viewBox="0 0 420 300" role="img" aria-label={label+": "+axes.map(a=>a.label+" "+(a.value??"—")).join(", ")}>
 {Array.from({length:max},(_,i)=><circle key={i} cx="210" cy="150" r={90*(i+1)/max} className="ccp-radar-grid"/>)}
 {axes.map((a,i)=>{const p=xy(i,n,90);return <line key={a.id} x1="210" y1="150" x2={p[0]} y2={p[1]} className="ccp-radar-grid"/>})}
 {compare&&previous&&<polygon points={coords("previous")} className="ccp-radar-previous"/>}
 {complete&&<polygon points={coords("value")} className="ccp-radar-current"/>}
 {axes.map((a,i)=>{const p=xy(i,n,90*(a.value??0)/max),l=xy(i,n,110),center=Math.abs(l[0]-210)<15;const anchor=center?anchors.middle:l[0]<210?anchors.end:anchors.start;
 const words=a.label.split(/\s+/),lines:string[]=[];let line="";for(const word of words){if(line&&line.length+word.length>14){lines.push(line);line="";}line+=(line?" ":"")+word;}if(line)lines.push(line);
 const shown=n>8?[String(i+1)]:lines.slice(0,2).map((x,j)=>x.length>16?x.slice(0,15)+"…":j===1&&lines.length>2?x+"…":x);
 return <g key={a.id}>{a.value!==null&&<circle cx={p[0]} cy={p[1]} r="5" fill={gradeColor(a.value,max)}/>}<text x={l[0]} y={l[1]+4} textAnchor={anchor} className="ccp-radar-number"><title>{a.label}</title>{shown.map((part,j)=><tspan key={j} x={l[0]} dy={j?13:0}>{part}</tspan>)}</text></g>})}
 </svg>
 <div className="ccp-radar-legend">{axes.map(a=><ark.button type="button" disabled={!onSelect} key={a.id} onClick={()=>onSelect?.(a.id)} className="ccp-radar-key"><span style={{background:gradeColor(a.value??0,max)}}/><bdi>{n>8?String(axes.indexOf(a)+1)+". ":""}{a.label}</bdi><strong>{a.value??"—"}</strong></ark.button>)}</div>
 {previous&&<label className="ccp-radar-compare"><ark.input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/>{previousLabel}</label>}
 </div>;
}
export type TrendPoint={date:string;value:number};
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

export function RatingTrend({points,locale,label,emptyLabel,color="#a99ae8"}:{points:TrendPoint[];locale:string;label:string;emptyLabel:string;color?:string}){
 const clean=points.filter(p=>Number.isFinite(p.value)&&Number.isFinite(Date.parse(p.date))).slice().sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 const [selected,setSelected]=useState<number|null>(null);
 if(!clean.length)return <div className="ccp-trend-empty">{emptyLabel}</div>;
 const low=Math.floor((Math.min(...clean.map(p=>p.value))-20)/25)*25,high=Math.ceil((Math.max(...clean.map(p=>p.value))+20)/25)*25;
 const first=Date.parse(clean[0].date),last=Date.parse(clean[clean.length-1].date),span=Math.max(1,last-first);
 const x=(p:TrendPoint)=>45+((last===first ? .5 :(Date.parse(p.date)-first)/span)*275),y=(p:TrendPoint)=>22+(high-p.value)/(high-low)*104;
 const path=clean.map((p,i)=>(i?"L":"M")+x(p)+" "+y(p)).join(" ");
 const idx=selected===null?clean.length-1:Math.min(selected,clean.length-1),p=clean[idx],delta=clean[clean.length-1].value-clean[0].value;
 const date=(s:string)=>new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(s));
 return <div className="ccp-rating-trend"><div className="ccp-trend-head"><strong>{p.value}</strong>{clean.length>1&&<span style={{color:delta>=0?"#66b989":"#e98585"}}>{delta>0?"+":""}{delta}</span>}<small>{date(p.date)}</small></div>
 <svg viewBox="0 0 340 158" role="img" aria-label={label+": "+clean.map(p=>date(p.date)+" "+p.value).join(", ")}>
 {[low,(low+high)/2,high].map(v=><g key={v}><line x1="45" x2="320" y1={22+(high-v)/(high-low)*104} y2={22+(high-v)/(high-low)*104} className="ccp-radar-grid"/><text x="38" y={26+(high-v)/(high-low)*104} textAnchor="end" className="ccp-trend-axis">{Math.round(v)}</text></g>)}
 {clean.length>1&&<path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>}
 {clean.map((p,i)=><circle key={i} cx={x(p)} cy={y(p)} r={idx===i?5:2.7} fill={color}/>)}
 <text x="45" y="149" className="ccp-trend-axis">{date(clean[0].date)}</text><text x="320" y="149" textAnchor="end" className="ccp-trend-axis">{date(clean[clean.length-1].date)}</text>
 </svg>{clean.length>1&&<ark.input type="range" min="0" max={clean.length-1} value={idx} aria-label={label} onChange={e=>setSelected(Number(e.target.value))}/>}</div>;
}
