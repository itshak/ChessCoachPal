import {expect,it} from "vitest";
import {identifyDimensions,seedDimensionId} from "./skills";

const teacher="9b89919b-c12c-49df-b6fc-369b9445b17a";
const dimension={id:seedDimensionId(teacher,"tactics"),name:"Tactics",sort_order:1};
it("identifies unrenamed defaults only by their owner-scoped system identity",()=>{
 expect(identifyDimensions(teacher,[dimension])).toEqual([{...dimension,systemKey:"tactics"}]);
 for(const literal of [{...dimension,name:"Calculation"},{...dimension,id:"acc40e45-3770-49c9-85fc-878734f85456"}]){
  expect(identifyDimensions(teacher,[literal])).toEqual([literal]);
 }
 expect(identifyDimensions("another teacher",[dimension])).toEqual([dimension]);
});
it("keeps historical custom labels literal even when the spelling and sort order match",()=>{
 const fixture={id:"a1000000-0000-0000-0000-000000000001",name:"Tactics",sort_order:0};
 expect(identifyDimensions(teacher,[fixture])).toEqual([fixture]);
 expect(identifyDimensions("00000000-0000-0000-0000-000000000001",[fixture])[0].systemKey).toBe("tactics");
});
