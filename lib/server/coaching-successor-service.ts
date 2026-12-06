import {instructorObservationSchema} from "@/lib/lesson-completion";
import "server-only";
import {z} from "zod";
import {isSupportedCurrency} from "@/lib/currency-contract";
import type {SupabaseClient} from "@supabase/supabase-js";

// Successor-only contract. Do not register against the protected predecessor
// schema. Both browser and delegated MCP adapters must call this same service
// with their authenticated end-user client, never a service-role client.
const id=z.string().uuid();
const instant=z.iso.datetime({offset:true});
const day=z.iso.date();
const time=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/);
const localInstant=z.string().regex(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/);
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const positive=z.number().int().min(1).max(1_000_000_000);
const nonnegative=z.number().int().min(0).max(1_000_000_000);
const rev=z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const currency=z.string().refine(isSupportedCurrency,"Unsupported currency");
const note=z.string().max(5000);
const reason=z.string().trim().min(8).max(1000);
const nullableId=id.nullable();
const ids=z.array(id).max(500).refine(v=>new Set(v).size===v.length,"Duplicate IDs");
const roster=ids.refine(v=>v.length>=1&&v.length<=50,"Roster size must be 1–50");
const role=z.enum(["coach_earning","participant_charge"]);
const method=z.enum(["cash","bank_transfer","card","wallet","other"]);
const origin=z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]);
const basis=z.enum(["instructor_actual","participant_actual","contracted_duration"]);
export {coachingLocationSchema} from "@/lib/coaching-location";
import {coachingLocationSchema} from "@/lib/coaching-location";
const location=coachingLocationSchema;
const durationResolution=z.enum(["inherit","specified","unspecified"]);
const duration=z.number().int().min(15).max(480).nullable();
const defaults={location:location.nullable(),durationResolution,durationMinutes:duration};
const liabilityPortions=z.array(z.object({billingAccountId:id,amountMinor:positive,reason}).strict()).min(2).max(8)
 .refine(v=>new Set(v.map(x=>x.billingAccountId)).size===v.length,"Duplicate liability payers").nullable();
// A draft recipe remains single-account. Post split assessments explicitly,
// then select each posted liability in the respective payer's invoice.
const occurrence={sessionId:id,studentId:nullableId,role,selectedExtras:ids};
const packagePortions=z.array(z.object({packageId:id,quantity:positive}).strict()).min(2).max(8)
 .refine(v=>new Set(v.map(x=>x.packageId)).size===v.length,"Duplicate package portions").nullable();
const coverage={sessionId:id,studentId:id,packageId:nullableId,periodObligationId:nullableId,selectedExtras:ids,allowResidual:z.boolean(),packagePortions:packagePortions.optional()};
const periodSlice=z.object({versionId:id,serviceFrom:day,serviceTo:day,
 mode:z.enum(["fixed_reviewed","calendar_prorate"]),amountMinor:nonnegative.nullable(),
 reason}).strict();
