import {z} from "zod";

const invoiceIds=z.array(z.uuid()).min(1).max(50)
 .refine(ids=>new Set(ids).size===ids.length,"Select distinct invoice IDs");
export const bulkInvoicePreviewSchema=z.object({
 ids:invoiceIds,includeRecipients:z.boolean().default(false),confirmed:z.literal(true).optional(),
}).strict().refine(input=>!input.includeRecipients||input.confirmed===true,
 "Viewing invoice recipients requires explicit approval");
export const bulkInvoiceCommitSchema=z.object({
 ids:invoiceIds,action:z.enum(["send","delete","void"]),confirmed:z.literal(true),
 confirmedEmail:z.literal(true).optional(),previewDigest:z.string().regex(/^[0-9a-f]{64}$/).optional(),
}).strict().refine(input=>input.action!=="send"||
 (input.confirmedEmail===true&&Boolean(input.previewDigest)),"Bulk email requires confirmed recipient preview");

// Keep the receipt's failed rows, not an ambiguous numeric failure field.
// The UI derives its count from this exact result and can identify retryable
// documents after a partial delivery.
const bulkResultRow=z.object({id:z.uuid(),ok:z.boolean(),error:z.string().optional()}).strict();
export const bulkInvoiceResultSchema=z.object({
 ok:z.boolean(),succeeded:z.number().int().nonnegative(),
 failed:z.array(bulkResultRow),results:z.array(bulkResultRow).min(1).max(50),
}).strict().superRefine((receipt,ctx)=>{
 const results=receipt.results,failed=results.filter(r=>!r.ok);
 if(new Set(results.map(r=>r.id)).size!==results.length||
  receipt.succeeded!==results.length-failed.length||
  receipt.ok!==(failed.length===0)||
  JSON.stringify(receipt.failed)!==JSON.stringify(failed)){
  ctx.addIssue({code:"custom",message:"Bulk receipt does not match its document results"});
 }
});
