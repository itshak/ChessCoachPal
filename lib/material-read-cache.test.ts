import {it,expect,vi} from "vitest";
import {MaterialReadCache} from "./material-read-cache";
it("coalesces concurrent reads and isolates instances, failed loads and invalidated requests",async()=>{
 const a=new MaterialReadCache(),b=new MaterialReadCache();
 let finish!:(value:string)=>void;
 const pending=a.read("x",()=>new Promise<string>(resolve=>{finish=resolve}));
 const fetch=vi.fn(async()=>"new");
 expect(a.read("x",fetch)).toBe(pending);
 expect(fetch).not.toHaveBeenCalled();
 a.clear();
 expect(await a.read("x",fetch)).toBe("new");
 finish("old");await pending;
 expect(a.peek("x")).toBe("new");
 expect(b.peek("x")).toBeUndefined();
 await expect(b.read("x",async()=>{throw Error("offline")})).rejects.toThrow("offline");
 expect(await b.read("x",fetch)).toBe("new");
});
it("bounds retained records and expires old snapshots",async()=>{
 const cache=new MaterialReadCache(2,1000);
 const now=Date.now();
 cache.seed("expired",1,now-1100);
 expect(cache.peek("expired")).toBeUndefined();
 for(const key of ["a","b","c"])await cache.read(key,async()=>key);
 expect(cache.peek("a")).toBeUndefined();
 expect(cache.peek("b")).toBe("b");
});
