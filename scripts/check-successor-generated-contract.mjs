#!/usr/bin/env node
// Run against a materialized disposable successor catalog, never live data.
// The Supabase generator also adds computed fields; those are not columns.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import ts from "typescript";
import assert from "node:assert/strict";
const [catalogPath,typesPath]=process.argv.slice(2);
assert.ok(catalogPath&&typesPath,"Expected catalog and generated TypeScript paths");
const catalog=JSON.parse(readFileSync(catalogPath,"utf8"));
const path=resolve(typesPath);
const program=ts.createProgram([path],{strict:true,noEmit:true,skipLibCheck:true,types:[]});
const source=program.getSourceFile(path),checker=program.getTypeChecker();
assert.ok(source);
const declaration=source.statements.find(n=>ts.isTypeAliasDeclaration(n)&&n.name.text==="Database");
assert.ok(declaration,"Generated Database type missing");
const database=checker.getTypeAtLocation(declaration);
function prop(type,name){
 const s=checker.getPropertyOfType(type,name);
 assert.ok(s,"Missing property "+name);
 return checker.getTypeOfSymbolAtLocation(s,s.valueDeclaration??declaration);
}
const props=type=>checker.getPropertiesOfType(type).map(x=>x.name).sort();
const members=type=>type.isUnion()?type.types:[type];
const strings=type=>members(type).filter(x=>x.isStringLiteral()).map(x=>x.value).sort();
const pub=prop(database,"public"),tables=prop(pub,"Tables"),enums=prop(pub,"Enums"),composites=prop(pub,"CompositeTypes");
const physical=catalog.tables.filter(t=>t.schema==="public"&&["r","p"].includes(t.kind));
assert.deepEqual(props(tables),physical.map(t=>t.name).sort(),"Generated physical table inventory differs");
const sqlEnums=catalog.types.filter(t=>t.schema==="public"&&t.kind==="e");
assert.deepEqual(props(enums),sqlEnums.map(t=>t.name).sort(),"Enum inventory differs");
for(const e of sqlEnums)assert.deepEqual(strings(prop(enums,e.name)),[...e.enum_values].sort(),"Enum differs: "+e.name);
const stringTypes=new Set(["uuid","text","character varying","timestamp with time zone","timestamp without time zone","date","time without time zone","time with time zone","citext"]);
const numberTypes=new Set(["smallint","integer","bigint","numeric","real","double precision"]);
let checked=0;
for(const table of physical){
 assert.ok(table.rls_enabled,"Missing RLS: "+table.name);
 const declared=prop(tables,table.name),row=prop(declared,"Row");
 const columns=catalog.columns.filter(c=>c.schema==="public"&&c.table===table.name);
 const computed=strings(prop(declared,"ComputedFields"));
 for(const field of computed)
  assert.ok(catalog.functions.some(f=>f.schema==="public"&&f.identity.startsWith(field+"(")),"Computed field without catalog routine: "+field);
 assert.deepEqual(props(row),[...new Set([...columns.map(c=>c.name),...computed])].sort(),"Row differs: "+table.name);
 for(const col of columns){
  checked++;
  const full=prop(row,col.name),parts=members(full),where=table.name+"."+col.name;
  const nonnull=parts.filter(x=>!(x.flags&ts.TypeFlags.Null));
  if(col.data_type==="jsonb"||col.data_type==="json")continue; // JSON literal null is distinct from SQL NULL.
  assert.equal(parts.some(x=>Boolean(x.flags&ts.TypeFlags.Null)),!col.not_null,"Nullability differs: "+where);
  assert.ok(nonnull.length>0,where);
  for(const p of nonnull){
   if(stringTypes.has(col.data_type)||sqlEnums.some(e=>e.name===col.data_type))
    assert.ok(p.flags&ts.TypeFlags.StringLike,"Expected string: "+where);
   else if(numberTypes.has(col.data_type))assert.ok(p.flags&ts.TypeFlags.NumberLike,"Expected number: "+where);
   else if(col.data_type==="boolean")assert.ok(p.flags&ts.TypeFlags.BooleanLike,"Expected boolean: "+where);
   else if(col.data_type.endsWith("[]"))assert.ok(checker.isArrayType(p)||checker.isTupleType(p),"Expected array: "+where);
   else if(props(composites).includes(col.data_type))
    assert.deepEqual(props(p),props(prop(composites,col.data_type)),"Composite differs: "+where);
   else throw Error("Unreviewed PostgreSQL wire type: "+col.data_type+" at "+where);
  }
 }
}
assert.ok(checked>1000,"Incomplete catalog");
for(const retired of ["payments","lessons"])assert.ok(!props(tables).includes(retired),"Retired table remains: "+retired);
for(const [table,fields] of Object.entries({students:["default_rate_cents","travel_fee_cents"],teacher_settings:["default_rate_cents","travel_fee_cents","duration_rate_cents","rate_basis","bill_attended"],teaching_sessions:["is_home_visit","slot_rate_cents"],lesson_slots:["rate_cents","is_home_visit"]}))
 for(const field of fields)assert.ok(!props(prop(prop(tables,table),"Row")).includes(field),"Retired column: "+table+"."+field);
console.log(JSON.stringify({physicalTables:physical.length,physicalColumns:checked,enums:sqlEnums.length,exactGeneratedContract:true}));
