"use client";

import {ArkButton,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {useState} from "react";
import {useTranslations} from "next-intl";
type Board={board:string[][];sideToMove:string;unknownGameState:string[];
 warning:string;continuationMovesVerified:boolean;};
export function FenReviewPanel(){
 const t=useTranslations("fenReview");
  const toUserError=useLocalizedApiError();
 const [fen,setFen]=useState("");
 const [pieceToPlace,setPieceToPlace]=useState(".");
 const [source,setSource]=useState<"manual"|"image">("manual");
 const [board,setBoard]=useState<Board|null>(null),[error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 function replaceSquare(rank:number,file:number){
  if(!board)return;
  const next=board.board.map(row=>row.slice());
  next[rank][file]=pieceToPlace==="."?"":pieceToPlace;
  const placement=next.map(row=>{
   let result="",empty=0;
   for(const piece of row){
    if(!piece){empty++;continue;}
    if(empty){result+=String(empty);empty=0;}
    result+=piece;
   }
   if(empty)result+=String(empty);
   return result;
  }).join("/");
  // Never guess active color, castling rights or clocks from a photo.
  const fields=fen.trim().split(/\s+/);
  if(fields.length!==6){setError(t("sixFields"));return;}
  setFen([placement,...fields.slice(1)].join(" "));
  setBoard(null);setError("");
 }
 async function inspect(){
  setBusy(true);setBoard(null);setError("");
  try{
   const res=await fetch("/api/lichess/fen-validate",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({fen,source}),
   });
   const body=await res.json();
   if(!res.ok)throw new Error(toUserError(body, t("invalid")));
   setBoard(body as Board);
  }catch(e){setError(toUserError(e, t("checkFailed")));}
  finally{setBusy(false);}
 }
 return <section aria-label={t("aria")} className="rounded-xl border border-border bg-surface p-4 space-y-3">
  <h2 className="text-lg font-semibold">{t("title")}</h2>
  <p className="text-sm text-muted">{t("description")}</p>
  <label className="text-sm block">{t("reviewedFen")}
   <ArkTextarea rows={2} className="w-full min-w-0 max-w-full border rounded-lg bg-background p-2 font-mono" dir="ltr" maxLength={120}
    value={fen} onChange={e=>{setFen(e.target.value);setBoard(null);}} />
  </label>
  <label className="text-sm">{t("source")}
   <ArkSelect className="ms-2 border rounded-lg bg-background p-2" value={source}
    onValueChange={selectedValue=>{setSource(selectedValue as "manual"|"image");setBoard(null);}}>
    <option value="manual">{t("manual")}</option><option value="image">{t("image")}</option>
   </ArkSelect>
  </label>
  <ArkButton type="button" className="rounded-lg bg-primary px-3 py-2 text-white disabled:opacity-50"
   disabled={busy||fen.trim().length<10} onClick={()=>void inspect()}>
   {t("validate")}</ArkButton>
  {error&&<p role="alert" className="text-sm text-error">{error}</p>}
  {board&&<div className="space-y-2 text-sm">
   <label className="block">{t("editor")}
    <ArkSelect aria-label={t("pieceToPlace")} className="ms-2 border rounded-lg bg-background p-2"
      value={pieceToPlace} onValueChange={selectedValue=>setPieceToPlace(selectedValue)}>
      <option value=".">{t("emptySquare")}</option>
      {["P","N","B","R","Q","K","p","n","b","r","q","k"].map(piece=>
       <option key={piece} value={piece}>{t(piece===piece.toUpperCase()?"white":"black")} {t(({p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"} as Record<string,"pawn"|"knight"|"bishop"|"rook"|"queen"|"king">)[piece.toLowerCase()])}</option>)}
    </ArkSelect>
   </label>
   <div className="grid grid-cols-8 w-fit border border-border">
    {board.board.flatMap((rank,i)=>rank.map((piece,j)=><ArkButton key={i+"-"+j} type="button"
      aria-label={t("editSquare",{square:String.fromCharCode(97+j)+(8-i)})}
      title={t("editSquare",{square:String.fromCharCode(97+j)+(8-i)})}
      onClick={()=>replaceSquare(i,j)}
      className={"w-9 h-9 flex items-center justify-center "+((i+j)%2?"bg-surface-strong":"bg-background")}>
      {piece||"·"}</ArkButton>))}
   </div>
   <p>{t("sideToMove",{side:board.sideToMove==="white"?t("white"):t("black")})} {board.warning}</p>
   {board.unknownGameState.length>0&&<p>{t("unknownPhoto")} <bdi dir="ltr">{board.unknownGameState.join(", ")}</bdi></p>}
  </div>}
 </section>;
}