const periodSlices=z.array(periodSlice).min(1).max(64).nullable();
const period={versionId:id,studentId:nullableId,groupId:nullableId,periodStart:day,periodEnd:day,slices:periodSlices.optional()};
const status=z.enum(["present","late","absent","excused","student_cancelled","teacher_cancelled"]);
const attendance=z.object({
 studentId:id,expectedUpdatedAt:instant.nullable(),status,note:z.string().max(5000),
 noticeAt:instant.nullable().optional(),cancelReason:z.string().max(1000).optional(),
 notifyFamily:z.boolean().optional(),
 actualMode:z.enum(["in_person","video","telephone","other","mixed","unknown"]).nullable().optional(),
 attendedMinutes:z.number().int().min(0).max(480).nullable().optional(),
 provider:z.string().max(120).nullable().optional(),privateLocationNote:z.string().max(1000).nullable().optional(),
 leftEarly:z.boolean().nullable().optional(),deliveryOrigin:origin.optional(),durationOrigin:origin.optional(),
}).strict().refine(v=>!v.notifyFamily||v.status==="teacher_cancelled","Cancellation notice requires teacher cancellation");
const attendanceList=z.array(attendance).max(50).refine(v=>new Set(v.map(x=>x.studentId)).size===v.length,"Duplicate attendance");
const observations=z.object({
 title:z.string().trim().min(1).max(160).optional(),lessonNote:z.string().max(10000).optional(),
 status:z.enum(["completed","cancelled"]).optional(),actualStart:instant.nullable().optional(),actualStartOrigin:origin.optional(),
 actualDuration:z.number().int().min(1).max(480).nullable().optional(),actualDurationOrigin:origin.optional(),
 actualLocation:location.nullable().optional(),actualLocationOrigin:origin.optional(),
 instructorOutcome:z.enum(["unknown","worked","available","not_performed"]).optional(),
 instructorOutcomeNote:z.string().max(1000).optional(),
 financialServiceDateBasis:z.enum(["planned","actual"]).nullable().optional(),
}).strict().refine(v=>["Start","Duration","Location"].every(k=>Object.hasOwn(v,"actual"+k)===Object.hasOwn(v,"actual"+k+"Origin")),"Observed value requires provenance");
const component=z.object({
 kind:z.enum(["hourly","per_session","per_student","fixed_period","fixed_course","revenue_share","travel_fee"]),
 role:z.enum(["standalone","base","extra"]),
 eligibility:z.enum(["all_qualifying","teacher_selected","after_period_minutes","after_period_sessions"]),
 thresholdQuantity:positive.nullable().optional(),previousComponentId:nullableId.optional(),extraAllQualifyingConfirmed:z.boolean(),
 amountMinor:nonnegative.nullable().optional(),rateBasisPoints:z.number().int().min(1).max(10000).nullable().optional(),
 revenueBasis:z.enum(["allocated_native_receipts","verified_external_total"]).nullable().optional(),
 periodCadence:z.enum(["calendar_month","contract_period"]).nullable().optional(),hourlyBasis:basis.nullable().optional(),
}).strict();
const recipe=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("occurrence"),...occurrence}).strict(),
 z.object({kind:z.literal("coverage"),...coverage}).strict(),
 z.object({kind:z.literal("period"),...period}).strict(),
]);
const proposedSource=z.object({recipe,previewHash:hash}).strict();
const paymentFields={amountMinor:positive,receivedAt:instant,method,methodLabel:z.string().max(120).nullable(),
 reference:z.string().max(240).nullable(),note:z.string().max(1000)};
const lineAllocations=z.array(z.object({lineId:id,amountMinor:positive}).strict()).min(1).max(500)
 .refine(v=>new Set(v.map(x=>x.lineId)).size===v.length,"Duplicate invoice lines");
const cancellations={noShow:z.boolean(),timelyCancel:z.boolean(),lateCancel:z.boolean(),teacherCancel:z.boolean(),makeup:z.boolean()};

