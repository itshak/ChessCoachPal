#!/usr/bin/env node
/**
 * Read-only source inventory for the single pre-v1 canonical baseline.
 * This does not claim equivalence with a privately deployed database.
 */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const sql=readFileSync(new URL("../supabase/migrations/20261107000000_chesscoachpal_baseline.sql",import.meta.url),"utf8");
const types=readFileSync(new URL("../lib/supabase/successor-database.generated.ts",import.meta.url),"utf8");
const names=[...sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"public"|public)\.(?:"([^"]+)"|([a-z_][a-z0-9_]*))\s*\(/gi)]
 .map(m=>m[1]??m[2]).sort();
const duplicate=names.filter((n,i)=>names.indexOf(n)!==i);
if(duplicate.length)throw new Error("Duplicate CREATE TABLE: "+duplicate.join(", "));
// All physical public tables in the exact accepted successor baseline are
// generated directly into lib/supabase/successor-database.generated.ts.
const internalSqlOnly=new Set([]);
const tablesBlock=types.slice(types.indexOf("Tables: {"),types.indexOf("Views: {"));
function extractColumns(section){
 const open=section.indexOf("(");
 if(open<0)return [];
 let depth=0,start=open+1,inQuote=false;
 const items=[];
 for(let i=open;i<section.length;i++){
  const ch=section[i];
  if(ch==="'"){inQuote=!inQuote;continue;}
  if(inQuote)continue;
  if(ch==="("){depth++;if(depth===1)start=i+1;}
  else if(ch===")"){
   if(depth===1){items.push(section.slice(start,i));break;}
   depth--;
  }else if(ch===","&&depth===1){items.push(section.slice(start,i));start=i+1;}
 }
 const colRe=/^(?:--[^\n]*\n\s*)*(?:"([^"]+)"|([a-z_][a-z0-9_]*))\s+"?(?:public\.)?(uuid|text|integer|bigint|boolean|numeric|date|timestamptz|timestamp|jsonb|json|smallint|time|character varying|double precision|real|coaching_[a-z0-9_]+|rsvp_status)\b/i;
 const reserved=new Set(["constraint","primary","foreign","unique","check","exclude"]);
 const cols=[];
 for(const raw of items){
  const m=colRe.exec(raw.trim());
  const col=m?(m[1]??m[2]):null;
  if(col&&!reserved.has(col.toLowerCase()))cols.push(col);
 }
 return cols;
}
const rows=names.map(name=>{
 const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
 const rls=new RegExp('ALTER\\s+TABLE\\s+(?:ONLY\\s+)?(?:"public"|public)\\.(?:"'+escaped+'"|'+escaped+')\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY','i').test(sql);
 const tableStart=new RegExp('CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(?:"public"|public)\\.(?:"'+escaped+'"|'+escaped+')\\s*\\(','i').exec(sql);
 const section=tableStart?sql.slice(tableStart.index,sql.indexOf(";",tableStart.index)+1):"";
 const declaredColumns=extractColumns(section);
 const typed=new RegExp('(?:"'+escaped+'"|\\b'+escaped+'):\\s*\\{\\s*Row:\\s*\\{').test(tablesBlock);
 return {table:name,column_count:declaredColumns.length,columns:declaredColumns,rls_enabled:rls,typescript_contract:typed,
  type_ownership:typed?"declared":internalSqlOnly.has(name)?"internal_sql_only":"unreviewed"};
});
const inventory={
 source:"supabase/migrations/20261107000000_chesscoachpal_baseline.sql",
 sha256:createHash("sha256").update(sql).digest("hex"),
 source_only:true,
 table_count:rows.length,
 typed_count:rows.filter(r=>r.typescript_contract).length,
 untyped_count:rows.filter(r=>!r.typescript_contract).length,
 internal_sql_only_count:rows.filter(r=>r.type_ownership==="internal_sql_only").length,
 unreviewed_type_ownership:rows.filter(r=>r.type_ownership==="unreviewed").map(r=>r.table),
 stale_internal_ownership:[...internalSqlOnly].filter(n=>!names.includes(n)||rows.find(r=>r.table===n)?.typescript_contract),
 rls_missing:rows.filter(r=>!r.rls_enabled).map(r=>r.table),
 tables:rows,
};
if(process.argv.includes("--strict")){
 if(inventory.rls_missing.length)throw new Error("RLS missing: "+inventory.rls_missing.join(", "));
 if(inventory.unreviewed_type_ownership.length)throw new Error("Unreviewed type ownership: "+inventory.unreviewed_type_ownership.join(", "));
 if(inventory.stale_internal_ownership.length)throw new Error("Stale internal ownership: "+inventory.stale_internal_ownership.join(", "));
}
if(process.argv.includes("--json"))process.stdout.write(JSON.stringify(inventory,null,2)+"\n");
else{
 process.stdout.write("Canonical SQL "+inventory.sha256+"\n");
 process.stdout.write("Tables "+inventory.table_count+"; typed "+inventory.typed_count+"; untyped "+inventory.untyped_count+"; RLS missing "+inventory.rls_missing.length+"\n");
 for(const row of rows)process.stdout.write([row.table,row.rls_enabled?"RLS":"NO_RLS",row.type_ownership].join("\t")+"\n");
}
