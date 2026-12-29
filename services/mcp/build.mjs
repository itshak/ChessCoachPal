// Bun build is server-only. Next continues to enforce the server-only marker
// on its own client dependency graph; the neutral MCP bundle cannot import
// Next, React or their server-specific adapters.
const result=await Bun.build({
  entrypoints:["services/mcp/handler.ts"],
  outdir:"build/mcp",
  naming:"handler.mjs",
  target:"node",
  external:["pgnvault"],
  format:"esm",
  sourcemap:"none",
  plugins:[{
    name:"standalone-mcp-boundary",
    setup(build){
      build.onResolve({filter:/^server-only$/},()=>({path:"server-only",namespace:"mcp-server-boundary"}));
      build.onLoad({filter:/.*/,namespace:"mcp-server-boundary"},()=>({contents:"export {};",loader:"js"}));
      build.onResolve({filter:/^(next|next-intl|react|react-dom)(\/|$)/},args=>{
        throw new Error("Framework dependency reached standalone MCP: "+args.path+" from "+args.importer);
      });
    },
  }],
});
if(!result.success){
  for(const log of result.logs)console.error(log.message);
  process.exit(1);
}
console.log("Standalone MCP bundle built");
