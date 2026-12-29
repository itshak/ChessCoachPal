"use client";
import type {LibraryCollection,LibraryMaterialSummary,LibraryExportRow} from "@/lib/material-library-read-contract";
import {libraryPublicPlanSchema} from "@/lib/material-library-preview-contract";
import {libraryReceiptSchema,LIBRARY_REVIEW_LIMIT} from "@/lib/material-library-review-contract";
import {materialLibraryOperations} from "@/lib/material-library-operations";
import {z} from "zod";
export type LibraryView={view:"root"|"all"|"uncategorized"|"collection";collection?:LibraryCollection;descendants?:boolean;archive?:"active"|"archived"|"all"};
export type Page<T>={items:T[];nextCursor:string|null;libraryRevision:number};
export type Plan=z.infer<typeof libraryPublicPlanSchema>;
export type Receipt=z.infer<typeof libraryReceiptSchema>;
export type {LibraryCollection,LibraryMaterialSummary,LibraryExportRow};
export class LibraryClientError extends Error{constructor(public code:string){super(code);}}
export async function libraryCall<T>(suffix:string,input:Record<string,unknown>={},signal?:AbortSignal):Promise<T>{
 const op=materialLibraryOperations.find(o=>o.suffix===suffix);
 if(!op)throw new LibraryClientError("INVALID_INPUT");
 const parsed=op.schema.safeParse(input);
 if(!parsed.success)throw new LibraryClientError("INVALID_INPUT");
 const body=JSON.stringify(parsed.data);
 if(new TextEncoder().encode(body).length>LIBRARY_REVIEW_LIMIT)throw new LibraryClientError("LIMIT_EXCEEDED");
 const params=new URLSearchParams();
 if(op.method==="GET")for(const [k,v] of Object.entries(parsed.data as Record<string,unknown>))if(v!==undefined)params.set(k,String(v));
 const response=await fetch(op.path+(op.method==="GET"?"?"+params:""),{method:op.method,cache:"no-store",signal,
  ...(op.method==="GET"?{}:{headers:{"Content-Type":"application/json"},body})});
 const result=await response.json();
 if(!response.ok||result.ok!==true)throw new LibraryClientError(typeof result.error?.code==="string"?result.error.code:"RETRYABLE_CONFLICT");
 return result.data as T;
}
export function materialFilters(view:LibraryView,query=""){return {view:view.view==="root"?(query.trim()?"all":"uncategorized"):view.view,archive:view.archive??"active",
 ...(view.view==="collection"?{collectionId:view.collection!.id,descendants:!!query.trim()||!!view.descendants,
 includeArchivedCollection:!!view.collection?.archivedAt}:{} )};}
