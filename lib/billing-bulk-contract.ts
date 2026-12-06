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
