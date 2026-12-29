import {Board,parsePgn,type PgnMove} from "gigachess";
import {fenBoard} from "@/lib/fen-board";
export type MaterialPosition={fen:string;label:string;comments:string[];branches:MaterialPosition[][]};
/** Replay with the same pinned rules engine as the server's PGN validator.
 * Gigaboard receives only FEN strings, not a Board instance from another engine version. */
export function materialReplay(fen?:string,pgn?:string):MaterialPosition[]{
 if(pgn&&pgn.length>150000)throw Error("PGN too large");
 const parsed=pgn?.trim()?parsePgn(pgn):null;
 if(parsed&&!parsed.ok)throw Error("Invalid PGN");
 const headers=parsed?.value.headers,variant=headers?.get("Variant");
 if(variant&&variant!=="Standard"&&variant!=="Chess")throw Error("Unsupported variant");
 const start=fen||headers?.get("FEN")||Board.fromFen().toFen();fenBoard(start);
 if(fen&&headers?.get("FEN")&&Board.fromFen(fen).toFen()!==Board.fromFen(headers.get("FEN")!).toFen())throw Error("Starting position mismatch");
 let count=0;
 function walk(moves:PgnMove[],initial:string,depth=0):MaterialPosition[]{
  if(depth>12)throw Error("Variation depth");
  const b=Board.fromFen(initial),positions:MaterialPosition[]=[{fen:b.toFen(),label:"",comments:[],branches:[]}];
  for(const entry of moves){
   if(++count>8192||entry.san==="--"||entry.san==="Z0")throw Error("Invalid move");
   const before=b.toFen(),m=b.parseSan(entry.san);
   if(m===null)throw Error("Illegal move");
   const branches=entry.variations.map(v=>walk(v.moves,before,depth+1)),fields=before.split(" "),san=b.toSan(m);
   if(!b.play(m))throw Error("Illegal move");
   positions.push({fen:b.toFen(),label:fields[5]+(fields[1]==="w"?". ":"... ")+san,comments:entry.comments,branches});
  }
  return positions;
 }
 return walk(parsed?.value.moves??[],start);
}

/** Canonical positions keep standalone labels. Only a continuous score omits Black's prefix. */
export function scoreLabel(position:MaterialPosition,ply:number){
 return ply>1?position.label.replace(/^\d+\.\.\.\s+/,""):position.label;
}
