import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import type {SupabaseClient} from "@supabase/supabase-js";

/** Use the reviewed catalog writer, not direct inserts that bypass typed
 * content and revision creation. Caller must be a disposable signed owner. */
export async function fixtureMaterial(db:SupabaseClient,title:string,description=""){
 const args={p_kind:"external_link",p_title:title,p_description:description,
  p_source_url:"https://lichess.org/study/abcdef",p_details:{},p_request_id:randomUUID()};
 const created=await db.rpc("ccp_material_catalog_create",args);
 expect(created.error,title).toBeNull();
 expect(created.data.id).toBeTruthy();
 const stored=await db.from("learning_materials").select("id,title").eq("id",created.data.id).single();
 expect(stored.error).toBeNull();
 expect(stored.data).toEqual({id:created.data.id,title});
 const replay=await db.rpc("ccp_material_catalog_create",args);
 expect(replay.error).toBeNull();
 expect(replay.data).toMatchObject({id:created.data.id,replayed:true});
 return created.data.id as string;
}
