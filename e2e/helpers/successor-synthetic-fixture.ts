import {execFileSync} from "node:child_process";

/**
 * Privileged setup for read-only regression scenarios that need a large
 * synthetic schedule or historical records. Never use this to exercise a
 * product mutation: those must go through the actual owner JWT/RPC.
 * The only target is this run's unique disposable successor container.
 */
export type SyntheticSessionFixture={
 id?:string;teacher_id:string;workplace_id:string;student_id?:string|null;group_id?:string|null;
 title:string;starts_at:string;duration_minutes:number;local_timezone:string;
 status?:string;lesson_note?:string;
};

export function insertSyntheticSessions(rows:readonly SyntheticSessionFixture[]){
 if(!rows.length||rows.length>1000)throw Error("Expected 1–1000 synthetic fixture rows");
 const run=process.env.GITHUB_RUN_ID,attempt=process.env.GITHUB_RUN_ATTEMPT;
 const target=process.env.CCP_SUCCESSOR_TEST_DB;
 if(process.env.CI!=="true"||process.env.GITHUB_ACTIONS!=="true"||process.env.CCP_SYNTHETIC_SCHEMA!=="1"
  ||!run||!attempt||!/^\d+$/.test(run)||!/^\d+$/.test(attempt)
  ||target!=="supabase_db_ccp_successor_"+run+"_"+attempt)
  throw Error("Refusing privileged fixture setup outside the exact disposable successor CI stack");
 const encoded=Buffer.from(JSON.stringify(rows),"utf8").toString("base64");
 // The transport is base64 and the SQL identifier/table list is fixed. All
 // supplied records remain subject to the actual successor constraints.
 const sql=`WITH source AS (
  SELECT * FROM jsonb_to_recordset(convert_from(decode('${encoded}','base64'),'UTF8')::jsonb)
   AS x(id uuid,teacher_id uuid,workplace_id uuid,student_id uuid,group_id uuid,
    title text,starts_at timestamptz,duration_minutes integer,local_timezone text,status text,lesson_note text)
 ), made AS (
  INSERT INTO public.teaching_sessions(id,teacher_id,workplace_id,student_id,group_id,title,starts_at,duration_minutes,
   local_timezone,status,lesson_note,planned_location,planned_location_source,planned_duration_source)
  SELECT coalesce(id,gen_random_uuid()),teacher_id,workplace_id,student_id,group_id,title,starts_at,duration_minutes,
   local_timezone,coalesce(status,'scheduled'),coalesce(lesson_note,''),
   ROW('unspecified','unspecified',NULL,NULL,NULL,NULL)::public.coaching_location,'unspecified','occurrence'
  FROM source RETURNING id,starts_at
 )
 SELECT coalesce(jsonb_agg(to_jsonb(made) ORDER BY starts_at,id),'[]'::jsonb) FROM made;`;
 const output=execFileSync("docker",["exec","-i",target,"psql","-XqAt","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",timeout:30000,maxBuffer:2*1024*1024});
 const result=JSON.parse(output) as {id:string;starts_at:string}[];
 if(result.length!==rows.length)throw Error("Incomplete synthetic schedule fixture");
 return result;
}
