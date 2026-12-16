/** Guard the production JSX boundary. Native HTML semantics remain in the Ark
 * factory wrappers, not in per-screen JSX. This is a foundation check, not
 * proof that all composite behavior or visual states have been migrated. */
import ts from "typescript";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const files=execFileSync("git",["ls-files","-z","app","components"],{encoding:"utf8"}).split("\0").filter(p=>p.endsWith(".tsx")&&!p.startsWith("app/design-lab/"));
const native=new Set(["button","input","select","textarea","details","summary","dialog","Field.Select"]);
const findings=[],legacy=[];
for(const file of files){
 const text=readFileSync(file,"utf8"),source=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 function visit(node){
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   const name=node.tagName.getText(source);
   if(native.has(name))findings.push(file+":"+(source.getLineAndCharacterOfPosition(node.getStart(source)).line+1)+": "+name);
   if(name==="ArkSelect"&&node.attributes.properties.some(a=>ts.isJsxAttribute(a)&&a.name.getText(source)==="onChange"))
    findings.push(file+": ArkSelect requires the shared composite value callback");
   // The desktop calendar inspector is a persistent reading pane, not a modal.
   // Any new generic popup must use Ark primitives rather than hand-coded roles.
   const role=node.attributes.properties.find(a=>ts.isJsxAttribute(a)&&a.name.getText(source)==="role");
   if(role&&ts.isJsxAttribute(role)&&role.initializer&&ts.isStringLiteral(role.initializer)
     &&["menu","dialog"].includes(role.initializer.text)&&["div","section"].includes(name)
     &&!(file==="components/teacher/schedule/CanonicalScheduleBoard.tsx"&&role.initializer.text==="dialog"))
    findings.push(file+": custom generic "+role.initializer.text+" must use Ark");
  }
  if(ts.isCallExpression(node)&&/^(?:window|globalThis)\.(?:confirm|alert|prompt)$/.test(node.expression.getText(source)))legacy.push(file+":"+(source.getLineAndCharacterOfPosition(node.getStart(source)).line+1));
  ts.forEachChild(node,visit);
 }
 visit(source);
}
console.log("Production JSX files scanned:",files.length);
console.log("Native browser prompt calls:",legacy.length);
for(const item of legacy)console.log(item);
if(findings.length||legacy.length){console.error([...findings,...legacy].join("\n"));process.exitCode=1;}
else console.log("PASS: production JSX uses shared Ark controls or Ark primitives for basic interactive tags");
