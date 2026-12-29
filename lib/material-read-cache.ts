import {NAVIGATION_CACHE_SECONDS} from "./navigation-performance";

type Entry={expires:number;promise:Promise<unknown>;value?:unknown};
/** One mounted teacher/workplace view owns one instance. Only successful reads survive.
 * Clearing the map also detaches outstanding promises so old reads cannot repopulate it. */
export class ScopedReadCache {
 private entries=new Map<string,Entry>();
 constructor(private limit=40,private ttl=NAVIGATION_CACHE_SECONDS*1000){}
 clear(){this.entries.clear();}
 private valid(key:string){
  const item=this.entries.get(key);
  if(item&&item.expires>Date.now())return item;
  this.entries.delete(key);
 }
 private put(key:string,item:Entry){
  this.entries.set(key,item);
  if(this.entries.size>this.limit)this.entries.delete(this.entries.keys().next().value!);
 }
 seed<T>(key:string,value:T,loadedAt:number){
  this.put(key,{value,promise:Promise.resolve(value),expires:loadedAt+this.ttl});
 }
 peek<T>(key:string){return this.valid(key)?.value as T|undefined;}
 read<T>(key:string,fetcher:()=>Promise<T>):Promise<T>{
  const hit=this.valid(key);
  if(hit)return hit.promise as Promise<T>;
  const entry:Entry={expires:Date.now()+this.ttl,promise:fetcher()};
  this.put(key,entry);
  entry.promise.then(value=>{entry.value=value;},()=>{
   if(this.entries.get(key)===entry)this.entries.delete(key);
  });
  return entry.promise as Promise<T>;
 }
}

export {ScopedReadCache as MaterialReadCache};
