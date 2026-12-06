import {describe,expect,it} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {financeLedgerList} from "@/lib/server/finance-ledger-service";

describe("financeLedgerList deterministic ordering",()=>{
 it("applies deterministic tiebreakers to every ledger query including components, participants and terms",async()=>{
  const orders=new Map<string,Array<[string,boolean]>>();
  const stub=(table:string)=>{
   const tableOrders:Array<[string,boolean]>=[];
   orders.set(table,tableOrders);
   const chain={
    select:()=>chain,
    eq:()=>chain,
    in:()=>chain,
    order:(column:string,opts?:{ascending?:boolean})=>{
     tableOrders.push([column,opts?.ascending??true]);
     return chain;
    },
    limit:async()=>{
     if(table==="teaching_sessions")return {data:[{id:"s1",title:"L1",starts_at:"2026-01-01T10:00:00Z",actual_starts_at:null,status:"completed",workplace_id:"w1",student_id:"st1",group_id:null}],error:null};
     if(table==="compensation_agreement_versions")return {data:[{id:"v1",agreement_id:"a1",agreement_role:"coach_earning",model:"coach_compensation",revision:1,currency:"USD",effective_from:"2026-01-01",workplace_id:"w1"}],error:null};
     return {data:[],error:null};
    },
   };
   return chain;
  };
  const db={from:(table:string)=>stub(table)} as unknown as SupabaseClient;
  const result=await financeLedgerList(db,"teacher-1");
  expect(result.limitPerCategory).toBe(100);
  for(const table of ["financial_obligations","received_payments","payment_allocations","financial_reversals","compensation_agreement_versions"]){
   expect(orders.get(table),table).toEqual([["created_at",false],["id",false]]);
  }
  expect(orders.get("teaching_sessions")).toEqual([["starts_at",false],["id",false]]);
  for(const table of ["students","class_groups","workplaces"]){
   expect(orders.get(table),table).toEqual([["name",true],["id",true]]);
  }
  expect(orders.get("session_participants")).toEqual([["session_id",true],["student_id",true]]);
  expect(orders.get("session_financial_terms_snapshots")).toEqual([
   ["review_revision",false],["session_id",true],["role",true],["student_id",true],
  ]);
  expect(orders.get("compensation_agreement_components")).toEqual([
   ["ordinal",true],["version_id",true],["id",true],
  ]);
 });
});
