// Export ONLY synthetic preview source; never copy production code, env or user records.
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
const repo=fileURLToPath(new URL("..",import.meta.url));
const out=resolve(process.argv[2]||"");
if(!process.argv[2]||out===repo)throw new Error("Specify a new isolated export directory");
await mkdir(join(out,"src"),{recursive:true});
const lab=join(repo,"experiments/design-lab");
for(const file of ["ark.jsx","brand.jsx","coach-context.jsx","prototype-data.js","review-prototype.jsx","review-materials.jsx","review-material-board.jsx","review-identity.jsx","review-identity.css","prototype.css","style.css","logo-source.svg"]){
 const content=(await readFile(join(lab,"src",file),"utf8")).replaceAll("../../../app/design-lab/fixtures.ts","./fixtures.ts").replaceAll("../../../public/provider-marks/","./").replaceAll("../../../components/ui/strength-dial","./strength-dial").replaceAll("../../../components/ui/student-visuals","./student-visuals").replaceAll("../../../components/ui/workspace-focus","./workspace-focus").replaceAll("../../../lib/material-replay","./material-replay");
 await writeFile(join(out,"src",file),content);
}
for(const file of ["strength-dial.tsx","strength-dial.css","student-visuals.tsx","student-visuals.css","workspace-focus.ts"])await writeFile(join(out,"src",file),await readFile(join(repo,"components/ui",file)));
// The same pure board helpers as the browser. Keep the allowlist free of server modules.
for(const file of ["material-replay.ts","fen-board.ts","fen-legality.ts"])await writeFile(join(out,"src",file),await readFile(join(repo,"lib",file)));
for(const mark of ["lichess.svg","chesscom.svg","fide.png"])await writeFile(join(out,"src",mark),await readFile(join(repo,"public/provider-marks",mark)));
await writeFile(join(out,"src/fixtures.ts"),await readFile(join(repo,"app/design-lab/fixtures.ts")));
await writeFile(join(out,"index.html"),'<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><title>ChessCoachPal · Workspace preview</title></head><body><div id="root"></div><script type="module" src="/src/review-prototype.jsx"></script></body></html>');
await writeFile(join(out,"package.json"),JSON.stringify({name:"chesscoachpal-workspace-preview",private:true,type:"module",scripts:{build:"vite build"},dependencies:{"@ark-ui/react":"5.37.0",gigaboard:"1.10.2",gigachess:"0.10.0",react:"19.2.3","react-dom":"19.2.3"},devDependencies:{vite:"7.3.1"}},null,2));
await writeFile(join(out,"vite.config.mjs"),'import {defineConfig} from "vite"; export default defineConfig({base:"./",publicDir:false,esbuild:{jsx:"automatic"}});');
await writeFile(join(out,"vercel.json"),JSON.stringify({headers:[{source:"/(.*)",headers:[{key:"X-Robots-Tag",value:"noindex, nofollow"},{key:"Referrer-Policy",value:"no-referrer"},{key:"Content-Security-Policy",value:"default-src 'self'; connect-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"}]}]},null,2));
console.log(out);