type Field<S extends z.ZodType=z.ZodType> = readonly [string,S];
const field=<S extends z.ZodType>(sql:string,schema:S):Field<S>=>[sql,schema];
type Fields=Record<string,Field>;
type Shape<F extends Fields>={[K in keyof F]:F[K][1]};
function command<F extends Fields>(rpc:string,readOnly:boolean,fields:F){
 const shape=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v[1]])) as Shape<F>;
 const schema=z.object(shape).strict();
 return {
  rpc,readOnly,schema,argumentNames:Object.values(fields).map(([arg])=>arg),
  encode(input:unknown){
   const parsed=schema.parse(input) as unknown as Record<string,unknown>;
   return Object.fromEntries(Object.entries(fields).map(([key,[arg]])=>[arg,parsed[key]]));
  },
 };
}
const f=field;
const req={idempotencyKey:f("p_request",id),confirmed:f("p_confirmed",z.literal(true))};
const expected={expectedHash:f("p_expected_hash",hash),...req};
const loc={location:f("p_location",defaults.location),durationResolution:f("p_duration_resolution",durationResolution)};
const dur={...loc,durationMinutes:f("p_duration",duration)};
const durDefault={...loc,durationMinutes:f("p_duration_minutes",duration)};
const who={workplaceId:f("p_workplace",id),studentId:f("p_student",nullableId),groupId:f("p_group",nullableId)};
const sess={sessionId:f("p_session",id)};
const oneStudent={studentId:f("p_student",id)};
const updated={expectedUpdatedAt:f("p_expected_revision",instant)};
const occurred={...sess,studentId:f("p_student",nullableId),role:f("p_role",role),selectedExtras:f("p_selected_extras",ids),liabilityPortions:f("p_liability_portions",liabilityPortions.default(null))};
const cover={...sess,...oneStudent,packageId:f("p_package",nullableId),periodObligationId:f("p_period_obligation",nullableId),selectedExtras:f("p_selected_extras",ids),allowResidual:f("p_allow_residual",z.boolean()),packagePortions:f("p_package_portions",packagePortions.default(null)),liabilityPortions:f("p_liability_portions",liabilityPortions.default(null))};
const range={periodStart:f("p_start",day),periodEnd:f("p_end",day)};
const termPeriod={versionId:f("p_version",id),studentId:f("p_student",nullableId),groupId:f("p_group",nullableId),...range,slices:f("p_slices",periodSlices.default(null)),liabilityPortions:f("p_liability_portions",liabilityPortions.default(null))};
const pay={amountMinor:f("p_amount_minor",positive),receivedAt:f("p_received_at",instant),method:f("p_method",method),methodLabel:f("p_method_label",paymentFields.methodLabel),reference:f("p_reference",paymentFields.reference),note:f("p_note",paymentFields.note)};
const account={billingAccountId:f("p_account",id),currency:f("p_currency",currency)};
const invoice={invoiceId:f("p_invoice",id)};
const packageRef={packageId:f("p_package",id)};
const moveFields={slotId:f("p_slot_id",id),originalOccurrenceOn:f("p_original_occurrence_on",day),
 revisedDate:f("p_revised_date",day),revisedTime:f("p_revised_time",time),
 expectedUpdatedAt:f("p_expected_updated_at",instant),reason:f("p_reason",z.string().trim().min(4).max(500))};
const scopedFields={slotId:f("p_slot_id",id),scope:f("p_scope",z.enum(["this_and_future","entire_series"])),
 originalCutoff:f("p_cutoff",day.nullable()),reviewThrough:f("p_to",day),successorId:f("p_tail_id",nullableId),
 expectedUpdatedAt:f("p_expected_updated_at",instant),changes:f("p_changes",z.object({
  startTime:time.optional(),durationMinutes:z.number().int().min(15).max(480).optional(),dayOfWeek:z.number().int().min(0).max(6).optional(),
 }).strict().refine(v=>Object.keys(v).length>0,"Provide a changed start time, duration or weekday"))};
function scopedInput<T extends {slotId:string;successorId:string|null;scope:string;originalCutoff:string|null;reviewThrough:string}>(v:T){
 return v.slotId!==v.successorId&&((v.scope==="this_and_future"&&v.originalCutoff!==null&&v.originalCutoff<=v.reviewThrough)||
  (v.scope==="entire_series"&&v.originalCutoff===null));
}
const scopedPreviewCommand=command("ccp_coaching_preview_scoped_series",true,scopedFields);
const scopedCommitCommand=command("ccp_coaching_commit_scoped_series",false,{...scopedFields,reviewDigest:f("p_review_digest",hash),...req});
const cancel={noShow:f("p_no_show",cancellations.noShow),timelyCancel:f("p_timely_cancel",cancellations.timelyCancel),lateCancel:f("p_late_cancel",cancellations.lateCancel),teacherCancel:f("p_teacher_cancel",cancellations.teacherCancel),makeup:f("p_makeup",cancellations.makeup)};

