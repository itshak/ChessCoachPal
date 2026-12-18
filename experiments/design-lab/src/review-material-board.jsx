import {useMemo,useState} from "react";
import {Chessboard,useChessGame} from "gigaboard";
import {Board,parsePgn} from "gigachess";
const start="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export function parseMaterialLine(fen,pgn){
 if(pgn?.length>150000)throw Error("PGN limit");
 const parsed=pgn?.trim()?parsePgn(pgn):null;
 if(parsed&&!parsed.ok)throw Error("Invalid PGN");
 const headers=parsed?.value.headers;
 if(headers?.get("Variant")&&!["Standard","Chess"].includes(headers.get("Variant")))throw Error("Variant");
 const initial=headers?.get("FEN")||fen||start;
 const fields=initial.trim().split(/\s+/),ranks=fields[0]?.split("/")||[];
 if(fields.length!==6||ranks.length!==8||ranks.some(row=>!/^[prnbqkPRNBQK1-8]+$/.test(row)||[...row].reduce((sum,c)=>sum+(/[1-8]/.test(c)?Number(c):1),0)!==8)||(fields[0].match(/K/g)||[]).length!==1||(fields[0].match(/k/g)||[]).length!==1||! /^[wb]$/.test(fields[1])||! /^(?:-|K?Q?k?q?)$/.test(fields[2])||! /^(?:-|[a-h][36])$/.test(fields[3])||! /^\d+$/.test(fields[4])||! /^[1-9]\d*$/.test(fields[5]))throw Error("Invalid FEN");

 if(fen&&headers?.get("FEN")&&Board.fromFen(fen).toFen()!==Board.fromFen(initial).toFen())throw Error("FEN mismatch");
 let count=0;
 function walk(moves,from,depth=0){
  if(depth>12)throw Error("Variation depth");
  const states=[{fen:from,san:"",label:"",comments:[]}],b=Board.fromFen(from);
  for(const entry of moves){
   if(++count>8192)throw Error("Move limit");
   const before=b.toFen();
   const branches=entry.variations.map(v=>walk(v.moves,before,depth+1));
   const m=b.parseSan(entry.san);
   if(m===null||!b.isLegal(m))throw Error("Illegal move");
   const f=before.split(" "),san=b.toSan(m);
   b.makeMove(m,new Board());
   states.push({fen:b.toFen(),san,label:f[5]+(f[1]==="w"?". ":"... ")+san,comments:entry.comments||[],branches});
  }
  return states;
 }
 return walk(parsed?.value.moves||[],initial);
}
const theme={"--gb-sq-light":"#ded3c0","--gb-sq-dark":"#89809b"};
export function MaterialBoard({fen,pgn,w}){
 const result=useMemo(()=>{try{return {states:parseMaterialLine(fen,pgn)}}catch{return {error:true}}},[fen,pgn]);
 if(result.error)return <p role="alert">{w.invalidMoves}</p>;
 return <Replay key={fen+"|"+pgn} states={result.states} w={w}/>;
}
function Replay({states,w}){
 const [trail,setTrail]=useState([]),[index,setIndex]=useState(0),[flipped,setFlipped]=useState(false),[exploring,setExploring]=useState(false);
 const line=trail.at(-1)?.line||states,point=line[index],game=useChessGame({fen:states[0].fen});
 function go(i){setExploring(false);setIndex(Math.min(Math.max(i,0),line.length-1));game?.load(line[Math.min(Math.max(i,0),line.length-1)].fen)}
 function branch(v){setTrail(t=>[...t,{line:v,index}]);setIndex(0);setExploring(false);game?.load(v[0].fen)}
 function parent(){const prev=trail.at(-1);setTrail(t=>t.slice(0,-1));setIndex(prev.index);setExploring(false);game?.load((trail.at(-2)?.line||states)[prev.index].fen)}
 return <div className="review-gigaboard" data-ply={index} data-position={point.fen} dir="ltr">
 <div className="review-gigaboard-squares"><Chessboard game={game} fallbackFen={states[0].fen} positionFen={point.fen} orientation={flipped?"black":"white"} theme={theme} sound={false} haptics={false} onMove={()=>setExploring(true)}/></div>
 <div className="review-gigaboard-controls" onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopPropagation();go(index+(e.key==="ArrowRight"?1:-1))}}}>
 <button type="button" className="review-symbol-button" aria-label={w.firstMove} title={w.firstMove} onClick={()=>go(0)}><span aria-hidden="true">|‹</span></button>
 <button type="button" className="review-symbol-button" aria-label={w.prevMove} title={w.prevMove} disabled={!index} onClick={()=>go(index-1)}><span aria-hidden="true">‹</span></button>
 <span aria-live="polite">{exploring?w.exploring:point.label||w.startPosition}</span>
 <button type="button" className="review-symbol-button" aria-label={w.nextMove} title={w.nextMove} disabled={index===line.length-1} onClick={()=>go(index+1)}><span aria-hidden="true">›</span></button>
 <button type="button" className="review-symbol-button" aria-label={w.lastMove} title={w.lastMove} onClick={()=>go(line.length-1)}><span aria-hidden="true">›|</span></button>
 <button type="button" className="review-symbol-button" aria-label={w.flip} title={w.flip} onClick={()=>setFlipped(f=>!f)}><span aria-hidden="true">⇅</span></button>
 </div>
 {exploring&&<button type="button" className="quiet-button" onClick={()=>go(index)}>{w.resetPosition}</button>}
 {line.length>1&&<div className="review-gigaboard-moves" aria-label={w.moves}>{line.slice(1).map((p,i)=><button type="button" key={i} aria-current={i+1===index?"step":undefined} onClick={()=>go(i+1)}>{p.label}</button>)}</div>}
 {point.comments?.length>0&&<p dir="auto">{point.comments.join(" ")}</p>}
 {line[index+1]?.branches?.map((v,i)=><button key={i} type="button" className="quiet-button" onClick={()=>branch(v)}>{w.variation} · {v[1]?.label}</button>)}
 {trail.length>0&&<button type="button" className="quiet-button" onClick={parent}>{w.mainLine}</button>}
 </div>
}
