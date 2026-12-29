import {describe,expect,it} from "vitest";
import {materialFilters,type LibraryView} from "./material-library-client";
const collection={id:"12345678-1234-4321-8123-123456789abc",archivedAt:null} as NonNullable<LibraryView["collection"]>;
describe("Finder view contract",()=>{
 it("maps root to existing uncategorized read, with global search when explicit",()=>{
  expect(materialFilters({view:"root"})).toEqual({view:"uncategorized",archive:"active"});
  expect(materialFilters({view:"root"},"Lucena")).toEqual({view:"all",archive:"active"});
 });
 it("uses direct membership unless searching a subtree",()=>{
  expect(materialFilters({view:"collection",collection})).toMatchObject({view:"collection",collectionId:collection.id,descendants:false});
  expect(materialFilters({view:"collection",collection},"Lucena")).toMatchObject({descendants:true});
 });
});
