import {describe,it,expect} from "vitest";
import {canWarmWorkspace,shouldSpeculate,isFreshHydration,CORE_WORKSPACES,WORKSPACE_ROUTES} from "./navigation-performance";
describe("bounded workspace navigation cache",()=>{
 it("warms only known teacher destinations",()=>{
  expect(CORE_WORKSPACES.every(canWarmWorkspace)).toBe(true);
  expect(WORKSPACE_ROUTES.every(canWarmWorkspace)).toBe(true);
  for(const href of ["/login","/auth/confirm","/api/students","/portal/token","https://other.example","/students/secret","/coaching?untrusted=1"])expect(canWarmWorkspace(href)).toBe(false);
 });
 it("does not speculate on data-saving or very slow connections",()=>{
  expect(shouldSpeculate({saveData:true})).toBe(false);
  expect(shouldSpeculate({effectiveType:"2g"})).toBe(false);
  expect(shouldSpeculate({effectiveType:"4g"})).toBe(true);
 });
 it("skips duplicate initial fetches only for recently hydrated data",()=>{
  expect(isFreshHydration(1000,5999)).toBe(true);
  expect(isFreshHydration(1000,6000)).toBe(false);
  expect(isFreshHydration(1000,999)).toBe(false);
  expect(isFreshHydration(undefined,1000)).toBe(false);
 });
});
