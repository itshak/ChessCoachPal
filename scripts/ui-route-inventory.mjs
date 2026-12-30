import {readFileSync,readdirSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const data=JSON.parse(readFileSync('docs/UI_ROUTE_INVENTORY.json','utf8'));
const markdown='docs/UI_ROUTE_INVENTORY.md';
const statuses=Object.keys(data.status_definitions);
const evidenceKeys=['desktop','mobile','locale_rtl','theme','keyboard','automated_accessibility','real_at'];
function scan(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?scan(join(dir,e.name)):e.name==='page.tsx'?[join(dir,e.name)]:[]);}
function route(file){return '/'+file.split('/').slice(1,-1).filter(p=>!(p.startsWith('(')&&p.endsWith(')'))&&!p.startsWith('@')).join('/');}
const files=scan('app').sort(),listed=data.pages.map(p=>p.source).sort();
if(JSON.stringify(files)!==JSON.stringify(listed))throw Error('UI route inventory mismatch; unlisted: '+files.filter(f=>!listed.includes(f))+'; stale: '+listed.filter(f=>!files.includes(f)));
const seen=new Set();
for(const page of data.pages){
 if(seen.has(page.route)||route(page.source)!==page.route)throw Error('Duplicate or incorrect route '+page.route);seen.add(page.route);
 if(!statuses.includes(page.status)||!page.shared_components||!page.required_states||!page.remaining_checks||!page.area)throw Error('Incomplete inventory '+page.route);
 if(evidenceKeys.some(k=>typeof page.evidence[k]!=='string'||!page.evidence[k].trim())||!Array.isArray(page.evidence.receipts))throw Error('Missing evidence dimensions '+page.route);
 if(page.status==='VERIFIED'&&(!page.source_candidate||!page.evidence.receipts.length||evidenceKeys.some(k=>/PENDING|NOT VERIFIED/i.test(page.evidence[k]))))throw Error('Verification requires exact evidence or explicit adjudication: '+page.route);
}
for(const surface of data.other_user_facing_surfaces) for(const file of surface.source.split('; ')) if(!existsSync(file))throw Error('Missing auxiliary UI source '+file);
const counts=Object.fromEntries(statuses.map(s=>[s,data.pages.filter(p=>p.status===s).length]));
const esc=v=>String(v).replaceAll('|','\\|').replaceAll('\n',' ');
let out='# Canonical UI route inventory\n\nGenerated from [UI_ROUTE_INVENTORY.json](UI_ROUTE_INVENTORY.json) (`node scripts/ui-route-inventory.mjs --write`). This is the durable route-level design ledger. Update the JSON as each exact candidate is independently reviewed; the CI guard rejects unlisted or stale app pages and unsupported verification claims. Never promote shell-only work to a verified route.\n\n**Production:** `'+data.current_production.version+'` / `'+data.current_production.commit+'`  \n**Review source checkpoint:** `'+data.review_candidate+'` (not deployed).\n\n**'+data.pages.length+' actual app page routes.** '+Object.entries(counts).map(([k,v])=>k+': '+v).join(' · ')+'.\n\n';
for(const [s,definition] of Object.entries(data.status_definitions))out+='- **'+s+'** — '+definition+'\n';
out+='\n## All actual pages\n\n| Route | Area | Status | Required visible states | Shared foundations | Remaining acceptance |\n|---|---|---|---|---|---|\n';
for(const p of data.pages)out+='| `'+p.route+'` | '+esc(p.area)+' | **'+p.status+'** | '+esc(p.required_states)+' | '+esc(p.shared_components)+' | '+esc(p.remaining_checks)+' |\n';
out+='\nSource files and per-route desktop, mobile, locale/RTL, theme, keyboard, automated accessibility, real AT and exact receipts are explicitly recorded in the [machine-readable inventory](UI_ROUTE_INVENTORY.json). All current candidate evidence is pending or intentionally excluded; historical CI cannot qualify a new visual candidate.\n\n## Additional user-facing surfaces (not page.tsx)\n\n';
for(const p of data.other_user_facing_surfaces)out+='- `'+p.route+'` — **'+p.status+'**. '+p.states+' '+p.remaining+'\n';
out+='\n## Protocol routes (not visual pages)\n\n'+data.technical_protocol_routes.map(p=>'- `'+p.route+'`: '+p.rationale).join('\n')+'\n\n## Design and milestone links\n\n- [Shared production design system](PRODUCTION_DESIGN_SYSTEM.md) — reuse and acceptance, canonical primitives.\n- [Current milestone review](../openspec/changes/2026-11-29-rebuild-coach-workspaces-from-first-principles/2026-12-30-complete-product-review.md) — current source change, observed defects and release gate.\n- [Keyboard-first ADR-0041](adr/0041-keyboard-first-workspace-navigation.md).\n';
if(process.argv.includes('--write'))writeFileSync(markdown,out);else if(readFileSync(markdown,'utf8')!==out)throw Error('Generated Markdown stale; run node scripts/ui-route-inventory.mjs --write');
console.log('UI route inventory:',files.length,'actual pages;',JSON.stringify(counts));
