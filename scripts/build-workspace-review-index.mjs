import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from "node:fs";
import {join,relative} from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
const root="test-results";
mkdirSync(root,{recursive:true});
function files(dir){
 return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
  const path=join(dir,entry.name);
  return entry.isDirectory()?files(path):/^shell-.*\.png$/.test(entry.name)?[path]:[];
 });
}
const sha=process.env.GITHUB_SHA||execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
const screenshots=files(root).sort().map(path=>({
 path:relative(root,path).split("\\").join("/"),sha256:createHash("sha256").update(readFileSync(path)).digest("hex")
}));
const manifest={source:sha,workflowRun:process.env.GITHUB_RUN_ID??null,status:"captured screenshots; not visual acceptance",screenshots};
writeFileSync(join(root,"workspace-review-manifest.json"),JSON.stringify(manifest,null,2)+"\n");
const escape=s=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const href=s=>s.split("/").map(encodeURIComponent).join("/");
const cards=screenshots.map(item=>'<figure><a href="'+href(item.path)+'"><img loading="lazy" src="'+href(item.path)+'" alt="'+escape(item.path)+'"></a><figcaption>'+escape(item.path)+'</figcaption></figure>').join("\n");
writeFileSync(join(root,"workspace-review-index.html"),'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ChessCoachPal production review</title><style>body{font:15px system-ui;background:#1c1d23;color:#f1f2f8;margin:24px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:18px}figure{margin:0;background:#272932;padding:10px;border-radius:8px}img{width:100%;height:240px;object-fit:contain;background:#15161a}figcaption{overflow-wrap:anywhere;font-size:12px;margin-top:8px}code{overflow-wrap:anywhere}a{color:#b3a9e8}</style><h1>Production screenshot evidence</h1><p>Source: <code>'+escape(sha)+'</code> · '+screenshots.length+' captures. Open images at full size. These are not visual acceptance.</p><p><a href="workspace-review-manifest.json">SHA-256 manifest</a></p><main>'+cards+'</main></html>');
if(!existsSync(join(root,"workspace-review-index.html")))throw Error("Index generation failed");
console.log("Indexed "+screenshots.length+" production screenshots");
