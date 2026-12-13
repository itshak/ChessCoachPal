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

export function RatingTrend({points,locale,label,emptyLabel,color="#a99ae8",domain,fullDate=false}:{points:TrendPoint[];locale:string;label:string;emptyLabel:string;color?:string;domain?:[number,number];fullDate?:boolean}){
 const clean=points.filter(p=>Number.isFinite(p.value)&&Number.isFinite(Date.parse(p.date))).slice().sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 const [selected,setSelected]=useState<number|null>(null);
 if(!clean.length)return <div className="ccp-trend-empty">{emptyLabel}</div>;
 const low=domain?.[0]??Math.floor((Math.min(...clean.map(p=>p.value))-20)/25)*25,high=domain?.[1]??Math.ceil((Math.max(...clean.map(p=>p.value))+20)/25)*25;
 const ticks=domain?(high===5?[1,2,3,4,5]:[1,2,4,6,8,10]):[low,(low+high)/2,high];
 const first=Date.parse(clean[0].date),last=Date.parse(clean[clean.length-1].date),span=Math.max(1,last-first);
 const x=(p:TrendPoint)=>45+((last===first ? .5 :(Date.parse(p.date)-first)/span)*275),y=(p:TrendPoint)=>22+(high-p.value)/(high-low)*104;
 const path=clean.map((p,i)=>(i?"L":"M")+x(p)+" "+y(p)).join(" ");
 const idx=selected===null?clean.length-1:Math.min(selected,clean.length-1),p=clean[idx],delta=clean[clean.length-1].value-clean[0].value;
 const date=(s:string)=>new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",...(fullDate?{year:"numeric"} as const:{}),timeZone:"UTC"}).format(new Date(s));
 return <div className="ccp-rating-trend"><div className="ccp-trend-head"><strong>{p.value}</strong>{clean.length>1&&<span style={{color:delta>=0?"#66b989":"#e98585"}}>{delta>0?"+":""}{delta}</span>}<small>{date(p.date)}</small></div>
 <svg viewBox="0 0 340 158" role="img" aria-label={label+": "+clean.map(p=>date(p.date)+" "+p.value).join(", ")}>
 {ticks.map(v=><g key={v}><line x1="45" x2="320" y1={22+(high-v)/(high-low)*104} y2={22+(high-v)/(high-low)*104} className="ccp-radar-grid"/><text x="38" y={26+(high-v)/(high-low)*104} textAnchor="end" className="ccp-trend-axis">{Math.round(v)}</text></g>)}
 {clean.length>1&&<path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>}
 {clean.map((p,i)=><circle key={i} cx={x(p)} cy={y(p)} r={idx===i?5:2.7} fill={color}/>)}
 {last===first?<text x="182.5" y="149" textAnchor="middle" className="ccp-trend-axis">{date(p.date)}</text>:<><text x="45" y="149" className="ccp-trend-axis">{date(clean[0].date)}</text><text x="320" y="149" textAnchor="end" className="ccp-trend-axis">{date(clean[clean.length-1].date)}</text></>}
 </svg>{clean.length>1&&<ark.input type="range" min="0" max={clean.length-1} value={idx} aria-label={label} onChange={e=>setSelected(Number(e.target.value))}/>}</div>;
}

export function SkillHistory({series,max=5,locale,labels,asOf}:{series:{id:string;label:string;points:TrendPoint[]}[];max?:number;locale:string;labels:{skill:string;history:string;empty:string;period:string;week:string;month:string;year:string;all:string};asOf?:number}){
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
 <RatingTrend key={active.id+":"+period} points={points} locale={locale} label={labels.history+" · "+active.label} emptyLabel={labels.empty} domain={[1,max]} color="#a99ae8" fullDate/>
 <RatingPeriodControl value={period} onChange={setPeriod} labels={labels} label={labels.period}/>
 </section>;
}