export const successorCommands={
 "context.preview":command("ccp_coaching_preview_context",true,{...who,slotId:f("p_slot",nullableId),on:f("p_on",day),...durDefault}),
 "defaults.list":command("ccp_coaching_list_defaults",true,{scope:f("p_scope",z.enum(["workplace","group","student","student_workplace"])),studentId:f("p_student",nullableId),workplaceId:f("p_workplace",nullableId),offset:f("p_offset",nonnegative),limit:f("p_limit",z.number().int().min(1).max(100))}),
 "defaults.save":command("ccp_coaching_save_defaults",false,{scope:f("p_scope",z.enum(["workplace","group","student","student_workplace"])),scopeId:f("p_scope_id",id),expectedRevision:f("p_expected_revision",rev),...durDefault,...req}),
 "session.create":command("ccp_coaching_create_session",false,{...who,workplaceId:f("p_workplace",nullableId),adHocStudents:f("p_ad_hoc",roster.nullable()),startsAt:f("p_start",instant),title:f("p_title",z.string().trim().min(1).max(160)),lessonNote:f("p_lesson_note",z.string().max(10000).default("")),...dur,...req}),
 "session.captureCompletedGroup":command("ccp_coaching_capture_completed_group",false,{
  workplaceId:who.workplaceId,studentIds:f("p_student_ids",roster.refine(v=>v.length>=2,"At least two learners")),
  startsAt:f("p_start",instant),title:f("p_title",z.string().trim().min(1).max(160)),
  location:f("p_location",location.nullable()),durationMinutes:f("p_duration",z.number().int().min(15).max(480)),
  lessonNote:f("p_lesson_note",z.string().max(10000)),attendance:f("p_attendance",attendanceList),
  observations:f("p_observation_changes",observations),...req}),
 "lesson.observe":command("ccp_coaching_commit_lesson_observations",false,{...sess,...updated,changes:f("p_changes",observations),attendance:f("p_attendance",attendanceList),...req}),
 "roster.correct":command("ccp_coaching_correct_roster",false,{...sess,studentIds:f("p_student_ids",ids.refine(v=>v.length>=1&&v.length<=100,"Roster size must be 1–100")),...updated,idempotencyKey:req.idempotencyKey,reason:f("p_reason",reason),confirmed:f("p_approved",z.literal(true))}),
 "attendance.clear":command("ccp_coaching_clear_attendance",false,{...sess,...oneStudent,expectedSessionUpdatedAt:f("p_expected_session_revision",instant),expectedAttendanceUpdatedAt:f("p_expected_attendance_revision",instant),...req}),
 "session.reschedule":command("ccp_coaching_reschedule_scheduled_session",false,{...sess,...updated,newStart:f("p_new_start",instant),reviewedLocalStart:f("p_reviewed_local_start",localInstant),reviewedOffsetMinutes:f("p_reviewed_offset_minutes",z.number().int().min(-840).max(840)),...dur,reason:f("p_reason",reason),...req}),
 "group.memberships":command("ccp_coaching_list_group_memberships",true,{groupId:f("p_group",id),on:f("p_on",day.nullable()),includeHistory:f("p_include_history",z.boolean())}),
 "calendar.preview":command("ccp_coaching_preview_calendar",true,{workplaceId:f("p_workplace",nullableId),studentId:f("p_student",nullableId),from:f("p_from",day),to:f("p_to",day)}),
 "series.create":command("ccp_coaching_create_series",false,{...who,weekday:f("p_weekday",z.number().int().min(0).max(6)),localTime:f("p_time",time),from:f("p_from",day),to:f("p_to",day.nullable()),...dur,...req}),
 "series.materialize":command("ccp_coaching_materialize_occurrence",false,{seriesId:f("p_series",id),on:f("p_on",day),expectedSlotRevision:f("p_expected_slot_revision",instant),idempotencyKey:req.idempotencyKey}),
 "series.changeOccurrence":command("ccp_coaching_change_occurrence",false,{seriesId:f("p_series",id),on:f("p_on",day),...updated,action:f("p_action",z.enum(["cancel","reschedule","override"])),newStart:f("p_new_start",instant.nullable()),...dur,reason:f("p_reason",z.string().trim().min(4).max(500)),...req}),
 "series.previewMove":command("ccp_coaching_preview_occurrence_move",true,moveFields),
 "series.commitMove":command("ccp_coaching_commit_occurrence_move",false,{...moveFields,reviewDigest:f("p_review_digest",hash),...req}),
 "series.revokeCancellation":command("ccp_coaching_revoke_cancelled_occurrence",false,{exceptionId:f("p_exception",id),expectedRevision:f("p_expected_revision",rev),...req}),
 "series.previewScopedEdit":{...scopedPreviewCommand,schema:scopedPreviewCommand.schema.refine(scopedInput,"Use an original date only with this-and-future scope")},
 "series.commitScopedEdit":{...scopedCommitCommand,schema:scopedCommitCommand.schema.refine(scopedInput,"Use an original date only with this-and-future scope")},
 "series.split":command("ccp_coaching_split_series",false,{slotId:f("p_slot",id),cutoff:f("p_cutoff",day),...updated,localTime:f("p_time",time.nullable()),...dur,retire:f("p_retire",z.boolean()),...req}),
 "makeup.create":command("ccp_coaching_create_makeup",false,{sourceSessionId:f("p_source_session",id),...oneStudent,expectedSourceRevision:f("p_expected_source_revision",instant),expectedAttendanceRevision:f("p_expected_attendance_revision",instant),startsAt:f("p_start",instant),...dur,...req}),
 "agreement.list":command("ccp_coaching_list_agreements",true,{workplaceId:f("p_workplace",nullableId),agreementId:f("p_agreement",nullableId),offset:f("p_offset",nonnegative),limit:f("p_limit",z.number().int().min(1).max(100))}),
 "package.list":command("ccp_coaching_list_packages",true,{studentId:f("p_student",nullableId),workplaceId:f("p_workplace",nullableId),offset:f("p_offset",nonnegative),limit:f("p_limit",z.number().int().min(1).max(100))}),
 "finance.options":command("ccp_coaching_finance_options",true,{workplaceId:f("p_workplace",nullableId),studentId:f("p_student",nullableId)}),
 "agreement.closeVersion":command("ccp_coaching_close_agreement_version",false,{agreementId:f("p_agreement",id),versionId:f("p_version",id),expectedRevision:f("p_expected_revision",rev),endsOn:f("p_ends_on",day),reason:f("p_reason",reason),...req}),
 "agreement.saveVersion":command("ccp_coaching_save_agreement_version",false,{
 agreementId:f("p_agreement",nullableId),expectedRevision:f("p_expected_revision",nonnegative),...who,seriesId:f("p_series",nullableId),sessionId:f("p_session",nullableId),
 role:f("p_role",role),payerMode:f("p_payer_mode",z.enum(["assignment","coach_counterparty","exact","collective","none"])),billingAccountId:f("p_account",nullableId),currency:account.currency,
 model:f("p_model",z.enum(["coach_compensation","per_lesson","prepaid","monthly","term","waived","custom_fixed","unpaid"])),
 from:f("p_from",day),to:f("p_to",day.nullable()),periodStart:f("p_period_start",day.nullable()),periodEnd:f("p_period_end",day.nullable()),
 note:f("p_note",note),creditPolicy:f("p_credit_policy",z.string().max(80).nullable()),attended:f("p_attended",z.boolean()),...cancel,
 instructorPolicy:f("p_instructor_policy",z.object({worked:z.boolean(),availability:z.boolean()}).strict().default({worked:true,availability:false})),
 components:f("p_components",z.array(component).max(12)),closePrevious:f("p_close_previous",nullableId),...req}),
 "terms.preview":command("ccp_coaching_preview_terms_review",true,{...sess,studentId:f("p_student",nullableId),role:f("p_role",role)}),
 "terms.commit":command("ccp_coaching_commit_terms_review",false,{...sess,studentId:f("p_student",nullableId),role:f("p_role",role),reason:f("p_reason",reason),...expected}),
 "occurrence.preview":command("ccp_coaching_preview_occurrence",true,occurred),
 "occurrence.post":command("ccp_coaching_post_occurrence",false,{...occurred,...expected}),
 "coverage.preview":command("ccp_coaching_preview_coverage",true,cover),
 "coverage.commit":command("ccp_coaching_commit_coverage",false,{...cover,...expected}),
 "period.review":command("ccp_coaching_review_periods",true,{workplaceId:who.workplaceId,...range,currency:account.currency,billingAccountId:f("p_account",nullableId),offset:f("p_offset",nonnegative),limit:f("p_limit",z.number().int().min(1).max(100))}),
 "period.preview":command("ccp_coaching_preview_period",true,termPeriod),
 "period.post":command("ccp_coaching_post_period",false,{...termPeriod,...expected}),
 "period.reverseSplit":command("ccp_coaching_reverse_period_liabilities",false,{assessmentId:f("p_assessment",id),reason:f("p_reason",reason),...req}),
 "revenue.record":command("ccp_coaching_record_revenue_evidence",false,{componentId:f("p_component",id),...range,allocationId:f("p_allocation",nullableId),externalReference:f("p_external_reference",z.string().max(240).nullable()),amountMinor:f("p_amount_minor",nonnegative.nullable()),note:f("p_note",note),...req}),
 "receipt.record":command("ccp_coaching_record_receipt",false,{...account,...pay,...req}),
 "receipt.allocate":command("ccp_coaching_allocate_receipt",false,{paymentId:f("p_payment",id),obligationId:f("p_obligation",id),amountMinor:pay.amountMinor,...req}),
 "finance.reverse":command("ccp_coaching_reverse_finance",false,{kind:f("p_kind",z.enum(["allocation_reversal","payment_refund","obligation_correction"])),targetId:f("p_target",id),amountMinor:pay.amountMinor,reason:f("p_reason",reason),effectiveAt:f("p_effective_at",instant.nullable().default(null)),...req}),
 "finance.read":command("ccp_coaching_obligation_read",true,{workplaceId:who.workplaceId,from:f("p_from",day),to:f("p_to",day),currency:account.currency,billingAccountId:f("p_account",nullableId),recordedAsOf:f("p_recorded_as_of",instant.nullable().default(null))}),
 "package.preview":command("ccp_coaching_credit_preview",true,packageRef),
 "package.create":command("ccp_coaching_create_credit_package",false,{...who,...oneStudent,...account,scope:f("p_scope",z.enum(["any","private","group"])),unit:f("p_unit",z.enum(["lesson_count","group_seat","duration_block","monetary_minor_unit"])),quantity:f("p_quantity",positive),
 deduction:f("p_deduction",positive.nullable()),blockMinutes:f("p_block_minutes",z.number().int().min(1).max(480).nullable()),requiredDuration:f("p_required_duration",duration),durationBasis:f("p_duration_basis",basis.nullable()),rounding:f("p_rounding",z.enum(["exact","round_up"]).nullable()),
 priceMinor:f("p_price_minor",nonnegative),purchaseOn:f("p_purchase_on",day.nullable()),startsOn:f("p_starts_on",day),expiresOn:f("p_expires_on",day.nullable()),cancellationDeduction:f("p_cancellation_deduction",positive.nullable()),...cancel,...req}),
 "package.adjust":command("ccp_coaching_adjust_package",false,{...packageRef,kind:f("p_kind",z.enum(["manual_grant","forfeiture","expiry_extension"])),quantity:f("p_quantity",nonnegative),newExpiry:f("p_new_expiry",day.nullable()),expectedBalance:f("p_expected_balance",nonnegative),reason:f("p_reason",reason),...req}),
 "package.transfer":command("ccp_coaching_transfer_package_units",false,{sourceId:f("p_source",id),destinationId:f("p_destination",id),quantity:f("p_quantity",positive),expectedSource:f("p_expected_source",nonnegative),expectedDestination:f("p_expected_destination",nonnegative),reason:f("p_reason",reason),...req}),
 "package.refund":command("ccp_coaching_record_package_refund",false,{...packageRef,fundingAllocationId:f("p_funding_allocation",id),quantity:f("p_quantity",positive),amountMinor:pay.amountMinor,expectedBalance:f("p_expected_balance",nonnegative),reason:f("p_reason",reason),effectiveAt:f("p_effective_at",instant),...req}),
 "settlement.reverse":command("ccp_coaching_reverse_participant_settlement",false,{...sess,...oneStudent,expectedDecision:f("p_expected_decision",id),reason:f("p_reason",reason),...req}),
 "student.archivedRecovery":command("ccp_coaching_archived_student_recovery",false,{
 workplaceId:who.workplaceId,studentIds:f("p_student_ids",roster),reactivations:f("p_reactivations",z.array(z.object({studentId:id,expectedUpdatedAt:instant}).strict()).min(1).max(50)),
 mode:f("p_mode",z.enum(["schedule","complete"])),title:f("p_title",z.string().trim().min(1).max(160)),startsAt:f("p_starts_at",instant),...dur,
 attendance:f("p_attendance",attendanceList),observationChanges:f("p_observation_changes",observations),
 calendarReview:f("p_calendar_review",z.object({teacherDay:day,teacherTimezone:z.string().min(1).max(80),
  venueDay:day,venueTimezone:z.string().min(1).max(80),localStart:localInstant,
  offsetMinutes:z.number().int().min(-840).max(840)}).strict().optional()),
 reason:f("p_reason",reason),...req}),
 "daily.completeWithMaterial":command("ccp_coaching_daily_complete_with_material",false,{
 ...sess,workplaceId:who.workplaceId,contextWorkplaceId:f("p_context_workplace",nullableId),...updated,lessonNote:f("p_lesson_note",z.string().max(10000).nullable()),
 attendance:f("p_attendance",attendanceList),materialId:f("p_material",id),materialRevision:f("p_material_revision",rev),contentRevision:f("p_content_revision",rev),instructorObservation:f("p_instructor_observation",instructorObservationSchema.default({})),taughtStudents:f("p_taught_students",roster),occurredOn:f("p_occurred_on",day),...req}),
 "invoice.deliveryPreview":command("ccp_coaching_review_invoice_delivery",true,{invoiceId:invoice.invoiceId,includeRecipient:f("p_include_recipient",z.boolean())}),
 "invoice.choices":command("ccp_coaching_invoice_choices",true,{invoiceId:f("p_invoice",nullableId),...account,...range,offset:f("p_offset",nonnegative),limit:f("p_limit",z.number().int().min(1).max(100))}),
 "invoice.createFromObligations":command("ccp_coaching_create_invoice_document",false,{...account,...range,obligationIds:f("p_obligations",ids.refine(v=>v.length>0,"Select obligations")),notes:f("p_notes",note),...req}),
 "invoice.reviseObligations":command("ccp_coaching_revise_invoice",false,{...invoice,obligationIds:f("p_obligations",ids.refine(v=>v.length>0,"Select obligations")),notes:f("p_notes",note),...expected}),
 "invoice.preview":command("ccp_coaching_preview_invoice",true,invoice),
 "invoice.sourcePreview":command("ccp_coaching_preview_invoice_source",true,{recipe:f("p_recipe",recipe)}),
 "invoice.saveDraft":command("ccp_coaching_save_invoice_draft",false,{invoiceId:f("p_invoice",nullableId),expectedHash:f("p_expected_hash",hash.nullable()),...account,...range,obligationIds:f("p_obligations",ids),sources:f("p_sources",z.array(proposedSource).max(500)),notes:f("p_notes",note),...req}),
 "invoice.recordPayment":command("ccp_coaching_record_invoice_payment",false,{...invoice,...pay,amountMinor:f("p_amount",positive),allocations:f("p_allocations",lineAllocations),...expected}),
 "invoice.approveDelivery":command("ccp_coaching_issue_invoice",false,{...invoice,...expected}),
 "invoice.void":command("ccp_coaching_void_invoice_document",false,{...invoice,expectedRevision:f("p_expected_revision",rev),...req}),
} as const;

