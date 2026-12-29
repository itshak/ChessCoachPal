import {createHash} from "node:crypto";
import {z} from "zod";
import {Board,Color} from "gigachess";
import {fenBoard,PuzzleReviewError} from "@/lib/fen-board";
export {fenBoard,PuzzleReviewError} from "@/lib/fen-board";

export const puzzleDraftSchema=z.object({
 studyId:z.string().regex(/^[A-Za-z0-9]{8}$/),
 chapterName:z.string().trim().min(1).max(100),
 fen:z.string().trim().min(10).max(120),
 moves:z.string().trim().min(1).max(2500),
 orientation:z.enum(["white","black"]).optional(),
}).strict();
export const puzzlePublishSchema=puzzleDraftSchema.extend({
 expectedSha256:z.string().regex(/^[a-f0-9]{64}$/),
 idempotencyKey:z.string().uuid(),
 confirmed:z.literal(true),
 confirmedExternal:z.literal(true),
}).strict();


export type PuzzleDraft={
  studyId:string;chapterName:string;fen:string;moves:string;
  orientation?:"white"|"black";
};
export type PuzzlePreview={
  studyId:string;chapterName:string;fen:string;moves:string;
  orientation:"white"|"black";pgn:string;sha256:string;
  board:string[][];sideToMove:"white"|"black";
  continuationMovesVerified:true;legalPlyCount:number;endingFen:string;rulesEngine:"GigaChess";
};
const invalid=(message:string):never=>{throw new PuzzleReviewError("VALIDATION_ERROR",message);};
const idPattern=/^[A-Za-z0-9]{8}$/;

/**
 * Read-only legal continuation review. This is native GigaChess, not chess.js:
 * every SAN token is applied to the same position with turn/castling/ep state.
 * Raw untrusted PGN tags, comments, branches and null moves are forbidden.
 */
export function validatePuzzleSanContinuation(fen:string,movetext:string){
 const board=Board.fromFen(fen);
 const spaced=movetext.replace(/\b([1-9]\d{0,3})\.(\.\.)?(?=[A-Za-z])/g,
  (_raw,n:string,dots:string|undefined)=>n+"."+(dots??"")+" ");
 const tokens=spaced.trim().split(/\s+/).filter(Boolean);
 let plies=0,awaitingSan=false;
 for(const token of tokens){
  const label=/^([1-9]\d{0,3})\.(\.\.)?$/.exec(token);
  if(label){
   if(awaitingSan)invalid("A numbered move must contain legal SAN");
   if(Number(label[1])!==board.fullmove||Boolean(label[2])!==(board.turn===Color.Black))
    invalid("Move number or side does not match the reviewed FEN");
   awaitingSan=true;continue;
  }
  if(!/^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)(?:[+#])?[!?]{0,2}$/.test(token))
   invalid("Puzzle continuation contains invalid SAN notation");
  const move=board.parseSan(token.replace(/[!?]{1,2}$/,""));
  if(move===null||!board.play(move))throw new PuzzleReviewError("VALIDATION_ERROR",
   "Puzzle continuation has an illegal or ambiguous SAN move at ply "+(plies+1));
  plies++;awaitingSan=false;
 }
 if(!plies||awaitingSan)invalid("Puzzle continuation needs a complete legal move");
 return {legalPlyCount:plies,endingFen:board.toFen()};
}

/** Image-to-position interpretation is a proposal, NEVER a confirmed import.
 * The teacher must inspect the board and moves in this preview before a
 * separate explicitly-approved provider action can create a Lichess chapter.
 */
export function buildPuzzlePreview(input:PuzzleDraft):PuzzlePreview{
  if(!idPattern.test(input.studyId))invalid("A Lichess study ID has eight letters or digits");
  const chapterName=input.chapterName.trim();
  if(chapterName.length<1||chapterName.length>100||
     /[\x00-\x1f\x7f]/.test(chapterName))
    invalid("Chapter name must be 1–100 characters with no control characters");
  const {board,sideToMove,canonical}=fenBoard(input.fen);
  const moves=input.moves.trim().replace(/\s+/g," ");
  if(moves.length<1||moves.length>2500)
    invalid("Provide reviewed solution moves in short PGN/SAN notation");
  if(!/^[0-9A-Za-z\s.+#?!x=O\-/*]+$/.test(moves)||
     moves.includes(".. ..")||moves.includes("--"))
    invalid("Only reviewed chess SAN moves are allowed; no PGN tags or comments");
  const orientation=input.orientation??sideToMove;
  if(orientation!=="white"&&orientation!=="black")invalid("Invalid board orientation");
  const body=moves.replace(/\s*\*$/,"").trim();
  if(!body)invalid("At least one solution move is required");
  const {legalPlyCount,endingFen}=validatePuzzleSanContinuation(canonical,body);
  const pgn=[
    '[Event "ChessCoachPal reviewed puzzle"]',
    '[Site "https://lichess.org"]',
    '[Result "*"]',
    '[Variant "Standard"]',
    '[SetUp "1"]',
    `[FEN "${canonical}"]`,
    '[White "Puzzle"]',
    '[Black "Puzzle"]',
    "",
    body+" *",
  ].join("\n");
  const sha256=createHash("sha256").update(JSON.stringify({
    studyId:input.studyId,chapterName,orientation,pgn,
  })).digest("hex");
  return {
    studyId:input.studyId,chapterName,fen:canonical,moves:body,
    orientation,pgn,sha256,board,sideToMove,
    continuationMovesVerified:true,legalPlyCount,endingFen,rulesEngine:"GigaChess",
  };
}

/** Chess position review: no automatic proof of how a photo was reached. */
export function validateFenPosition(fen:string,source:"manual"|"image"="manual"){
 const parsed=fenBoard(fen);
 return {...parsed,source,
  consistency:"structurally_and_statically_valid" as const,
  requiresTeacherConfirmation:true,
  unknownGameState:source==="image"?
   ["sideToMove","castlingRights","enPassant","halfmoveClock","fullmoveNumber"]:[],
  continuationMovesVerified:false,rulesEngine:"GigaChess" as const,
  warning:source==="image"?
   "Verify every square and all unknown game-state fields; the image cannot establish castling or turn.":
   "Static checks and GigaChess FEN loading passed. No continuation was supplied; the position origin remains unverified.",
 };
}
