import {describe,it,expect} from "vitest";
import {bulkInvoicePreviewSchema,bulkInvoiceCommitSchema} from "./billing-bulk-contract";

const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
describe("shared reviewed bulk invoice contract",()=>{
 it("defaults to a redacted preview and requires consent for recipients",()=>{
  expect(bulkInvoicePreviewSchema.parse({ids:[a]})).toEqual({ids:[a],includeRecipients:false});
  expect(bulkInvoicePreviewSchema.safeParse({ids:[a],includeRecipients:true}).success).toBe(false);
  expect(bulkInvoicePreviewSchema.parse({ids:[a,b],includeRecipients:true,confirmed:true})).toEqual({ids:[a,b],includeRecipients:true,confirmed:true});
 });
 it("rejects duplicate IDs, unreviewed delivery, extra fields and false consent",()=>{
  const approved={ids:[a,b],action:"send",confirmed:true,confirmedEmail:true,previewDigest:"a".repeat(64)};
  expect(bulkInvoiceCommitSchema.parse(approved)).toEqual(approved);
  for(const invalid of [{...approved,ids:[a,a]},{...approved,confirmed:false},{...approved,confirmedEmail:false},{...approved,previewDigest:undefined},{...approved,ownerId:a}]){
   expect(bulkInvoiceCommitSchema.safeParse(invalid).success).toBe(false);
  }
  expect(bulkInvoicePreviewSchema.safeParse({ids:[a,a]}).success).toBe(false);
  expect(bulkInvoicePreviewSchema.safeParse({ids:[a],ownerId:b}).success).toBe(false);
 });
});