// The generation surface is intentionally new-draft-only. Revisions use
// the generic save command or the explicit regenerate route.
export const invoiceGenerationChoicesSchema=successorCommands["invoice.choices"].schema.extend({invoiceId:z.null()});
export const invoiceGenerationCommitSchema=successorCommands["invoice.saveDraft"].schema.extend({invoiceId:z.null(),expectedHash:z.null()});
export const invoiceRegenerateSchema=successorCommands["invoice.saveDraft"].schema.extend({invoiceId:id,expectedHash:hash});
export type SuccessorOperation=keyof typeof successorCommands;
export type SuccessorInput<K extends SuccessorOperation>=z.input<(typeof successorCommands)[K]["schema"]>;
export class SuccessorCommandError extends Error{
 constructor(public readonly code:string,public readonly status:number,message:string){super(message);}
}
export function isSuccessorOperation(value:unknown):value is SuccessorOperation{
 return typeof value==="string"&&Object.prototype.hasOwnProperty.call(successorCommands,value);
}
const safeMessages:Record<string,string>={
 "42501":"The record is not available to this teacher.",
 "22023":"Invalid command parameters.",
 "22P02":"Invalid command parameters.",
 "23505":"The request or record conflicts with an existing one. Refresh and review.",
 "23514":"The reviewed record or business constraints have changed. Refresh before confirming.",
 "23P01":"The requested schedule overlaps another lesson.",
};
/** One typed owner-JWT RPC call. No fallback to predecessor writes, no service
 * role, no dynamic RPC from model input, no client-supplied owner identity. */
