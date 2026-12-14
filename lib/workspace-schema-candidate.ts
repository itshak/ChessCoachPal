/** Construction only. Fail closed outside an explicitly enabled CI loopback
 * runtime; exact successor activation replaces this gate, not a live migration. */
export function workspaceSchemaCandidateEnabled(){
 if(process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE!=="true"||process.env.CI!=="true")return false;
 try{return ["localhost","127.0.0.1","[::1]"].includes(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??"").hostname)}catch{return false}
}
