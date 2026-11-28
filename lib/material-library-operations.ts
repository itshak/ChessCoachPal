import {z} from "zod";
import {libraryCollectionListSchema,libraryCollectionGetSchema,libraryCollectionResolveSchema,libraryMaterialsListSchema,libraryMembershipListSchema,libraryTemplatesListSchema,libraryClassificationSuggestSchema,libraryExportPageSchema} from "@/lib/material-library-read-contract";
import {libraryCollectionCreateSchema,libraryCollectionRenameSchema,libraryMembershipAddSchema,libraryMembershipRemoveSchema,libraryMovePreviewSchema,libraryReviewCommitSchema,libraryArchivePreviewSchema,libraryRestorePreviewSchema,libraryRestructurePreviewSchema,libraryTemplatePreviewSchema,libraryImportPreviewSchema} from "@/lib/material-library-review-contract";

export const LIBRARY_API_BASE="/api/training/materials/library";
const readScope="coach:read",writeScope="coach:write";
type Scope=typeof readScope|typeof writeScope;
type Method="GET"|"POST"|"PATCH"|"DELETE";
type Mode="read"|"direct"|"preview"|"commit";
function define<S extends z.ZodType>(suffix:string,method:Method,path:string,mode:Mode,schema:S,description:string,
 operation:string=suffix,destructive=false){
 const readOnly=mode==="read"||mode==="preview";
 return {name:"ccp_material_library_"+suffix,suffix,method,path:LIBRARY_API_BASE+"/"+path,mode,schema,description,operation,
  scope:(readOnly?readScope:writeScope) as Scope,
  annotations:{readOnlyHint:readOnly,destructiveHint:!readOnly&&destructive,openWorldHint:false,idempotentHint:true}};
}
/** Closed task-oriented catalogue for both future transports. Importing this
 * module does not advertise any tool or register a route. */
export const materialLibraryOperations=[
 define("collections_list","GET","collections","read",libraryCollectionListSchema,"Browse owned collections or search by name.","collections_list",false),
 define("collection_get","GET","collection","read",libraryCollectionGetSchema,"Get an owned collection and its exact path.","collection_get",false),
 define("collection_resolve","POST","resolve","read",libraryCollectionResolveSchema,"Resolve a collection ID, exact name or full path without guessing.","collection_resolve",false),
 define("materials_list","GET","materials","read",libraryMaterialsListSchema,"List owned materials, uncategorized materials or a collection branch.","materials_list",false),
 define("memberships_list","GET","memberships","read",libraryMembershipListSchema,"List collection placements of an owned material.","memberships_list",false),
 define("templates_list","GET","templates","read",libraryTemplatesListSchema,"List optional localized editable starter structures; creates nothing.","templates_list",false),
 define("classification_suggest","POST","suggestions","read",libraryClassificationSuggestSchema,"Suggest existing owned collections; never writes or creates categories.","classification_suggest",false),
 define("export_page","GET","export","read",libraryExportPageSchema,"Export a confirmed library-v1 page; excludes material bodies.","export_page",false),
 define("collection_create","POST","collection","direct",libraryCollectionCreateSchema,"Create an explicitly requested collection.","collection_create",false),
 define("collection_rename","PATCH","collection","direct",libraryCollectionRenameSchema,"Update an owned collection name or description.","collection_rename",false),
 define("membership_add","POST","membership","direct",libraryMembershipAddSchema,"Place an existing material into an explicitly selected active collection.","membership_add",false),
 define("membership_remove","DELETE","membership","direct",libraryMembershipRemoveSchema,"Remove an explicitly confirmed placement, preserving the material.","membership_remove",true),
 define("collection_move_preview","POST","move/preview","preview",libraryMovePreviewSchema,"Review exact move or reorder and descendant path effects.","collection_move",false),
 define("collection_move_commit","POST","move/commit","commit",libraryReviewCommitSchema,"Apply an explicitly confirmed signed move preview.","collection_move",true),
 define("collection_archive_preview","POST","archive/preview","preview",libraryArchivePreviewSchema,"Review archive impact without deleting materials.","collection_archive",false),
 define("collection_archive_commit","POST","archive/commit","commit",libraryReviewCommitSchema,"Apply an explicitly confirmed signed subtree archive preview.","collection_archive",true),
 define("collection_restore_preview","POST","restore/preview","preview",libraryRestorePreviewSchema,"Review an archived branch restoration and chosen conflict resolutions.","collection_restore",false),
 define("collection_restore_commit","POST","restore/commit","commit",libraryReviewCommitSchema,"Apply an explicitly confirmed signed restore preview.","collection_restore",false),
 define("restructure_preview","POST","restructure/preview","preview",libraryRestructurePreviewSchema,"Review bounded ordered structural and placement changes.","restructure",false),
 define("restructure_commit","POST","restructure/commit","commit",libraryReviewCommitSchema,"Apply an explicitly confirmed signed bulk restructure preview.","restructure",true),
 define("template_preview","POST","template/preview","preview",libraryTemplatePreviewSchema,"Review the exact editable starter structure; creates nothing.","template_apply",false),
 define("template_apply","POST","template/apply","commit",libraryReviewCommitSchema,"Apply an explicitly confirmed signed starter template preview.","template_apply",false),
 define("import_preview","POST","import/preview","preview",libraryImportPreviewSchema,"Review a bounded library-v1 import with explicit target mappings.","import",false),
 define("import_commit","POST","import/commit","commit",libraryReviewCommitSchema,"Apply an explicitly confirmed signed mapped import chunk.","import",true),
] as const;
export const materialLibraryByName=new Map(materialLibraryOperations.map(o=>[o.name,o]));
export const materialLibraryByRoute=new Map(materialLibraryOperations.map(o=>[o.method+" "+o.path,o]));
