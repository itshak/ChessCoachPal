import {describe,expect,it} from "vitest";
import {materialReplay} from "./material-replay";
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
