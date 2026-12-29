import {useMemo,useState} from "react";
import {Chessboard,useChessGame} from "gigaboard";
import {materialReplay as parseMaterialLine} from "../../../lib/material-replay";
export {parseMaterialLine};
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
