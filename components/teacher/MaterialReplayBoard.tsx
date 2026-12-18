"use client";
import {LibraryIcon} from "./LibraryIcon";
import {useEffect,useMemo,useState} from "react";
import {Chessboard,useChessGame} from "gigaboard";
import {materialReplay,scoreLabel,type MaterialPosition} from "@/lib/material-replay";
import {ArkButton} from "@/components/ui/ark-controls";
import {useTranslations} from "next-intl";

const theme={"--gb-sq-light":"#ded3c0","--gb-sq-dark":"#89809b"};
export function MaterialReplayBoard({fen,pgn}:{fen?:string;pgn?:string}){
 const t=useTranslations("materialCatalog");
 const states=useMemo(()=>{try{return materialReplay(fen,pgn)}catch{return null}},[fen,pgn]);
 if(!states)return <p role="status">{t("boardUnavailable")}</p>;
 return <Replay key={fen+"|"+pgn} states={states}/>;
}
export function MaterialReplayPositions({states}:{states:MaterialPosition[]}){return <Replay states={states}/>;}
function Replay({states}:{states:MaterialPosition[]}){
 const t=useTranslations("materialCatalog");
 const [trail,setTrail]=useState<{line:MaterialPosition[];index:number}[]>([]),[index,setIndex]=useState(0),[flipped,setFlipped]=useState(false),[exploring,setExploring]=useState(false);
 const line=trail.at(-1)?.line??states,point=line[index],game=useChessGame({fen:states[0].fen});
 const orientation=flipped?"black":"white",currentStep="step" as const;
 function go(i:number){const next=Math.max(0,Math.min(line.length-1,i));setExploring(false);setIndex(next);game?.load(line[next].fen)}
 function branch(v:MaterialPosition[]){setTrail(old=>[...old,{line:v,index}]);setIndex(0);setExploring(false);game?.load(v[0].fen)}
 function parent(){const last=trail.at(-1);if(!last)return;setTrail(old=>old.slice(0,-1));setIndex(last.index);setExploring(false);game?.load((trail.at(-2)?.line??states)[last.index].fen)}
 return <div className="ccp-material-replay" data-static={line.length===1} data-ply={index} data-position={point.fen}>
 <div className="ccp-material-replay-board" dir="ltr"><Chessboard game={game} fallbackFen={states[0].fen} positionFen={point.fen} orientation={orientation} theme={theme} sound={false} haptics={false} onMove={()=>setExploring(true)}/></div>
 <div className="ccp-material-replay-controls" dir="ltr" onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopPropagation();go(index+(e.key==="ArrowRight"?1:-1))}}}>
 {([{label:t("firstMove"),icon:"first",target:0},{label:t("previousMove"),icon:"previous",target:index-1}] as const).map(c=><ArkButton key={c.label} type="button" className="ml-step" aria-label={c.label} title={c.label} disabled={!index} onClick={()=>go(c.target)}><LibraryIcon name={c.icon}/></ArkButton>)}
 <span aria-live="polite">{exploring?t("exploring"):scoreLabel(point,index)||t("startPosition")}</span>
 {([{label:t("nextMove"),icon:"next",target:index+1},{label:t("lastMove"),icon:"last",target:line.length-1}] as const).map(c=><ArkButton key={c.label} type="button" className="ml-step" aria-label={c.label} title={c.label} disabled={index===line.length-1} onClick={()=>go(c.target)}><LibraryIcon name={c.icon}/></ArkButton>)}
 <ArkButton type="button" className="ml-flip" aria-label={t("flipBoard")} title={t("flipBoard")} onClick={()=>setFlipped(v=>!v)}><LibraryIcon name="flip"/></ArkButton></div>
 {exploring&&<ArkButton type="button" className="ccp-library-button" onClick={()=>go(index)}>{t("returnPosition")}</ArkButton>}
 {line.length>1&&<div className="ccp-material-replay-moves" dir="ltr">{line.slice(1).map((p,i)=><ArkButton key={i} type="button" className="ccp-library-button" aria-current={index===i+1?currentStep:undefined} onClick={()=>go(i+1)}>{scoreLabel(p,i+1)}</ArkButton>)}</div>}
 {point.comments.length>0&&<p dir="auto">{point.comments.join(" ")}</p>}
 {line[index+1]?.branches.map((v,i)=><ArkButton key={i} type="button" className="ccp-library-button" onClick={()=>branch(v)}>{t("variation")} · {v[1]?.label}</ArkButton>)}
 {trail.length>0&&<ArkButton type="button" className="ccp-library-button" onClick={parent}>{t("returnLine")}</ArkButton>}
 </div>
}

export function StoredLichessChapterReplay({materialId,contentRevision}:{materialId:string;contentRevision:number}){
 const t=useTranslations("lichessImport"),common=useTranslations("common");
 const [result,setResult]=useState<{positions:MaterialPosition[];digest:string}|null>(null),[status,setStatus]=useState<"loading"|"missing"|"error"|"ready">("loading");
 useEffect(()=>{
  const abort=new AbortController();
  void fetch("/api/lichess/import?"+new URLSearchParams({materialId,contentRevision:String(contentRevision)}),{signal:abort.signal,cache:"no-store"}).then(async response=>{
   if(abort.signal.aborted)return;
   if(response.status===404){setStatus("missing");return;}
   if(!response.ok)throw Error("snapshot");
   const data=await response.json();
   if(data.materialId!==materialId||data.contentRevision!==contentRevision||!Array.isArray(data.positions)||!data.positions.length||typeof data.digest!=="string")throw Error("snapshot");
   if(!abort.signal.aborted){setResult({positions:data.positions,digest:data.digest});setStatus("ready")}
  }).catch(()=>{if(!abort.signal.aborted)setStatus("error")});
  return ()=>abort.abort();
 },[materialId,contentRevision]);
 if(status!=="ready"||!result)return <p role="status" className="text-sm text-muted">{status==="loading"?common("loading"):t(status==="missing"?"notStored":"failed")}</p>;
 return <section aria-label={t("storedSnapshot")}><p className="text-sm text-muted">{t("storedSnapshot")}</p><MaterialReplayPositions key={result.digest} states={result.positions}/></section>;
}
