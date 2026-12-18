import {z} from "zod";
import {dailyCombinedPreviewInput,dailyCombinedCommitInput} from "@/lib/server/daily-lesson-combined";
const uuid=z.string().uuid();
export const materialLearnerSchema=z.object({studentId:uuid,note:z.string().max(2000)}).strict();
const selection=z.object({materialId:uuid,learners:z.array(materialLearnerSchema).min(1).max(50)}).strict();
const reviewedSelection=selection.extend({materialRevision:dailyCombinedCommitInput.shape.materialRevision,contentRevision:dailyCombinedCommitInput.shape.contentRevision});
const common={sessionId:uuid,expectedUpdatedAt:dailyCombinedPreviewInput.shape.expectedUpdatedAt,dailyWorkplaceId:dailyCombinedPreviewInput.shape.dailyWorkplaceId,
 attendance:dailyCombinedPreviewInput.shape.attendance,lessonNote:dailyCombinedPreviewInput.shape.lessonNote,instructorObservation:dailyCombinedPreviewInput.shape.instructorObservation};
function exactSelections(x:{attendance:{studentId:string;status:string}[];materials:{materialId:string;learners:{studentId:string}[]}[]}){
 const ids=new Map(x.attendance.map(a=>[a.studentId,a.status]));
 return ids.size===x.attendance.length&&new Set(x.materials.map(m=>m.materialId)).size===x.materials.length&&x.materials.every(m=>
  new Set(m.learners.map(l=>l.studentId)).size===m.learners.length&&m.learners.every(l=>["present","late"].includes(ids.get(l.studentId)??"")));
}
export const multiMaterialPreviewInput=z.object({...common,materials:z.array(selection).min(1).max(10)}).strict().refine(exactSelections,"Review each unique material and taught learner");
export const multiMaterialCommitInput=z.object({...common,materials:z.array(reviewedSelection).min(1).max(10),
 workplaceId:uuid,occurredOn:z.iso.date(),requestId:uuid,confirmed:z.literal(true)}).strict().refine(exactSelections,"Review each unique material and taught learner");
export type MultiMaterialCommitInput=z.input<typeof multiMaterialCommitInput>;
