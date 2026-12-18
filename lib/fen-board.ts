import {Board} from "gigachess";
import {fenStaticValidation} from "@/lib/fen-legality";

export class PuzzleReviewError extends Error {
  constructor(public code:string,message:string){super(message);}
}
const invalid=(message:string):never=>{throw new PuzzleReviewError("VALIDATION_ERROR",message);};

export function fenBoard(fen:string){
  const parts=fen.trim().split(/\s+/);
  if(parts.length!==6)invalid("FEN must have six fields");
  const [placement,turn,castling,ep,halfmove,fullmove]=parts;
  const ranks=placement.split("/");
  if(ranks.length!==8)invalid("FEN must have eight ranks");
  const board:string[][]=[];
  let whiteKing=0,blackKing=0;
  for(let index=0;index<8;index++){
    const row:string[]=[];
    for(const ch of ranks[index]){
      if(/^[1-8]$/.test(ch)){
        for(let i=0;i<Number(ch);i++)row.push("");
      }else if(/^[PNBRQKpnbrqk]$/.test(ch)){
        if(ch==="K")whiteKing++;
        if(ch==="k")blackKing++;
        if((index===0||index===7)&&/^[Pp]$/.test(ch))
          invalid("Pawns may not occupy the first or eighth rank");
        row.push(ch);
      }else invalid("FEN contains an invalid piece");
    }
    if(row.length!==8)invalid("Each FEN rank must contain eight squares");
    board.push(row);
  }
  if(whiteKing!==1||blackKing!==1)invalid("FEN requires one king of each color");
  if(turn!=="w"&&turn!=="b")invalid("FEN side to move must be w or b");
  if(castling!=="-"&&(!/^[KQkq]{1,4}$/.test(castling)||
    new Set(castling).size!==castling.length))invalid("Invalid FEN castling rights");
  if(ep!=="-"&&!/^[a-h][36]$/.test(ep))
    invalid("Invalid FEN en-passant square");
  if(!/^(0|[1-9]\d{0,3})$/.test(halfmove)||
     !/^[1-9]\d{0,3}$/.test(fullmove))
    invalid("Invalid FEN move counters");
  try{fenStaticValidation(board,turn,castling,ep);}
  catch(error){invalid(error instanceof Error?error.message:"Impossible chess position");}
  // GigaChess is the authoritative native chess-rules engine. Keep the
  // extra static checks: a valid position cannot prove its photo's origin.
  try{Board.fromFen(parts.join(" "));}
  catch{invalid("GigaChess cannot load the reviewed chess position");}
  return {board,sideToMove:turn==="w"?"white" as const:"black" as const,
    canonical:parts.join(" ")};
}

