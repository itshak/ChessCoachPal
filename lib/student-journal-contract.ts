import {z} from "zod";
const uuid=z.string().uuid(),instant=z.iso.datetime({offset:true});
export const studentJournalReadSchema=z.object({studentId:uuid,noteId:uuid.optional(),beforeNoteId:uuid.optional(),beforeRevision:z.number().int().positive().max(2147483647).optional(),limit:z.number().int().min(1).max(50).default(30),confirmedPrivate:z.literal(true)}).strict()
 .refine(x=>x.noteId?!x.beforeNoteId:!x.beforeRevision,"Invalid journal cursor");
export const studentJournalWriteSchema=z.object({studentId:uuid,noteId:uuid,expectedRevision:z.number().int().min(0).max(2147483646),privateBody:z.string().trim().min(1).max(5000).nullable(),requestId:uuid,confirmed:z.literal(true)}).strict().refine(x=>x.expectedRevision>0||x.privateBody!==null,"Cannot void an unsaved note");
export const studentJournalRequestSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("read"),input:studentJournalReadSchema}).strict(),
 z.object({action:z.literal("write"),input:studentJournalWriteSchema}).strict()
]);
export const studentJournalEntrySchema=z.object({noteId:uuid,revision:z.number().int().positive(),recordedAt:instant,revisedAt:instant,privateBody:z.string().min(1).max(5000).nullable()}).strict();
export const studentJournalPageSchema=z.object({studentId:uuid,entries:z.array(studentJournalEntrySchema).max(50),nextNoteId:uuid.nullable(),nextRevision:z.number().int().positive().nullable()}).strict();
export const studentJournalReceiptSchema=z.object({studentId:uuid,noteId:uuid,revision:z.number().int().positive(),voided:z.boolean(),replayed:z.boolean()}).strict();
export type StudentJournalEntry=z.infer<typeof studentJournalEntrySchema>;
export type StudentJournalPage=z.infer<typeof studentJournalPageSchema>;