export async function coachingSuccessorCall(db:SupabaseClient,operation:unknown,input:unknown):Promise<unknown>{
 if(!isSuccessorOperation(operation))throw new SuccessorCommandError("UNKNOWN_OPERATION",404,"Unknown coaching operation.");
 const spec=successorCommands[operation];
 const parsed=spec.schema.safeParse(input);
 if(!parsed.success)throw new SuccessorCommandError("INVALID_INPUT",400,"Invalid coaching command.");
 const {data,error}=await db.rpc(spec.rpc,spec.encode(parsed.data));
 if(error){
  const sqlState=error.code??"";
  if(sqlState==="23514"&&error.message==="STUDENT_REACTIVATION_OR_SELECTION_REQUIRED")
   throw new SuccessorCommandError("ARCHIVED_STUDENT_CONFIRMATION_REQUIRED",409,"Review the exact archived learner or choose another active student.");
  if(operation==="daily.completeWithMaterial"){
   const reviewedConflicts=["STALE_DAILY_MATERIAL_REVISION","STALE_WORKPLACE_CONTEXT","DAILY_LESSON_NOT_ACTIONABLE","LESSON_CANCELLATION_REVIEW_REQUIRED","STALE_ATTENDANCE_REVISION","MATERIAL_ALREADY_LINKED","REQUEST_CONFLICT"];
   if((sqlState==="23505"||sqlState==="23514")&&reviewedConflicts.includes(error.message))
    throw new SuccessorCommandError(error.message,409,"The exact combined review changed. Review again before confirming.");
   if(sqlState==="55P03"&&error.message==="DAILY_MATERIAL_REVIEW_BUSY")
    throw new SuccessorCommandError("DAILY_MATERIAL_REVIEW_BUSY",409,"The material is being edited. Review again.");
  }
  const status=sqlState==="42501"?403:sqlState.startsWith("22")?400:sqlState.startsWith("23")?409:503;
  throw new SuccessorCommandError(status===503?"SUCCESSOR_UNAVAILABLE":sqlState,status,safeMessages[sqlState]??"Coaching operation unavailable.");
 }
 if(data===null||typeof data!=="object")throw new SuccessorCommandError("INVALID_RESULT",503,"Coaching operation returned no record.");
 return data;
}
