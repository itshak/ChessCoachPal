import {describe,expect,it} from "vitest";
import {materialReplay,scoreLabel} from "./material-replay";
describe("material replay",()=>{
 it("replays canonical legal mainline and variations without modifying source",()=>{
  const line=materialReplay(undefined,"1. e4 e5 (1... c5 {Sicilian}) 2. Nf3 *");
  expect(line).toHaveLength(4);expect(line[1].label).toBe("1. e4");
  expect(line[2].branches[0][1].label).toBe("1... c5");
  expect(line[2].branches[0][1].comments).toEqual(["Sicilian"]);
  expect(line[3].fen).not.toEqual(line[0].fen);
 });
 it("supports a saved puzzle position and rejects invalid moves",()=>{
  const fen="7k/8/6K1/8/8/8/8/R7 w - - 0 1";
  expect(materialReplay(fen,"1. Ra8# *")[1].fen).toMatch(/^R6k/);
  expect(()=>materialReplay(fen,"1. Qh5 *")).toThrow();
  expect(()=>materialReplay(undefined,"1. e4 e5 (1... Qa5) *")).toThrow();
  expect(()=>materialReplay("8/8/8/8/8/8/8/8 w - - 0 1")).toThrow();
 });
});
it("numbers Black only when opening a score or variation",()=>{
 const game=materialReplay(undefined,"1. e4 e5 (1... c5 2. Nf3 d6) 2. Nf3 Nc6 3. Bb5 Nf6 *");
 expect(game.map(scoreLabel)).toEqual(["","1. e4","e5","2. Nf3","Nc6","3. Bb5","Nf6"]);
 expect(game[2].branches[0].map(scoreLabel)).toEqual(["","1... c5","2. Nf3","d6"]);
 expect(materialReplay(game[1].fen,"1... e5 2. Nf3 Nc6 *").map(scoreLabel)).toEqual(["","1... e5","2. Nf3","Nc6"]);
 expect(game[2].label).toBe("1... e5");
});

it.each([
 ["r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 17","17... O-O *","r4rk1/8/8/8/8/8/8/R3K2R w KQ - 1 18"],
 ["7k/8/8/3pP3/8/8/8/K7 w - d6 0 5","5. exd6 *","7k/8/3P4/8/8/8/8/K7 b - - 0 5"],
 ["7k/P7/8/8/8/8/8/K7 w - - 0 9","9. a8=Q+ *","Q6k/8/8/8/8/8/8/K7 b - - 0 9"],
])("checks the exact native position after %s",(fen,moves,expected)=>{
 const line=materialReplay(fen,moves);
 expect(line).toHaveLength(2);
 expect(line[1].fen).toBe(expected);
 expect(line[1].label).toBe(moves.slice(0,-2));
});
