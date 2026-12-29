import {v5 as uuidV5} from "uuid";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Default skill dimensions, seeded lazily the first time a
 * teacher's dimension list is read — so future sign-ups get them too,
 * which a migration-time seed can't do.
 */
// Keys and namespace are persistent identity. The stored name is editable.
export const systemSkills = {
  opening: "Opening principles",
  tactics: "Tactics",
  calculation: "Calculation",
  positional: "Positional understanding",
  endgames: "Endgames",
  timeManagement: "Time management",
  strategy: "Strategy",
} as const;
type SystemSkill = keyof typeof systemSkills;
const defaults: SystemSkill[] = ["opening","tactics","calculation","positional","endgames","timeManagement"];
export const DEFAULT_DIMENSIONS = defaults.map(key=>systemSkills[key]);

export function seedDimensionId(teacherId:string,key:SystemSkill){
  return uuidV5("chesscoachpal/skill/"+teacherId+"/"+key, uuidV5.URL);
}

// These exact historical identities are declared in supabase/seed.sql.
// Other old rows have no origin field. Neither sort order nor spelling
// identifies a system skill. Renaming a default makes its name literal.
export function identifyDimensions(teacherId:string,rows:SkillDimension[]){
  const known=new Map<string,SystemSkill>(defaults.map(key=>[seedDimensionId(teacherId,key),key]));
  if(teacherId==="00000000-0000-0000-0000-000000000001"){
    const fixture:SystemSkill[]=["tactics","calculation","endgames","strategy"];
    fixture.forEach((key,index)=>known.set("a1000000-0000-0000-0000-00000000000"+(index+1),key));
  }
  return rows.map(({id,name,sort_order})=>{
    const key=known.get(id);
    return key&&name===systemSkills[key]?{id,name,sort_order,systemKey:key}:{id,name,sort_order};
  });
}

export interface SkillDimension {
  id: string;
  name: string;
  sort_order: number;
  systemKey?: SystemSkill;
}

export async function readDimensions(
  supabase: SupabaseClient,
  teacherId: string
): Promise<SkillDimension[]> {
  const { data: existing, error } = await supabase
    .from("skill_dimensions")
    .select("id, name, sort_order")
    .eq("teacher_id", teacherId)
    .order("sort_order")
    .order("name");

  if (error) throw new Error(error.message);
  return identifyDimensions(teacherId,existing);
}

export async function getOrSeedDimensions(
  supabase: SupabaseClient,
  teacherId: string
): Promise<SkillDimension[]> {
  const existing=await readDimensions(supabase,teacherId);
  if (existing.length > 0) return existing;

  const { data: seeded, error: seedError } = await supabase
    .from("skill_dimensions")
    .insert(
      defaults.map((key, i) => ({
        id: seedDimensionId(teacherId,key),
        teacher_id: teacherId,
        name: systemSkills[key],
        sort_order: i,
      }))
    )
    .select("id, name, sort_order");

  if (seedError) {
    // Concurrent seed from another request — re-read instead of failing.
    if (seedError.code === "23505") {
      const { data: reread } = await supabase
        .from("skill_dimensions")
        .select("id, name, sort_order")
        .eq("teacher_id", teacherId)
        .order("sort_order")
        .order("name");
      return identifyDimensions(teacherId,reread ?? []);
    }
    throw new Error(seedError.message);
  }

  return identifyDimensions(teacherId,seeded);
}
