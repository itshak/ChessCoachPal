import {teacherOccurrenceRoster,OccurrenceRosterError} from "@/lib/server/occurrence-rosters";
import {groupRosterPreviewSchema,occurrenceCreateSchema,occurrenceMaterializeSchema,occurrenceCorrectSchema,occurrenceInspectSchema,guestCompensationReviewSchema,combinationPreviewSchema,combinationCommitSchema} from "@/lib/occurrence-roster-contract";
import {customRatingReadSchema,customRatingSourceSchema,customRatingRecordSchema} from "@/lib/custom-rating-contract";
import {teacherCustomRatingRead,teacherCustomRatingCreate,teacherCustomRatingRecord,CustomRatingError} from "@/lib/server/student-custom-ratings";
import {studentJournalReadSchema,studentJournalWriteSchema} from "@/lib/student-journal-contract";
import {teacherStudentJournalRead,teacherStudentJournalWrite,StudentJournalError} from "@/lib/server/student-journal";
import {multiMaterialPreviewInput,multiMaterialCommitInput} from "@/lib/server/lesson-multiple-materials-contract";
import {teacherMultiMaterialPreview,teacherMultiMaterialCommit} from "@/lib/server/lesson-multiple-materials";
import {recordingDraftReadSchema,recordingDraftSaveSchema,recordingDraftDiscardSchema} from "@/lib/lesson-recording-draft-contract";
import {teacherRecordingDraftRead,teacherRecordingDraftSave,teacherRecordingDraftDiscard,RecordingDraftError} from "@/lib/server/lesson-recording-draft";
import {lessonHandoverReadSchema,lessonHandoverSaveSchema,lessonHandoverAckSchema} from "@/lib/lesson-handover-contract";
import {teacherLessonHandoverRead,teacherLessonHandoverSave,teacherLessonHandoverAcknowledge,LessonHandoverError} from "@/lib/server/lesson-handover";
import {lichessImportPreviewSchema,lichessImportCommitSchema,lichessSnapshotInputSchema} from "@/lib/lichess-import-contract";
import {lichessImportAvailable,teacherLichessImportPreview,teacherLichessImportCommit,teacherLichessSnapshotReplay} from "@/lib/server/lichess-study-import";
import {bulkInvoicePreviewSchema,bulkInvoiceCommitSchema} from "@/lib/billing-bulk-contract";
import {backupImportPreviewSchema,backupImportApplySchema} from "@/lib/data-transfer";
import {groupMembershipJoinSchema,groupMembershipCloseSchema,groupMembershipReadSchema,workplaceMembershipJoinSchema,workplaceMembershipEndSchema} from "@/lib/group-membership";
import {successorCheckoutInput,checkoutExpiryInput,successorCheckoutReview,successorCheckoutExpire} from "@/lib/server/successor-stripe";
import {coachingSuccessorCall,successorCommands,SuccessorCommandError,invoiceGenerationChoicesSchema,invoiceGenerationCommitSchema,invoiceRegenerateSchema} from "@/lib/server/coaching-successor-service";
import {libraryCollectionListSchema,libraryCollectionGetSchema,libraryCollectionResolveSchema,libraryMaterialsListSchema,libraryMembershipListSchema,libraryTemplatesListSchema,libraryClassificationSuggestSchema,libraryExportPageSchema} from "@/lib/material-library-read-contract";
import {libraryCollectionCreateSchema,libraryCollectionRenameSchema,libraryMembershipAddSchema,libraryMembershipRemoveSchema,libraryMovePreviewSchema,libraryReviewCommitSchema,libraryArchivePreviewSchema,libraryRestorePreviewSchema,libraryRestructurePreviewSchema,libraryTemplatePreviewSchema,libraryImportPreviewSchema} from "@/lib/material-library-review-contract";
import {materialLibraryByName} from "@/lib/material-library-operations";
import {dispatchMaterialLibrary} from "@/lib/server/material-library-dispatch";
import {professionalCreditExpiryInput,teacherProfessionalCreditExpiry} from "@/lib/server/professional-credit-expiry";
import {workplaceCancellationWindowInput,workplaceOperationalFields} from "@/lib/server/workplace-cancellation-policy";
import "server-only";
import { z } from "zod";
import {onlineRatingConsentReadSchema,teacherOnlineRatingConsentRead,
 onlineRatingConsentApplySchema,teacherOnlineRatingConsentApply} from "@/lib/server/online-rating-consent";
import {ratingRecordSchema,ratingFetchSchema,ratingListSchema} from "@/lib/chess-public-ratings";
import {ratingRefreshCommitSchema,teacherStudentRatingHistory,
 teacherStudentRatingRecord,teacherStudentRatingRefreshPreview,
 teacherStudentRatingRefreshCommit,StudentRatingError} from "@/lib/server/student-rating-snapshots";
import {studyPreferenceListSchema,studyPreferenceResolveSchema,studyPreferenceSetSchema,
 teacherStudyPreferencesList,teacherStudyPreferenceResolve,teacherStudyPreferenceSet,
 StudyPreferenceError} from "@/lib/server/teacher-study-preferences";
import {studyIndexSearchSchema,studyIndexGetSchema,studyIndexSyncSchema,
 teacherStudyIndexSearch,teacherStudyIndexGet,teacherStudyIndexSync,
 StudyIndexError} from "@/lib/server/teacher-study-index";
import {atomicLessonChapterCommitSchema,teacherAtomicLessonChapterCommit,
 AtomicLessonChapterError} from "@/lib/server/atomic-lesson-chapter";
import {lessonChapterPreviewSchema,lessonChapterCommitSchema,
 teacherLessonChapterPreview,teacherLessonChapterCommit,
 ChapterEvidenceError} from "@/lib/server/lesson-chapter-evidence";
import {puzzleSeriesCreateSchema,puzzleSeriesReconcileSchema,puzzleCapacitySchema,
 teacherPuzzleSeriesList,teacherPuzzleStudyCapacity,teacherPuzzleSeriesCreate,
 teacherPuzzleSeriesReconcile,PuzzleSeriesError} from "@/lib/server/puzzle-study-series";
import {PuzzleReviewError} from "@/lib/lichess-puzzles";
import {teacherFenValidate} from "@/lib/server/fen-validation";
import {teacherContextGet} from "@/lib/server/teacher-context";
import {completedGroupCaptureSchema,teacherCompletedGroupCapture,CompletedGroupCaptureError}
 from "@/lib/server/teacher-completed-group-capture";
import {materialInLessonPreviewSchema,materialInLessonCommitSchema,
 teacherMaterialInLessonPreview,teacherMaterialInLessonCommit,MaterialInLessonError}
 from "@/lib/server/teacher-material-in-lesson";

import {spreadsheetSuggestMcpSchema} from "@/lib/spreadsheet-suggest";
import {lifecyclePreviewSchema,lifecycleCommitSchema,
 studentLifecyclePreview,studentLifecycleCommit}
 from "@/lib/server/student-lifecycle-service";
import {studentWorkplacesList,studentWorkplacesSchema} from "@/lib/server/student-workplaces-service";
import {bulkLifecyclePreviewSchema,bulkLifecycleCommitSchema,
 teacherBulkLifecyclePreview,teacherBulkLifecycleCommit,BulkLifecycleError}
 from "@/lib/server/teacher-bulk-lifecycle";
import {historicalInputSchema,historicalCommitSchema,historicalReportSchema,
 teacherHistoricalAttendancePreview,teacherHistoricalAttendanceCommit,
 teacherHistoricalAttendanceReport,teacherHistoricalAttendanceSummary} from "@/lib/server/teacher-historical-attendance";
import {teacherHistoricalStageInfo,teacherHistoricalStageDelete,HistoricalImportError}
 from "@/lib/server/teacher-historical-stage";
import {historicalDatesInputSchema,historicalDatesCommitSchema,
 teacherHistoricalDatesPreview,teacherHistoricalDatesCommit}
 from "@/lib/server/teacher-historical-attendance-dates";
import {teacherCsvExport} from "@/lib/server/teacher-csv-export";

import {eventChanges} from "@/lib/server/teacher-event-schemas";
import { lichessConnectionStatus,lichessConnectionHandoff,disconnectLichess,LichessConnectionError } from "@/lib/server/lichess-connections";
import {teacherLichessStudiesSearch,teacherLichessChapterReplay,lichessChapterReplaySchema} from "@/lib/server/lichess-studies";
import {puzzleDraftSchema,puzzlePublishSchema} from "@/lib/lichess-puzzles";
import {teacherLichessPuzzlePreview,teacherLichessPuzzlePublish,LichessPuzzleError} from "@/lib/server/lichess-puzzles";
import {teacherImageFenPropose,imageFenInputSchema,ImageFenError} from "@/lib/server/teacher-image-fen";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CoachError, attendanceList, attendanceBulkRecord, groupsList, groupsMembers, groupsEnroll, groupsUnenroll,
  sessionsList, sessionsDetails, sessionsParticipants, adHocSessionCreateSchema,sessionsAdHocCreate, sessionsUpdate, sessionsComplete,
  studentsSearch, workplacesList, workplacesEnrollments, workplacesUnenroll,
  workplacesUnenrollPreview,
} from "@/lib/server/coach-service";

import {
  teacherSessionRosterPreview,teacherSessionRosterCorrect,teacherSessionRosterAudit,
  SessionRosterCorrectionError,rosterCorrectionSchema,
} from "@/lib/server/session-roster-corrections";
import { chessCategoriesList, chessCategoriesCreate, chessCategoriesUpdate,
  chessCategoriesDeleteImpact, chessCategoriesDelete,
  chessObservationsList, chessObservationsCreate, chessObservationsUpdate,
 } from "@/lib/server/chess-learning";
import {materialLinksList,materialLinksCreate,materialLinksUpdate,
 materialLinksUnlinkImpact,materialLinksUnlink} from "@/lib/server/material-links";
import { chessUuid, categoryName, observationText, observedAt, observationInput,
 materialLinkListInput,materialLinkCreateInput,materialLinkUpdateInput,materialLinkUnlinkInput,
} from "@/lib/chess-learning";
import {lessonCompletionSchema,attendanceBulkRecordSchema,type LessonCompletionInput} from "@/lib/lesson-completion";
import {lessonCapturePreviewSchema,teacherLessonCapturePreview,studentNamesResolveSchema,teacherStudentNamesResolve,LessonCapturePreviewError} from "@/lib/server/lesson-capture-preview";
import {CompletedArchivedRecoveryError,completedArchivedRecoveryPreviewSchema,completedArchivedRecoveryCommitSchema,
 teacherCompletedArchivedRecoveryPreview,teacherCompletedArchivedRecoveryCommit} from "@/lib/server/completed-archived-recovery";
import {archivedLessonRecoveryPreviewSchema,archivedLessonRecoveryCommitSchema,
 teacherArchivedLessonRecoveryPreview,teacherArchivedLessonRecoveryCommit}
 from "@/lib/server/archived-lesson-recovery";
import {LessonTimingError,scheduleDayPreviewSchema,teacherScheduleDayPreview} from "@/lib/server/lesson-schedule-inference";
import {materialsAggregateFilter,materialsHistoryFilter,materialsHistoryRecord,materialsHistoryVoid,teacherMaterialHistory,teacherMaterialAggregate,teacherMaterialRecord,teacherMaterialVoid,MaterialHistoryError} from "@/lib/server/teacher-material-history";
import {materialCatalogCreateSchema,materialCatalogUpdateSchema,materialCatalogFilterSchema,materialRelationListSchema,materialRelationSchema,materialArchivePreviewSchema,materialLifecycleSchema,teacherMaterialCatalogCreate,teacherMaterialCatalogUpdate,teacherMaterialCatalogGet,teacherMaterialCatalogList,teacherMaterialRelationsList,teacherMaterialRelationChange,teacherMaterialArchivePreview,teacherMaterialLifecycleChange,MaterialCatalogError} from "@/lib/server/learning-materials";
import {assignmentListSchema,assignmentCreateSchema,assignmentAttemptSchema,assignmentReviewSchema,teacherAssignmentsList,teacherAssignmentsCreate,teacherAssignmentAttempt,teacherAssignmentReview,AssignmentServiceError} from "@/lib/server/training-assignments";
import {
 defaultCreateSchema,defaultUpdateSchema,defaultUpdateToolSchema,defaultArchiveSchema,
 teacherMaterialDefaultsList,teacherMaterialDefaultCreate,
 teacherMaterialDefaultUpdate,teacherMaterialDefaultArchive,MaterialDefaultError,
} from "@/lib/server/teacher-material-defaults";
import { reportCsv, reportText } from "@/lib/coaching-report";
import {unifiedLessonFilter,teacherUnifiedLessonHistory,UnifiedHistoryError} from "@/lib/server/unified-lesson-service";
import {dailyCloseRosterInput,DailyCloseError,teacherDailyClosePreview} from "@/lib/server/daily-lesson-close";
import {dailyLessonPreparationInput,DailyPreparationError,teacherDailyLessonPreparation} from "@/lib/server/daily-lesson-preparation";
import {dailyCombinedPreviewInput,dailyCombinedCommitInput,teacherDailyCombinedPreview,teacherDailyCombinedCommit} from "@/lib/server/daily-lesson-combined";
import {dailyHomeworkFocusInput,teacherDailyHomeworkFocus} from "@/lib/server/daily-homework";
import {PrivateLearnerReportError,privateLearnerReportReviewInput,privateLearnerReportSaveInput,
  privateLearnerReportListInput,privateLearnerReportGetInput,reviewPrivateLearnerReport,savePrivateLearnerReport,
  listPrivateLearnerReports,getPrivateLearnerReport} from "@/lib/server/private-learner-report";
import {listReportAudience,reviewReportAudience,approveReportAudience,withdrawReportAudience,
 reportAudienceListInput,reportAudienceReviewInput,reportAudienceApproveInput,reportAudienceWithdrawInput,
} from "@/lib/server/private-learner-report-audience";
import {listReportLifecycleChoices,reviewReportLifecycle,commitReportLifecycle,
 reportLifecycleChoicesInput,reportLifecycleReviewInput,reportLifecycleCommitInput,
} from "@/lib/server/private-learner-report-lifecycle";
import {LearnerReportPreviewError,learnerReportPreviewInput,teacherLearnerReportPreview} from "@/lib/server/learner-report-preview";
import {LearnerEvidenceError,learnerEvidenceSchema,teacherLearnerEvidence} from "@/lib/server/learner-evidence";
import {coachBriefingSchema,teacherCoachBriefing,CoachBriefingError} from "@/lib/server/coach-briefing";
import {trainingPlanListSchema,trainingPlanGetSchema,trainingPlanCommitSchema,teacherTrainingPlansList,teacherTrainingPlanGet,teacherTrainingPlanCommit,TrainingPlanError} from "@/lib/server/student-training-plans";
import { ReportServiceError, workplaceTeachingReport } from "@/lib/server/coaching-report-service";
import {teacherCalendarFeedStatus,teacherCalendarFeedRotate,CalendarFeedTokenError} from "@/lib/server/teacher-calendar-feed-service";
import {teacherProfileGet,teacherProfileUpdate,TeacherProfileError} from "@/lib/server/teacher-profile-service";
import {teacherInvoiceSendPreview,InvoiceSendPreviewError} from "@/lib/server/teacher-invoice-send-preview";
import {teacherStudentProgressReport} from "@/lib/server/teacher-student-progress-service";
import { teacherDashboardSummary, teacherNotificationsList, teacherNotificationsMarkRead,
  teacherDashboardSummaryInput, TeacherOverviewError } from "@/lib/server/teacher-overview-service";

import { teacherStudentProfile, teacherStudentsRoster, studentRosterWorkplaceFilter, teacherStudentPatch, teacherStudentChessHistory, teacherStudentArchivePreview, teacherStudentDeleteImpact, teacherStudentDelete, StudentProfileError } from "@/lib/server/student-profile-service";
import { studentUpdateSchema,studentCreateSchema } from "@/lib/server/api-schemas";
import { createStudentWithOptionalContact } from "@/lib/server/teacher-student-create-service";
const safeStudentProfile = (row: Record<string,unknown>) => ({
  id:row.id,name:row.name,name_aliases:row.name_aliases,level:row.level,
  strength:row.strength,...(row.strengthSummary?{strengthSummary:row.strengthSummary}:{}),lichess_username:row.lichess_username,chesscom_username:row.chesscom_username,
  lichess_rating:row.lichess_rating,chesscom_rating:row.chesscom_rating,
  chess_goals:row.chess_goals,chess_ratings:row.chess_ratings,
  archived_at:row.archived_at,updated_at:row.updated_at,
});
import {
 skillDimensionsList, skillDimensionsCreate, skillDimensionsUpdate, skillDimensionsDeleteImpact, skillDimensionsDelete,
 studentSkillAssessmentsList, studentSkillAssessmentsRecord, TeacherSkillsError, skillAssessmentMax,
} from "@/lib/server/teacher-skills-service";
import {
 contactCreateSchema,contactUpdateSchema,contactListSchema,studentContactLinkSchema,
 studentContactUnlinkSchema,billingAccountCreateSchema,billingAccountUpdateSchema,
} from "@/lib/server/contact-schemas";
import {
 contactsList,contactDetail,contactCreate,contactUpdate,safeContact,contactStudentLinksList,
 studentContactsList,studentContactLink,studentContactUnlink,
 billingAccountsList,billingAccountDetail,billingAccountCreate,billingAccountUpdate,
 safeBillingAccount,ContactServiceError,
} from "@/lib/server/teacher-contacts-service";
import {portalGrantCreateSchema,portalGrantRevokeSchema,portalGrantRenewPreviewSchema,portalGrantRenewSchema} from "@/lib/server/portal-grant-schemas";
import {teacherPortalGrantsList,teacherPortalGrantGet,
 teacherPortalGrantCreate,teacherPortalGrantRevoke,teacherPortalGrantRenewPreview,teacherPortalGrantRenew,PortalGrantError}
 from "@/lib/server/portal-grants-service";
import {portalEventInviteCreateSchema,portalEventInviteRevokeSchema,
  teacherPortalEventInvitesList,teacherPortalEventInviteCreate,
  teacherPortalEventInviteRevoke} from "@/lib/server/portal-event-invitations";
import {
 financialObligationApproveSchema,receivedPaymentRecordSchema,
 paymentAllocationSchema,financialReversalSchema,
 financeLedgerList,financialObligationApprove,receivedPaymentRecord,
 paymentAllocate,financialReverse,FinanceLedgerError,
} from "@/lib/server/finance-ledger-service";
import {
 federationStudentSummary,federationSummaryInput,federationMembershipCreate,federationMembershipUpdate,
 federationManualRatingRecord,federationDefaultGet,federationDefaultSet,
 federationDefaultUpdateSchema,federationMembershipCreateSchema,
 federationMembershipUpdateSchema,federationManualRatingSchema,FederationError,
} from "@/lib/server/student-federations-service";
import {
 payerAssignmentCreateSchema,payerAssignmentEndSchema,payerAssignmentListSchema,
 payerAssignmentsList,payerAssignmentCreate,payerAssignmentEnd,PayerAssignmentError,
} from "@/lib/server/student-billing-assignments-service";
import {workplaceContextUpdateSchema,teacherWorkplaceContextGet,
  teacherWorkplaceContextSet,WorkplaceContextError}
  from "@/lib/server/teacher-workplace-context";
import {canonicalMakeupCreditsList} from "@/lib/server/canonical-makeup-service";
import {sessionNotesList,sessionNoteSave,SessionNoteError,
 type SaveSessionNoteInput} from "@/lib/server/canonical-session-notes";

import {canonicalAttendanceList,canonicalAttendanceSet,canonicalAttendanceBulkSet,
 CanonicalAttendanceError,canonicalAttendanceSetSchema,canonicalAttendanceBulkSchema,type CanonicalAttendanceSetInput,
 type CanonicalAttendanceBulkInput} from "@/lib/server/canonical-session-attendance";
import {commitProfessionalOccurrenceMove,previewProfessionalOccurrenceMove,ProfessionalOccurrenceMoveError,
 occurrenceMoveCommitSchema,occurrenceMovePreviewSchema} from "@/lib/server/professional-occurrence-move";
import {commitProfessionalOccurrenceCancellation,previewProfessionalOccurrenceCancellation,
 occurrenceCancellationCommitSchema,occurrenceCancellationPreviewSchema,
 occurrenceCancellationMcpCommitSchema,occurrenceCancellationMcpPreviewSchema,ProfessionalOccurrenceCancellationError,
} from "@/lib/server/professional-occurrence-cancellation";
import {commitProfessionalRecurrence,previewProfessionalRecurrence,ProfessionalRecurrenceError,
 recurrenceCommitSchema,recurrencePreviewSchema} from "@/lib/server/professional-recurrence";
import {canonicalSlotsList,canonicalSlotCreate,canonicalSlotUpdate,canonicalSlotDelete,
 canonicalSlotCreateSchema,canonicalSlotEditSchema,canonicalSlotDeleteSchema,CanonicalSlotError}
 from "@/lib/server/canonical-slot-service";
import {canonicalPrivateSessionCreate,canonicalPrivateSessionCreateSchema,
 CanonicalPrivateSessionError,type CanonicalPrivateSessionCreateInput}
 from "@/lib/server/canonical-private-session-service";
import { oauthOrigin } from "@/lib/server/agent-oauth-core";
import { teacherPolicyView, teacherPolicyUpdate } from "@/lib/server/teacher-policy-service";
import {
 teacherEventsList,teacherEventDetail,teacherEventCreate,teacherEventUpdate,
 teacherEventDeleteImpact,teacherEventDelete,teacherEventInviteEmail,teacherEventInvitePreview,TeacherEventError,
} from "@/lib/server/teacher-events-service";
import {
 teacherInvoicesList,teacherInvoiceDetail,safeInvoice,teacherPaymentsExport,TeacherBillingError,
} from "@/lib/server/teacher-billing-read-service";
import {
 teacherInvoiceDelete,teacherInvoiceVoid,teacherInvoiceDraftUpdate,teacherInvoiceSend,InvoiceActionError,
} from "@/lib/server/teacher-invoice-actions";
import {teacherConnectionsList,teacherConnectionRevoke,ConnectionError} from "@/lib/server/teacher-connections-service";
import {
 teacherCreditPackagesList,teacherCreditPackageCreate,teacherCreditPackageExpiry,
 teacherCreditRedemptionReturn,CreditServiceError,
} from "@/lib/server/teacher-credit-service";
import {teacherManualPaymentRecord,teacherManualPaymentDelete,ManualPaymentError} from "@/lib/server/teacher-manual-payments";
import {
 teacherSafeExport,teacherImportPreview,teacherImportApply,TeacherTransferError,
} from "@/lib/server/teacher-transfer-service";
import {
 teacherSpreadsheetParse,teacherSpreadsheetReview,spreadsheetReviewSchema,spreadsheetCommitSchema,teacherSpreadsheetSuggest,
 teacherSpreadsheetCommit,SpreadsheetImportError,MAX_SPREADSHEET_BYTES,
} from "@/lib/server/teacher-spreadsheet-import";
import {
 teacherBillingGenerate,teacherBillingRegenerate,teacherBillingCheckout,teacherBillingBulk,
 teacherBillingBulkPreview,
} from "@/lib/server/teacher-billing-operations";
import {providerRefundPreview,providerRefundCommit,providerRefundList,providerRefundListSchema,providerRefundPreviewSchema,providerRefundCommitSchema} from "@/lib/server/successor-provider-refund";
import {loadInvoicePdf} from "@/lib/server/invoice-pdf-data";
import {invoicePdfMcpPayload} from "@/lib/server/invoice-pdf-transfer";
async function billingActionResponse(result:Response){
 const body=await result.json();
 return result.ok?{data:body}:{error:{code:["EXACT_SPONSOR_REVIEW_REQUIRED","INDIVIDUAL_DOCUMENT_REVIEW_REQUIRED"].includes(body.code)?body.code:result.status===400?"VALIDATION_ERROR":
  result.status===404?"NOT_FOUND":result.status===409?"CONFLICT":"BILLING_ERROR",
  message:body.error??"Billing action failed"}};
}
const uuid = z.string().uuid();
const studioPolicyPatch=z.object({
 businessName:z.string().max(120).optional(),
 businessWebsite:z.string().max(300).optional(),
 businessContact:z.string().max(300).optional(),
 businessInfo:z.string().max(5000).optional(),
 lessonLabel:z.string().max(60).optional(),
 lessonDurationOptions:z.array(z.number().int().min(5).max(240)).min(1).max(20).optional(),
 timezone:z.string().max(100).optional(),
 cancellationWindowHours:z.number().min(0).max(8760).optional(),
 timelyCancelEarnsMakeup:z.boolean().optional(),
 lateCancelEarnsMakeup:z.boolean().optional(),
 noShowEarnsMakeup:z.boolean().optional(),
 teacherCancelEarnsMakeup:z.boolean().optional(),
 makeupCreditExpiryDays:z.number().int().min(0).max(3650).nullable().optional(),
 currency:z.string().trim().min(3).max(3).optional(),
 invoiceCadence:z.enum(["monthly","manual"]).optional(),
 paymentInstructions:z.string().max(2000).optional(),
 paymentProvider:z.enum(["manual","stripe"]).optional(),
 // The payment QR is ordinary coach-owned data, not a Stripe credential.
 // Validate format and 400 KB size in the shared website domain service.
 paymentQrCode:z.string().max(400_000).nullable().optional(),
 clearStripeSecretKey:z.literal(true).optional(),
 clearStripePublishableKey:z.literal(true).optional(),
 clearStripeWebhookSecret:z.literal(true).optional(),
 notifyInApp:z.boolean().optional(),
 notifyEmailPortalCancel:z.boolean().optional(),
 notifyEmailInvoicePaid:z.boolean().optional(),
 bccContactEmails:z.boolean().optional(),
 bccEmail:z.string().max(320).nullable().optional(),
 // Model may select an existing provider or clear a stored key, but may never
 // submit/read raw BYO secrets; entering replacement credentials stays in
 // the signed-in website's secure settings flow.
 aiProvider:z.enum(["none","openai","anthropic"]).optional(),
 clearAiApiKey:z.literal(true).optional(),
}).strict();

const searchText = z.string().trim().min(1).max(80);
const sessionId = z.object({ sessionId: uuid }).strict();
const shortName = z.string().trim().min(1).max(120);
const instant = z.string().datetime({offset:true});
const mutation = {idempotencyKey:uuid};
const revision = {...mutation,expectedUpdatedAt:instant};
const resourcePolicy = z.record(z.string(),z.unknown());
const locale = z.string().regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/);
const currency = z.string().regex(/^[A-Z]{3}$/);

const catalogue = [
  {name:"ccp_coaching_preview_context",description:"Resolve planned location and duration for an exact workplace, student or group and local date. Read only.",schema:successorCommands["context.preview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_list_defaults",description:"Read exact revisioned location/duration defaults for owned workplace, group, student or enrollment. Null means inherit, explicit unspecified stops fallback. Paginated.",schema:successorCommands["defaults.list"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_save_defaults",description:"Confirm a versioned location and duration default for an owned scope without rewriting existing lessons.",schema:successorCommands["defaults.save"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_create_session",description:"Confirm a planned lesson with exact scope, start and inherited or reviewed duration/location; never infer attendance.",schema:successorCommands["session.create"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_capture_completed_group",description:"Confirm one completed ad-hoc group with exact learner roster, planned interval and explicit independently observed attendance and duration. Atomic, no inferred mastery.",schema:successorCommands["session.captureCompletedGroup"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_commit_lesson_observations",description:"Record reviewed observed lesson and participant facts, independent delivery and duration, with explicit provenance; closing freezes terms, not receipts.",schema:successorCommands["lesson.observe"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_correct_roster",description:"Correct a frozen roster using exact revision, reviewed participants, reason and confirmation; preserve financial evidence.",schema:successorCommands["roster.correct"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_clear_attendance",description:"Confirm clearing one exact attendance mark with both revisions; missing attendance remains unknown and audit survives.",schema:successorCommands["attendance.clear"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_reschedule_scheduled_session",description:"Confirm rescheduling with reviewed local wall time, UTC offset and reason; preserve completed history.",schema:successorCommands["session.reschedule"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_list_provider_refunds",description:"Read live succeeded Stripe refunds for one verified owned receipt, with native reconciliation state and provider pagination. Never writes or initiates money movement.",schema:providerRefundListSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_preview_provider_refund",description:"Verify a succeeded Stripe refund against the exact original owned receipt. Read only; never initiates a refund.",schema:providerRefundPreviewSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_reconcile_provider_refund",description:"Record an already succeeded verified Stripe refund after teacher review. For package funding supply exact allocation, quantity and reviewed balance. Ordinary receipts must first have sufficient unallocated cash. Does not initiate external refunds.",schema:providerRefundCommitSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_list_group_memberships",description:"Read dated group memberships as of a civil date, optionally including ended and cancelled intervals. Read only.",schema:successorCommands["group.memberships"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_preview_calendar",description:"Read future unmaterialized recurrence dates and prospective rosters. No writes or private meeting details. Distinguish projected dates from recorded lessons.",schema:successorCommands["calendar.preview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_create_series",description:"Confirm a private or group recurrence with local time, weekday, date range and typed defaults.",schema:successorCommands["series.create"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_materialize_occurrence",description:"Materialize one exact recurrence date using reviewed slot revision and replay key. This is a write, not observed attendance.",schema:successorCommands["series.materialize"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_change_occurrence",description:"Confirm cancel, move or override for one original recurring date, with revision and reason.",schema:successorCommands["series.changeOccurrence"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_preview_occurrence_move",description:"Review exact original and revised local dates, DST validity, resolved context and conflict-free move. No writes.",schema:successorCommands["series.previewMove"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_commit_occurrence_move",description:"Confirm the exact reviewed one-date move by digest and request ID; preserve the original recurrence key.",schema:successorCommands["series.commitMove"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_revoke_cancelled_occurrence",description:"Revoke a reviewed cancellation exception with exact revision; preserve its original approval.",schema:successorCommands["series.revokeCancellation"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_preview_scoped_series",description:"Review future/all series edits, exact local dates and resolved durations, without altering existing sessions.",schema:successorCommands["series.previewScopedEdit"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_commit_scoped_series",description:"Commit the exact reviewed future/all series edit by digest and request ID. Existing lesson records remain unchanged.",schema:successorCommands["series.commitScopedEdit"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_split_series",description:"Confirm future segment change or retirement with explicit cutoff; preserve materialized history.",schema:successorCommands["series.split"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_create_makeup",description:"Confirm scheduling a make-up for one eligible source session and learner using source revisions; never double-charge.",schema:successorCommands["makeup.create"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_list_agreements",description:"Read paginated immutable agreement versions, components and explicit closures.",schema:successorCommands["agreement.list"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_list_packages",description:"Read paginated native credit quantities, funding, dates, rules and exact refund allocation choices.",schema:successorCommands["package.list"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_finance_options",description:"Read exact owned workplace, learner, group, payer, series and completed lesson choices.",schema:successorCommands["finance.options"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_close_agreement_version",description:"Close an exact immutable terms version on a reviewed date without rewriting financial history. Requires header revision, reason and confirmation.",schema:successorCommands["agreement.closeVersion"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_save_agreement_version",description:"Confirm a new immutable effective agreement version with explicit payer, components, dates and cancellation terms.",schema:successorCommands["agreement.saveVersion"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_preview_terms_review",description:"Review frozen financial terms and possible replacement for one lesson and role. No write.",schema:successorCommands["terms.preview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_commit_terms_review",description:"Confirm exact reviewed terms correction by hash and reason after conflicting settlement is resolved.",schema:successorCommands["terms.commit"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_preview_occurrence",description:"Calculate a lesson assessment from frozen terms, verified attendance and selected extras. Optionally review 2–8 explicitly approved payer liability portions whose amounts exactly sum to a per-lesson participant charge. Return preview hash without posting.",schema:successorCommands["occurrence.preview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_preview_coverage",description:"Review learner prepaid or period coverage with one exact source or explicit compatible package portions, residual choice and extras; optionally divide the exact residual or period add-on into reviewed payer liabilities. No credit consumed.",schema:successorCommands["coverage.preview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_commit_coverage",description:"Confirm exact reviewed coverage, package portions and residual liabilities; enforce funded availability and prevent double settlement.",schema:successorCommands["coverage.commit"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_review_periods",description:"Find unposted coach period compensation from exact immutable terms, including fixed and revenue-share components. Show blocked evidence rather than invent a forecast. Paginated and read only.",schema:successorCommands["period.review"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_preview_period",description:"Calculate a read-only period assessment from exact terms and dates, optionally splitting participant-period liabilities. No debt or receipt is inferred.",schema:successorCommands["period.preview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_reverse_period_liabilities",description:"Reverse all liabilities of the exact reviewed split period assessment together. First explicitly return dependent lesson coverage and unallocate receipts. No implicit refunds.",schema:successorCommands["period.reverseSplit"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_post_period",description:"Confirm one reviewed period assessment by exact preview hash; atomically post approved liability portions. No invoice or receipt inferred.",schema:successorCommands["period.post"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_record_revenue_evidence",description:"Confirm independent revenue evidence from a native allocation or external total; never use forecasts as received money.",schema:successorCommands["revenue.record"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_obligation_read",description:"Read posted and allocated balances by workplace, currency, service date range and optional payer. Optional recordedAsOf timestamp reconstructs recorded facts up to that cutoff, not economic-date cash flow. Separate earnings and charges.",schema:successorCommands["finance.read"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_credit_preview",description:"Read exact funded, remaining, redeemed, returned and adjusted quantities of one owned credit package.",schema:successorCommands["package.preview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_create_credit_package",description:"Confirm a scoped package with typed quantity, deduction basis, funding price, dates and cancellation terms.",schema:successorCommands["package.create"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_adjust_package",description:"Confirm grant, forfeiture or expiry extension with expected remaining quantity and reason; retain funding evidence.",schema:successorCommands["package.adjust"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_transfer_package_units",description:"Confirm a transfer between eligible packages with both expected balances and reason; retain original funding lots.",schema:successorCommands["package.transfer"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_record_package_refund",description:"Record a confirmed already-performed package refund with exact funding allocation, units, money and expected balance.",schema:successorCommands["package.refund"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_reverse_participant_settlement",description:"Confirm reversing the exact current participant settlement and credit evidence; preserve original records.",schema:successorCommands["settlement.reverse"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_archived_student_recovery",description:"Confirm exact archived students and revisions, then reactivate and schedule or record the requested lesson atomically.",schema:successorCommands["student.archivedRecovery"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_daily_complete_with_material",description:"Confirm completion with independent instructor evidence, attendance and an explicitly reviewed content revision taught to exact attended students; no financial posting.",schema:successorCommands["daily.completeWithMaterial"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_review_invoice_delivery",description:"Read exact sendable draft and authorized recipient; explicit includeRecipient true reveals address. Never posts or sends.",schema:successorCommands["invoice.deliveryPreview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_invoice_choices",description:"Read paginated payable obligations for exact payer, currency and period; exclude lines on other live invoices.",schema:successorCommands["invoice.choices"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_create_invoice_document",description:"Confirm creating a private draft from existing selected native obligations; no new debt or delivery.",schema:successorCommands["invoice.createFromObligations"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_revise_invoice",description:"Confirm revised draft obligation selection using exact preview hash; preserve released lines.",schema:successorCommands["invoice.reviseObligations"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_preview_invoice",description:"Read an owned invoice document, pending sources and current balances with preview hash; no payment or delivery inferred.",schema:successorCommands["invoice.preview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_preview_invoice_source",description:"Review a typed occurrence, coverage or period recipe as possible invoice source; no writes.",schema:successorCommands["invoice.sourcePreview"].schema,scope:"coach:read",readOnly:true},
  {name:"ccp_coaching_save_invoice_draft",description:"Confirm private draft with exact previewed proposals and posted obligations; pending proposals are not debt.",schema:successorCommands["invoice.saveDraft"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_record_invoice_payment",description:"Confirm recording received money and exact invoice line allocations; promote approved pending sources atomically.",schema:successorCommands["invoice.recordPayment"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_issue_invoice",description:"Approve exact reviewed invoice for trusted delivery; only verified transport marks it sent.",schema:successorCommands["invoice.approveDelivery"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_coaching_void_invoice_document",description:"Confirm voiding exact document revision and release line links; no obligation deletion or refund inferred.",schema:successorCommands["invoice.void"].schema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_collections_list",description:"Browse owned collections or search by name.",schema:libraryCollectionListSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_collection_get",description:"Get an owned collection and its exact path.",schema:libraryCollectionGetSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_collection_resolve",description:"Resolve a collection ID, exact name or full path without guessing.",schema:libraryCollectionResolveSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_materials_list",description:"List owned materials, uncategorized materials or a collection branch.",schema:libraryMaterialsListSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_memberships_list",description:"List collection placements of an owned material.",schema:libraryMembershipListSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_templates_list",description:"List optional localized editable starter structures; creates nothing.",schema:libraryTemplatesListSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_classification_suggest",description:"Suggest existing owned collections; never writes or creates categories.",schema:libraryClassificationSuggestSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_export_page",description:"Export a confirmed library-v1 page; excludes material bodies.",schema:libraryExportPageSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_collection_create",description:"Create an explicitly requested collection.",schema:libraryCollectionCreateSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_collection_rename",description:"Update an owned collection name or description.",schema:libraryCollectionRenameSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_membership_add",description:"Place an existing material into an explicitly selected active collection.",schema:libraryMembershipAddSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_membership_remove",description:"Remove an explicitly confirmed placement, preserving the material.",schema:libraryMembershipRemoveSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_collection_move_preview",description:"Review exact move or reorder and descendant path effects.",schema:libraryMovePreviewSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_collection_move_commit",description:"Apply an explicitly confirmed signed move preview.",schema:libraryReviewCommitSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_collection_archive_preview",description:"Review archive impact without deleting materials.",schema:libraryArchivePreviewSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_collection_archive_commit",description:"Apply an explicitly confirmed signed subtree archive preview.",schema:libraryReviewCommitSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_collection_restore_preview",description:"Review an archived branch restoration and chosen conflict resolutions.",schema:libraryRestorePreviewSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_collection_restore_commit",description:"Apply an explicitly confirmed signed restore preview.",schema:libraryReviewCommitSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_restructure_preview",description:"Review bounded ordered structural and placement changes.",schema:libraryRestructurePreviewSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_restructure_commit",description:"Apply an explicitly confirmed signed bulk restructure preview.",schema:libraryReviewCommitSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_template_preview",description:"Review the exact editable starter structure; creates nothing.",schema:libraryTemplatePreviewSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_template_apply",description:"Apply an explicitly confirmed signed starter template preview.",schema:libraryReviewCommitSchema,scope:"coach:write",readOnly:false},
  {name:"ccp_material_library_import_preview",description:"Review a bounded library-v1 import with explicit target mappings.",schema:libraryImportPreviewSchema,scope:"coach:read",readOnly:true},
  {name:"ccp_material_library_import_commit",description:"Apply an explicitly confirmed signed mapped import chunk.",schema:libraryReviewCommitSchema,scope:"coach:write",readOnly:false},
  {
    name: "ccp_workplaces_list",
    description: "List the connected teacher's workplaces with stable owned IDs. For historical attendance date imports, verify the workplace ID for the batch; never guess workplace names or create a workplace from an unverified source label. This is the delegated MCP equivalent of the teacher website Manage workplaces inventory and historical import workplaces.list read; both share the owner-scoped workplace service. For active global filter options, use ccp_workplace_context_get. cancellation_window_hours is a make-up notice override; null inherits the typed teacher setting.",
    schema: z.object({}).strict(), scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_dashboard_summary",
    description: "Read dashboard totals. Omit workplaceId for active selection, null for All, or use owned ID; workplace count is teacher-wide. With YYYY-MM-DD date, nextScheduled is earliest future persisted scheduled occurrence or unavailable/empty; read bounded upcoming lessons (daily.nextUpcomingAfter as upcomingAfter for the same date/workplace), frozen-roster attendance issues, dated rating receipts (All only). Homework is due-through with current reviews (All only); continue with homeworkAfter on same date. closeReview:true lists ended lessons awaiting completion even with attendance. ratingFreshness:true is bounded saved checks today in All, not roster total, history or provider call. A verified empty week is not global absence; opening Calendar composer writes nothing. Read-only, no inferred teaching/billing.",
    schema: teacherDashboardSummaryInput, scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_professional_credit_expiry_get",
    description: "Read already issued prepaid packages expiring between today and 14 civil days from now with a recorded expiry and positive unredeemed units in one explicit active owned workplace. Uses the workplace calendar and accepted expiry extensions. This is present-tense and read-only: units are not a payment, spendable balance, forecast, or permission to change the package. An oversized or unavailable scope is not an empty result.",
    schema: professionalCreditExpiryInput, scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_notifications_list",
    description: "Read the 30 most recent teacher notifications and unread count, exactly as on the website.",
    schema: z.object({}).strict(), scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_notifications_mark_read",
    description: "Mark a specific notification ID or all of the teacher's unread notifications as read. Confirm before modifying notification state.",
    schema: z.object({
      id: uuid.optional(), all: z.literal(true).optional(),
    }).strict().refine(v => v.all === true || !!v.id, "id or all required"),
    scope: "coach:write", readOnly: false,
  },
  {
    name:"ccp_lessons_history_unified",
    description:"Read bounded lesson history with recorded lesson titles, original workplace and each lesson's saved local timezone. Omit workplaceId to inherit the active global filter, use null for explicit All Workplaces, or provide an owned UUID. Optional studentId is applied to the frozen session roster.",
    schema:unifiedLessonFilter,
    scope:"coach:read",readOnly:true,
  },
  {
    name: "ccp_reports_workplace_summary",
    description: "Read date-range sessions and attendance totals through the same website service. Omit workplaceId to inherit the active global filter; null means All Workplaces, or provide an owned UUID. Dates use saved local lesson zones and each lesson is counted once. Booked duration is separate from evidenced instructor work and actual reviewed duration; unverified completed teaching time is counted separately. Optional CSV/TXT exports contain no learner names or notes.",
    schema: z.object({
      workplaceId: uuid.nullable().optional(),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      format: z.enum(["json", "csv", "text"]).default("json"),
      outputLocale:z.enum(["en","he","ru"]).optional(),
    }).strict(),
    scope: "coach:read", readOnly: true,
  },
  {
    name:"ccp_billing_generation_preview",
    description:"Select posted obligations for a new private invoice. Preview pending typed source recipes separately with ccp_coaching_preview_invoice_source. Never create debt or consume credits.",
    schema:invoiceGenerationChoicesSchema,
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_generation_commit",
    description:"Confirm a new private invoice draft with exact posted obligations and pending reviewed recipe hashes. No posting, payment or delivery occurs.",
    schema:invoiceGenerationCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoice_regenerate",
    description:"Save a revised draft from exact reviewed obligations and pending recipe hashes. Requires the current document hash and a durable replay key.",
    schema:invoiceRegenerateSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoice_pdf",
    description:"Generate an owned invoice PDF in base64 without sending it. Requires teacher confirmation because invoice PDFs can contain billing-account contact information. For large files use secure website download.",
    schema:z.object({invoiceId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_invoice_checkout_review",
    description:"Read the exact current owned open checkout and unpublished rejected attempts requiring reconciliation, with amounts, currency and document preview hash. No external call or payment link is returned.",
    schema:z.object({invoiceId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_invoice_checkout_cancel",
    description:"After explicit review and teacher confirmation, expire the one exact unpaid Stripe checkout, including a durably rejected unpublished attempt. Never charge, refund or change a receipt. Re-read the current document before any payment edit.",
    schema:checkoutExpiryInput.extend({invoiceId:uuid}).strict(),scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoice_checkout",
    description:"After explicit teacher approval, initiate a Stripe checkout link for the remaining balance on one invoice. Never charge a card directly; the payer completes payment securely in Stripe's browser checkout.",
    schema:successorCheckoutInput.extend({invoiceId:uuid}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoices_bulk_preview",
    description:"Review up to 50 teacher-owned draft invoices with current amounts, email recipients and a revision fingerprint. Requires confirmed=true to reveal approved recipient email addresses. Read-only; no email is sent.",
    schema:bulkInvoicePreviewSchema,
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_invoices_bulk",
    description:"Send up to 50 reviewed teacher-owned draft invoices. First review all recipients and totals, then provide the exact previewDigest, confirmedEmail=true and confirmed=true. Changed recipients reject delivery. Bulk void and delete are refused: review each document revision individually; immutable document history is retained.",
    schema:bulkInvoiceCommitSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_students_bulk_lifecycle_preview",
    description:"Preview archive/reactivation for identified students and exact revisions. If bulk archive is blocked by enrollment or commitments, use the dated lifecycle preview for the individual learner; do not delete past periods. For reactivation, ask which workplace the student is returning to; never infer current enrollment from historical attendance. Preview also checks commitments and hosted quota.",
    schema:bulkLifecyclePreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_students_bulk_lifecycle_commit",
    description:"Commit reviewed archive/reactivation by digest, revision and approval. IMPORTANT: reactivation changes student status only and DOES NOT automatically restore workplace enrollment. Ask teacher to confirm destination workplace and enroll explicitly; do not report return-to-workplace completed until enrollment receipt exists. SQL rechecks tenant, commitments, quota and replay.",
    schema:bulkLifecycleCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_historical_import_upload_handoff",
    description:"Receive the secure ChessCoachPal browser upload URL for staging a large historical spreadsheet. Do not send raw private student file bytes or a base64 file through MCP. Upload from the signed-in website and then supply the resulting short-lived stageId.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_historical_import_stage_info",
    description:"Check ownership, expiry, file size and digest of an already uploaded private spreadsheet by stageId; no raw student/file content returned.",
    schema:z.object({stageId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_historical_import_stage_delete",
    description:"After confirmation, delete the teacher-owned private staged spreadsheet and stage reference. Does not delete committed historical evidence.",
    schema:z.object({stageId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_historical_attendance_dates_preview",
    description:"For verified PAST attended dates, preview 1–250 source-attested ISO dates per teacher-owned student under ONE verified workplace and IANA timezone; use ccp_workplaces_list and exact student names/IDs. NOT for normal scheduled/completed lessons or student/family CSV imports. Never guess dates from V/X/blank marks or totals. Returns issues and a digest without writing; after approval use ccp_historical_attendance_dates_commit. For absences/aggregates use advanced ccp_historical_attendance_preview; no teaching hours or mastery inferred.",
    schema:historicalDatesInputSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_historical_attendance_dates_commit",
    description:"Commit a previously previewed ccp_historical_attendance_dates_preview request only after explicit teacher approval. Repeat EXACT preview inputs and append previewDigest, confirmed:true, and fresh idempotencyKey UUID. Atomic, owner-scoped, duplicate-safe historical evidence; does not create calendar lessons or teaching durations.",
    schema:historicalDatesCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_historical_attendance_preview",
    description:"ADVANCED mapped historical import for aggregate/absence/mixed rows or private staged files, NOT the preferred source-neutral date-list importer. Mapping format is targetField -> exact source column header, with camelCase targets: {studentName:'Student Name',workplaceId:'Workplace ID',attendedOn:'Lesson Date',attendanceStatus:'Status'}. Do not use snake_case roster-import suggestions or map a date-matrix heading directly. For plain student plus real attended dates use ccp_historical_attendance_dates_preview instead. Ambiguous, missing or duplicate records block import. Large files use short-lived private stageId; direct rows up to 250 / 256 KiB. English, Hebrew and Russian labels are recognized; competing source headers require an explicit exact mapping.",
    schema:historicalInputSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_historical_attendance_commit",
    description:"Atomically import previously reviewed historical evidence only, never fabricated sessions; requires exact previewDigest, request UUID, confirmation, owned student/workplace IDs, and no ambiguity.",
    schema:historicalCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_historical_attendance_report",
    description:"Read tenant-scoped dated and aggregate-only historical attendance evidence with source-row provenance. Dated observations and aggregate counts are reported separately and never counted as fabricated calendar sessions.",
    schema:historicalReportSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_historical_attendance_summary",
    description:"Read complete, owner-scoped dated-observation and aggregate-only lesson counts by optional student and/or workplace. Distinct from ordinary calendar sessions; no inferred dates, attendance or mastery.",
    schema:z.object({studentId:uuid.optional(),workplaceId:uuid.optional()}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_import_spreadsheet_parse",
    description:"Parse a teacher-supplied CSV/XLSX spreadsheet provided as base64 without writing data. Return proposed mapping and a preview. Max file size 2 MB.",
    schema:z.object({filename:z.string().trim().min(1).max(120),
      base64:z.string().min(1).max(3000000)}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_import_spreadsheet_preview",
    description:"Review normalized spreadsheet rows and active owned workplaces without writes. A returned active context is only a suggestion; ask for approval and pass its concrete ID explicitly. Choose a workplace explicitly and use the returned reviewDigest for approval.",
    schema:spreadsheetReviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_import_spreadsheet_suggest",
    description:"Suggest source-header column mapping. Local deterministic heuristic by default; AI provider requires useAi=true and confirmedExternal=true because sample data is shared with the configured external AI.",
    schema:spreadsheetSuggestMcpSchema,
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_import_spreadsheet_commit",
    description:"Import reviewed students AND enroll them in a verified workplace atomically. Use the explicitly approved workplaceId and reviewDigest returned by the no-write preview, including when only one workplace is proposed. Existing students gain the enrollment without duplication; historical attendance is separate.",
    schema:spreadsheetCommitSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_settings_export",
    description:"Export a redacted analysis projection of native teacher-owned data after explicit approval. This is not a restorable backup. Exact owner backups require secure browser download.",
    schema:z.object({confirmed:z.literal(true)}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_settings_export_csv",
    description:"Portable ALL-DATA CSV export with privacy-filtered, per-table pagination. Call with {confirmed:true} and no table to list EVERY exported table and row count; then call with {confirmed:true,table:'students',offset:0,limit:100} (or each other listed table), repeat using nextOffset until null. Returns CSV text with header and UTF-8 data, not secrets/guardian portal credentials. The website can download every table in one ZIP at /api/settings/export?format=csv. Large raw data must never be sent in one MCP response.",
    schema:z.object({confirmed:z.literal(true),table:z.string().max(80).optional(),
      offset:z.number().int().min(0).max(20000).default(0),
      limit:z.number().int().min(1).max(200).default(100)}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_settings_import_preview",
    description:"Inspect an exact current owner backup without writing. Returns uploaded JSON digest, table counts, size and trusted-operator restore requirement.",
    schema:backupImportPreviewSchema,
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_settings_import_apply",
    description:"Check exact reviewed native backup digest and owner. Full account restoration requires verified operator authorization and an empty same-owner target. Never merges or overwrites live account records.",
    schema:backupImportApplySchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_manual_payment_record",
    description:"Record actual received money with exact line allocations, method, timestamp, reviewed snapshot hash and durable replay key. Pending sources promote atomically; never send email.",
    schema:successorCommands["invoice.recordPayment"].schema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_manual_payment_delete",
    description:"Reverse an exact allocation with amount, reason and replay key. The original cash receipt remains; cash refunds require separate reviewed finance or provider evidence.",
    schema:z.object({invoiceId:uuid,paymentId:uuid,allocationId:uuid,amountMinor:z.number().int().min(1).max(1000000000),reason:z.string().trim().min(8).max(1000),idempotencyKey:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_credits_packages_list",
    description:"Read native prepaid balances, funding and rules for an owned student, with explicit pagination. A sent invoice does not authorize spending.",
    schema:z.object({studentId:uuid.optional(),offset:z.number().int().min(0).default(0),limit:z.number().int().min(1).max(100).default(30)}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_credits_package_create",
    description:"Confirm typed prepaid package terms and exact payer. Paid packages create purchase obligations, not payment or invoice delivery.",
    schema:successorCommands["package.create"].schema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_credits_package_expiry",
    description:"Audited extension only: read package balance with ccp_coaching_credit_preview, then supply expectedBalance, reason, durable requestId, confirmation. Cannot shorten or clear expiry.",
    schema:z.object({packageId:uuid,expiresOn:z.string().date(),
      expectedBalance:z.number().int().min(0),requestId:uuid,
      reason:z.string().trim().min(8).max(1000),
      confirmed:z.literal(true)}).strict(),scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_credits_redemption_return",
    description:"Reverse the reviewed current participant settlement for an exact redemption, including session, learner, decision revision, reason and replay key. Never delete redemption evidence.",
    schema:successorCommands["settlement.reverse"].schema.extend({redemptionId:uuid}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_connections_list",
    description:"List active authorized AI connector grants (client ID, scopes and timestamp only). Distinguish an unavailable list from verified empty. Never reveal OAuth tokens or stored provider secrets.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_connections_revoke",
    description:"After explicit confirmation, immediately revoke one identified OAuth grant, possibly this very connection. The grant loses access to all MCP tools and token refresh.",
    schema:z.object({connectionId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoice_draft_update",
    description:"Save exact reviewed posted obligations and pending recipe hashes on a private draft. Never accept arbitrary editable totals. Requires current snapshot hash and replay key.",
    schema:successorCommands["invoice.saveDraft"].schema.extend({invoiceId:uuid}),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoice_void",
    description:"Atomically void an owned draft/sent invoice after confirmed teacher review. A request UUID supports cross-client replay; reject paid/partially paid invoices, active Stripe checkout, or issued prepaid credits instead of silently erasing value.",
    schema:successorCommands["invoice.void"].schema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoice_delete",
    description:"Document deletion is not available in the native immutable ledger. Review and void an eligible document instead; original monetary obligations and history remain.",
    schema:z.object({invoiceId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoice_send_preview",
    description:"Non-mutating invoice send preview for unsent native drafts, including settled drafts: PDF readiness, total, paid, outstanding balance and recipient summary. includeRecipients=true requires confirmed=true; never reveal portal tokens or Stripe URLs.",
    schema:z.object({invoiceId:uuid,includeRecipients:z.boolean().default(false),
      confirmed:z.literal(true).optional()}).strict()
      .refine(a=>!a.includeRecipients||a.confirmed===true,"Email addresses require confirmation"),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_invoice_send",
    description:"Send a reviewed posted draft using the exact approvalDigest from the confirmed recipient preview, and a stable idempotency key. Only verified transport acceptance marks it sent. Do not retry uncertain delivery. No checkout or BCC is created.",
    schema:z.object({invoiceId:uuid,approvalDigest:z.string().regex(/^[a-f0-9]{64}$/),idempotencyKey:uuid,confirmed:z.literal(true),confirmedEmail:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_invoices_list",
    description:"List scoped invoices and their balances for this teacher, paginated. No portal tokens, checkout URLs or billing-contact email addresses.",
    schema:z.object({status:z.enum(["draft","sent","void"]).optional(),
      offset:z.number().int().min(0).max(100000).default(0),
      limit:z.number().int().min(1).max(100).default(50)}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_invoice_detail",
    description:"Read one owned invoice with posted lines, pending proposals, document status and exact native settlement balances. Contact identity and private document notes require includePrivate=true plus confirmation; provider identifiers and secrets are excluded.",
    schema:z.object({invoiceId:uuid,includePrivate:z.boolean().default(false),
      confirmed:z.literal(true).optional()}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_payments_export",
    description:"Export teacher-owned actual receipts and recorded refunds as distinct cash events in an optional UTC YYYY-MM-DD range. Amounts are exact minor units, not invoice totals. Includes private notes, requires explicit confirmation and escapes spreadsheet formulas.",
    schema:z.object({from:z.string().date().optional(),to:z.string().date().optional(),
      confirmed:z.literal(true)}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_teacher_settings_get",
    description:"Read teacher-owned studio scheduling rules and invoice document settings with secrets redacted. Payment QR image bytes require includePaymentQrCode=true and explicit confirmation; Stripe credentials are never returned.",
    schema:z.object({
      includePaymentQrCode:z.boolean().default(false),
      confirmed:z.literal(true).optional(),
    }).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_teacher_credentials_handoff",
    description:"Start secure browser-only AI or Stripe credential entry without submitting any secret through the model. Returns the authenticated setup URL and current configured status; all raw keys must be entered directly into the website. Explicit teacher confirmation required.",
    schema:z.object({kind:z.enum(["ai","stripe"]),confirmed:z.literal(true)}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_teacher_settings_update",
    description:"Edit studio scheduling and invoice document settings, payment provider, approved payment QR and optional AI provider, or clear stored credentials with confirmation. New API keys and Stripe secrets remain browser-only secure inputs, never accepted through MCP.",
    schema:z.object({changes:studioPolicyPatch,confirmed:z.literal(true)}).strict()
      .refine(v=>Object.keys(v.changes).length>0,"Changes required"),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_events_list",
    description:"List teacher-owned class events and RSVP aggregates without exposing family contact details or tokens.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_events_detail",
    description:"Read an identified event and student roster; family RSVP notes require includeRsvps=true and explicit confirmation.",
    schema:z.object({eventId:uuid,includeRsvps:z.boolean().default(false),
      confirmed:z.literal(true).optional()}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_events_create",
    description:"Create an event for named students, with optional student repertoires, pending RSVPs and atomic idempotencyKey replay across website/MCP. DOES NOT email without a separate confirmed send tool.",
    schema:eventChanges.extend({title:z.string().trim().min(1).max(200),
      startsAt:z.string().datetime({offset:true}),confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_events_update",
    description:"Edit an event and optionally REPLACE the whole student roster. Get the current event first, then explicitly confirm changed students and dates.",
    schema:eventChanges.extend({eventId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_events_delete_impact",
    description:"Preview an event's student roster and RSVPs before permanent deletion.",
    schema:z.object({eventId:uuid}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_events_delete",
    description:"Permanently delete an event and associated RSVP records only after explicit teacher confirmation.",
    schema:z.object({eventId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_events_portal_invitations_list",
    description:"List manually approved contact/student/workplace event invitations and response statuses for an owned event. Never return guest secret URLs or private RSVP notes.",
    schema:z.object({eventId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_events_portal_invitations_create",
    description:"Invite one explicitly shared portal contact to a workplace-scoped future event. The student must be in the event roster, the grant must have event_rsvp permission, and teacher confirmation is required. Does NOT send an email.",
    schema:portalEventInviteCreateSchema.extend({eventId:uuid}).strict(),scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_events_portal_invitations_revoke",
    description:"Revoke one specific event invitation without changing the event or other grant recipients. Exact revision, idempotency and teacher confirmation required.",
    schema:portalEventInviteRevokeSchema.extend({eventId:uuid,inviteId:uuid}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_reports_student_progress",
    description:"Read sourced student progress: teacher-assessed 1–10 strength, latest platform observations by time control, the current permitted account’s last successful check and latest queue outcome separately, skill assessment counts and non-voided material evidence. Former, revoked or unbound online account observations remain history, not current ratings. Do not infer mastery or expose private notes.",
    schema:z.object({studentId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_account_security_handoff",
    description:"Open the signed-in website to change login email, password or multi-factor authentication using provider-secured reauthentication. MCP never sees credentials, recovery codes or MFA secrets.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_hosted_subscription_handoff",
    description:"Review the authoritative account plan and active capacity shown on the website Account and Students pages. Browser-only checkout is not offered until a verified provider and approved subscription are configured.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_teacher_federation_default_get",
    description:"Read the teacher's suggested national chess federation code, if configured. This is only a preference: it does not imply any pupil is registered.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_teacher_federation_default_set",
    description:"Explicitly confirm a change to the teacher's suggested national federation, CAS-guarded against another tab. Never create student membership or verified data from a default.",
    schema:federationDefaultUpdateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_billing_assignments_list",
    description:"List exact student/workplace historical payer assignment decisions. Never infer a payer from contact, guardian status, family, enrollment, or portal grant.",
    schema:payerAssignmentListSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_billing_assignments_create",
    description:"After explicit teacher approval, assign one owned active billing account to exactly one owned enrolled student and workplace for an inclusive effective-dated period. Overlaps are prohibited; does NOT create a debt, invoice, receipt, payment or portal grant.",
    schema:payerAssignmentCreateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_billing_assignments_end",
    description:"End one exact student payer period on a confirmed effective date with optimistic revision and idempotency. The old assignment remains for historic lessons, never silently retroactively rebills.",
    schema:payerAssignmentEndSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_federations_get",
    description:"Read optional federation IDs and independent rating history for one owned learner. Current FIDE evidence is the latest unambiguous stored edition for the exact linked ID. Optional fideOn (YYYY-MM-DD through today UTC) adds a separate effective-date result for the currently linked ID from editions now stored; it does not claim what was known or linked on that date. With a linked ID, fideEvidenceExport is the same minimal, private date-review artifact as the website download; it omits learner and player identifiers and does not publish anything. Prior IDs remain in history. Israeli data is manual-only; teacher entries are unverified. No live lookup or change to strength.",
    schema:federationSummaryInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_federations_link",
    description:"After explicit teacher confirmation, record one optional national federation player ID on the exact student as UNVERIFIED. A teacher default federation is only a form suggestion; no account match, membership or public search is inferred.",
    schema:federationMembershipCreateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_federations_update",
    description:"Revise the exact owned national federation player ID with revision check and idempotency. A changed ID loses prior verification until a compliant provider check is performed.",
    schema:federationMembershipUpdateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_federation_ratings_record",
    description:"Teacher-confirmed manual FIDE Standard/Rapid/Blitz or Israeli national rating observation with source URL/date. Stored immutably as UNVERIFIED teacher evidence; never claim official verification or change student strength/mastery.",
    schema:federationManualRatingSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_finance_ledger_list",
    description:"Read up to 100 latest teacher-owned immutable financial obligations, confirmed manual receipts, explicit allocations and correction/refund entries. Net paid balances depend on reversals; this is not an issued invoice or official tax receipt.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_finance_obligation_approve",
    description:"Confirm posting a reviewed occurrence assessment or no-charge decision using the exact preview hash. For split-payer charges, post all reviewed same-currency liabilities atomically; invoice each payer separately. Never record receipt money.",
    schema:financialObligationApproveSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_finance_payment_record",
    description:"Confirm actual received money including wallet or other method label, reference and note; never initiate payment or automatically allocate.",
    schema:receivedPaymentRecordSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_finance_allocation_record",
    description:"Confirm allocation of existing received money to one exact obligation from the same payer and currency.",
    schema:paymentAllocationSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_finance_reversal_record",
    description:"Confirm an append-only allocation reversal, already-performed manual refund or obligation correction; no external refund.",
    schema:financialReversalSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_workplace_context_get",
    description:"Read the teacher's global filter and active owned workplaces, the same selection displayed in the website workspace switcher. An archived saved workplace falls back to null (All Workplaces) with selectionWasStale=true. If the reference is already cleared, including on deletion, a fresh read returns ordinary All (null, selectionWasStale=false); it cannot infer the previous venue. This is a filter, not an access grant or a historical data change.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_workplace_context_set",
    description:"Confirm a global filter change to an active owned workplace UUID or null (All Workplaces). Set expectedSelectedWorkplaceId from the latest GET, including null for an archived-workplace fallback; it can be safely replaced or cleared. Re-read on stale conflicts. No students, lessons or financial history are reassigned.",
    schema:workplaceContextUpdateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_teacher_profile_get",
    description:"Read this coach's display name, preferred UI language (en/he/ru) and avatar without credentials or email. Answer in the teacher's requested language.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_teacher_profile_update",
    description:"Update display name, preferredLocale (en/he/ru) or approved avatar after confirmation. Language changes UI and conversational defaults, not teaching data. Password, login email and MFA remain browser-secured.",
    schema:z.object({
      displayName:z.string().trim().min(1).max(200).optional(),
      avatarUrl:z.string().url().max(2048).nullable().optional(),
      preferredLocale:z.enum(["en","he","ru"]).optional(),
      confirmed:z.literal(true),
    }).strict().refine(a=>a.displayName!==undefined||a.avatarUrl!==undefined||a.preferredLocale!==undefined,"No profile changes"),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_calendar_feed_status",
    description:"Check whether this teacher has an active calendar feed. Never returns the bearer link or token.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_calendar_feed_rotate",
    description:"After explicit teacher confirmation, revoke the old calendar feed and generate a new link. The old link immediately stops working. The new secret is only available to the signed-in website, never to MCP.",
    schema:z.object({confirmed:z.literal(true)}).strict(),scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_events_email_preview",
    description:"Preview exactly the event invitation subject/body and intended recipient counts, with no email sent. Add includeRecipients=true plus confirmed=true to reveal addresses. Never returns family portal tokens or URLs.",
    schema:z.object({eventId:uuid,includeRecipients:z.boolean().default(false),
      confirmed:z.literal(true).optional()}).strict()
      .refine(a=>!a.includeRecipients||a.confirmed===true,
        "Recipient contact details require explicit confirmation"),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_events_email_invites",
    description:"Explicit external action: email event invitations to participating families. Requires confirmation; no automatic emails on create or edit.",
    schema:z.object({eventId:uuid,confirmed:z.literal(true),confirmedEmail:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_session_attendance_list",
    description:"Read canonical frozen-roster attendance. Unmarked participants are explicit; cancellation notice/initiator and immutable revision are included.",
    schema:z.object({sessionId:uuid}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_session_attendance_set",
    description:"Confirm one exact participant observation or clear. Read the register first for sessionUpdatedAt and attendance updatedAt. Provide explicit actual delivery, duration and provenance; unknown facts remain unknown. Only explicitly approved notifyFamily:true for teacher_cancelled queues a notice to one eligible consented contact; ambiguous recipients reject atomically. Private reasons and notes are never sent.",
    schema:canonicalAttendanceSetSchema.safeExtend({sessionId:uuid}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_session_attendance_bulk_set",
    description:"Confirm an atomic 1–50 participant observation batch with the reviewed session and individual attendance revisions. Any stale row rolls back the entire batch. Only explicitly approved notifyFamily:true for teacher_cancelled queues a notice to one eligible consented contact; ambiguous recipients reject atomically. Private reasons and notes are never sent.",
    schema:canonicalAttendanceBulkSchema.extend({sessionId:uuid}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_canonical_makeup_credits_list",
    description:"Read unredeemed make-up credits and the source lesson timezone from frozen attendance; New student cancellations retain the recorded source workplace window and make-up flags; older unknown and portable-unverified decisions are distinguished. Other attendance and expiry rules are unchanged. To redeem, use ccp_coaching_create_makeup with sourceSessionId, studentId, expectedSourceRevision and expectedAttendanceRevision, and the confirmed UTC instant in the source workplace.",
    schema:z.object({}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_session_notes_list",
    description:"List canonical shared/private session and participant teaching notes. Teacher-private fields require includePrivate=true and confirmed=true. Frozen participant IDs are canonical student IDs.",
    schema:z.object({sessionId:uuid,includePrivate:z.boolean().default(false),
      confirmed:z.literal(true).optional()}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_session_notes_save",
    description:"Write one canonical session or participant note with optimistic revision, idempotency key, and audit. Family email needs explicit confirmedEmail and queues a durable approved intent; not immediate delivery.",
    schema:z.object({sessionId:uuid,studentId:uuid.nullable().optional(),
      body:z.string().max(10000),privateBody:z.string().max(10000),
      sharedWithContacts:z.boolean(),sendEmail:z.boolean().default(false),
      confirmedEmail:z.literal(true).optional(),
      expectedUpdatedAt:z.string().datetime({offset:true}).nullable(),
      idempotencyKey:uuid,confirmed:z.literal(true),
    }).strict().refine(x=>!x.sendEmail||
       (x.confirmedEmail===true&&!!x.studentId&&x.sharedWithContacts&&!!x.body.trim()),
        "Email requires explicit confirmation, participant and shared note"),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_private_sessions_create",
    description:"Confirm one private lesson using a workplace-local date/time, explicit location or inherited defaults and exact duration resolution. Null workplace selects the owned personal workplace. Archived learners require the reviewed archived recovery operation. For a make-up use ccp_coaching_create_makeup with both source revisions.",
    schema:canonicalPrivateSessionCreateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_recurring_slots_list",
    description:"List owned canonical private recurring scheduling intentions, optionally filtered by active state or student. Includes revision updated_at.",
    schema:z.object({studentId:uuid.optional(),activeOnly:z.boolean().optional()}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_recurring_slots_create",
    description:"Confirm one private or group recurrence with explicit workplace, date range, weekly time and typed defaults. Pricing belongs to versioned agreements, not slots.",
    schema:canonicalSlotCreateSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_recurring_slots_update",
    description:"Confirm a terminal future recurrence segment split at an exact original occurrence date and revision. Existing materialized lessons and exceptions must be reviewed separately.",
    schema:canonicalSlotEditSchema.extend({slotId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_recurring_series_edit_preview",
    description:"Inspect an owned recurring rule for a time, duration, or bounded weekday change from the original date onward or across all still-editable segments. A weekday change requires a finite range covering every affected occurrence; present the separate original and proposed date lists. Pass exact slot ID, timestamp revision, explicit review-through date and null successor ID unless RECURRENCE_SCOPE_TAIL_ID_REQUIRED asks for a newly generated UUID. Use a null cutoff for entire series. Preserves completed and protected history; no writes. Explain the proposed scope and counts before approval.",
    schema:recurrencePreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_recurring_series_edit_commit",
    description:"Apply exactly the reviewed scoped time or duration edit after explicit approval. Repeat the exact preview inputs and digest with confirmed:true and a request UUID. Never chain other slot writes to imitate this operation. Retry only the same request when the result is unknown. No attendance, payment, or notification is inferred.",
    schema:recurrenceCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_recurring_occurrence_move_preview",
    description:"Review moving one future original local date of an owned recurring rule that has no generated lesson. Use exact rule revision, local destination date/time, and a reason. Existing lessons use their own guarded reschedule. This preview does not change attendance or any date.",
    schema:occurrenceMovePreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_recurring_occurrence_move_commit",
    description:"Move exactly the reviewed original occurrence after explicit approval. Repeat the same inputs and digest, confirmed:true, and one request UUID. Retry only the same request after an unknown result. Keeps the original local occurrence identity and creates one scheduled lesson, not proof of teaching.",
    schema:occurrenceMoveCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_recurring_occurrence_cancellation_preview",
    description:"Read the owned recurring rule and exact original date to review a cancellation or restoration. For cancel use the current rule revision and a reason. Restore only an active unmaterialized cancellation, using the exact exception and decimal revision from review. No writes; eligibility is rechecked at commit. An existing lesson requires its own actions.",
    schema:occurrenceCancellationMcpPreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_recurring_occurrence_cancellation_commit",
    description:"Cancel or restore one exact original date only after explicit approval. For cancel pass the reviewed rule revision and exact inputs. For restore pass the reviewed exception ID and decimal revision string. Include confirmed:true and one request UUID. If the response is unknown, retry those exact inputs. Neither operation creates a lesson, attendance, a charge, or credit.",
    schema:occurrenceCancellationMcpCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_recurring_slots_delete",
    description:"Retire only the future segment from the exact reviewed original occurrence cutoff; preserve historical sessions and rule identity.",
    schema:canonicalSlotDeleteSchema.extend({slotId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_contacts_list",
    description:"List teacher-owned contact identities or filter by a literal display-name fragment. Same-name matches are separate choices; select explicitly by ID. Email/phone are neither matched nor disclosed; contact identity does not imply portal or payer rights.",
    schema:contactListSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_contacts_detail",
    description:"Read one teacher-owned contact. To include email, phone and preferred language, specify includeDetails=true AND confirmed=true. Does not grant portal access.",
    schema:z.object({contactId:uuid,includeDetails:z.boolean().default(false),confirmed:z.literal(true).optional()}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_contacts_links_list",
    description:"Read all explicitly recorded student relationships for one owned contact, including ended historical links, legal-guardian and messaging flags. No portal grants, private notes or payer obligations.",
    schema:z.object({contactId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_contacts_create",
    description:"Create one independent person/organization contact, without assigning lessons, student links, portal privileges or payment responsibility. Explicit teacher confirmation and UUID idempotency key required.",
    schema:contactCreateSchema.extend({confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_contacts_update",
    description:"Update identified contact fields with exact revision, idempotency and explicit teacher confirmation. Archiving does not erase history or grant access.",
    schema:contactUpdateSchema.safeExtend({contactId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_contacts_list",
    description:"Read contact links and independent role/communication flags for one owned student; never assume a contact can view private notes or invoices.",
    schema:z.object({studentId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_contacts_link",
    description:"Link an existing owned contact to exactly one owned student with explicit relationship, legal-guardian and messaging flags. Does not create debt or portal grants; require explicit confirmation.",
    schema:studentContactLinkSchema.extend({studentId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_contacts_unlink",
    description:"End one existing student-contact relationship without deleting the person or historic link; require correct revision, idempotency and teacher confirmation.",
    schema:studentContactUnlinkSchema.extend({studentId:uuid,linkId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_accounts_list",
    description:"List teacher-owned payer identities. Contact relationships do NOT establish a payer and no invoice is created by listing.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_accounts_detail",
    description:"Read an identified payer account, with contactId only after explicit confirmed request. Reading never charges, invoices or shares anything.",
    schema:z.object({billingAccountId:uuid,includeContact:z.boolean().default(false),confirmed:z.literal(true).optional()}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_billing_accounts_create",
    description:"Create an independent person/organization billing identity, optionally referring to an existing owned contact. Does NOT generate an invoice; require confirmation and idempotency key.",
    schema:billingAccountCreateSchema.extend({confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_billing_accounts_update",
    description:"Update an identified billing-account name, type, associated contact or active status; require expected revision, idempotency and explicit confirmation. Does not retroactively reassign invoices.",
    schema:billingAccountUpdateSchema.safeExtend({billingAccountId:uuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_portal_grants_list",
    description:"List explicit scoped guest sharing metadata for the teacher. Each grant binds exactly one contact, student and workplace; never returns any link secret, token digest or unauthorized child data.",
    schema:z.object({contactId:uuid.optional(),studentId:uuid.optional()}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_portal_grants_get",
    description:"Read metadata and current revoke/expiry state of one teacher-owned portal grant; never disclose a secret link.",
    schema:z.object({grantId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_portal_grants_create",
    description:"With teacher confirmation create an explicit limited contact/student/workplace sharing grant, requiring exact permissions, expiration and a current noncancelled enrollment on the teacher’s local day. This DOES NOT issue a secret URL. Use the authenticated website for link issuance; contact relationship alone is never a grant.",
    schema:portalGrantCreateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_portal_grants_renew_preview",
    description:"Read-only review of a later expiry for one active owned portal grant. Preserve the returned exact expiresAt instant for confirmation; if explaining it to the teacher, use the teacher timezone as the website does. Scope is unchanged. Renewal invalidates any old link and requires separately approved secure browser issuance.",
    schema:portalGrantRenewPreviewSchema.extend({grantId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_portal_grants_renew",
    description:"Explicitly approve a reviewed expiry extension for one active owned grant at its exact revision. The existing link becomes invalid. Never issues or reveals a bearer URL; use the secure website separately if a new link is needed.",
    schema:portalGrantRenewSchema.extend({grantId:uuid}).strict(),scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_portal_grants_revoke",
    description:"Explicitly revoke a scoped portal grant using expected revision and request ID. Invalidates any previously issued token; no secret or URL returned.",
    schema:portalGrantRevokeSchema.extend({grantId:uuid}).strict(),scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_skill_dimensions_list",
    description:"List teacher-owned 1–5 assessment dimensions; the website uses the same chess-specific dimensions.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_skill_dimensions_create",
    description:"Create a teacher-owned skill dimension after teacher approval; avoid duplicates.",
    schema:z.object({name:z.string().trim().min(1).max(120),requestId:uuid.optional(),confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_skill_dimensions_update",
    description:"Rename one teacher-owned skill dimension while preserving assessments; confirm the name.",
    schema:z.object({dimensionId:uuid,name:z.string().trim().min(1).max(120),confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_skill_dimensions_delete_impact",
    description:"Preview whether a skill dimension is unused and may be removed. Preserve all historic ratings.",
    schema:z.object({dimensionId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_skill_dimensions_delete",
    description:"Delete only an unused dimension with teacher approval and zero-assessment preview; rename used dimensions instead.",
    schema:z.object({dimensionId:uuid,expectedAssessmentCount:z.number().int().min(0),confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_teacher_context_get",
    description:"Read the current trusted server local date, timezone, workplaces and preferredLocale (en/he/ru). This read is live, independent of short-lived browser navigation snapshots. Answer in the explicit user message language, else preferredLocale. Preserve student names and chess notation.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_ratings_list",
    description:"Read paginated Lichess and Chess.com rating history, plus when the current permitted account was last checked and the latest refresh queue state for each provider independently of the page. A queued or failed check does not replace a saved rating. Keep teacher-entered history, provider observations and stale or unavailable data distinct. Neither current status nor old history proves account ownership. Federation evidence is in ccp_student_federations_get.",
    schema:ratingListSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_ratings_record",
    description:"Teacher-confirmed append-only manual platform/time-control rating observation, idempotent by UUID. Does not infer account ownership or change teacher strength.",
    schema:ratingRecordSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_ratings_consent_get",
    description:"Read a teacher-owned learner’s saved public username and permission for automatic Lichess or Chess.com rating reads. No external request or write. Show the exact provider, saved username, scope and proposed decision to the teacher. This read and a saved username are not permission to change consent.",
    schema:onlineRatingConsentReadSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_ratings_consent_set",
    description:"Only after explicit teacher approval of this exact saved account and provider, submit the reviewed username, identity epoch and provider revision, the explicit enable or revoke decision, and a fresh request UUID with confirmed:true. Retry uncertain delivery with identical input. Opt-in records permission and queues one initial check; revoke stops future authorized reads without erasing prior evidence. This call does not contact the provider.",
    schema:onlineRatingConsentApplySchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_ratings_refresh_preview",
    description:"With confirmedExternal=true, send only the selected saved public chess username to the fixed Lichess or Chess.com API and show per-time-control provider observations. NO local write; public account ownership is unverified.",
    schema:ratingFetchSchema,scope:"coach:read",readOnly:false,
  },
  {
    name:"ccp_student_ratings_refresh_commit",
    description:"Explicitly confirm external public chess rating snapshot import. Atomically confirm the reviewed linked-account state and rating digest; an immutable exact UUID replay does not refetch. No worker consent or teacher strength change.",
    schema:ratingRefreshCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_materials_preferences_list",
    description:"List teacher-owned saved Lichess study preferences with exact teacher/workplace/student scope and revision. A study link is not teaching evidence and never implies mastery; no OAuth token is exposed.",
    schema:studyPreferenceListSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_materials_preferences_resolve",
    description:"Resolve one saved Lichess study with deterministic student > workplace > teacher precedence and owner/enrollment checks, including cached index freshness. Explicit study overrides may still be selected in lesson preview; never guess an absent preference.",
    schema:studyPreferenceResolveSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_materials_preferences_set",
    description:"After explicit teacher approval, set or clear one Lichess lesson/puzzle study preference for an owned teacher/workplace/active student. Verify the indexed provider study for non-null edits, exact revision and UUID receipt; stale/foreign/replayed modified inputs fail closed. No provider write or inferred teaching evidence.",
    schema:studyPreferenceSetSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_materials_chapters_search",
    description:"Read tenant-owned cached Lichess study/chapter index by study, exact chapter ordinal or verified PGN tags White/Black/Event. Returns source freshness; cached chapters are not automatic teaching evidence.",
    schema:studyIndexSearchSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_materials_chapters_get",
    description:"Read one exact teacher-authorized Lichess study/chapter metadata pair, cached verification time and source URL. No raw private PGN or OAuth token.",
    schema:studyIndexGetSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_materials_chapters_sync",
    description:"With explicit external read permission, validate all chapter IDs from authorized Lichess study PGN then atomically replace a metadata-only tenant index. Requires study:read browser grant; no raw PGN persisted.",
    schema:studyIndexSyncSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_materials_link_preview",
    description:"Preview one exact fresh Lichess chapter linked to a canonical lesson's frozen roster: one instructor lesson, N separate student coverages. No write or inferred mastery.",
    schema:lessonChapterPreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_materials_link_commit",
    description:"Teacher-confirmed atomic lesson chapter link and per-student material evidence, bound to cached chapter revision, frozen roster hash and request UUID. Only completed lessons may be marked taught.",
    schema:lessonChapterCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_chess_fen_validate",
    description:"Read-only 6-field standard chess FEN structural/static legality validation, 8×8 board and explicit unknown image state; not a full move-engine certification or publishing action.",
    schema:z.object({fen:z.string().min(10).max(120),
      source:z.enum(["manual","image"]).default("manual")}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_puzzles_study_series_list",
    description:"List authorized named Puzzles series and pending local creation receipts, identify next private Puzzles N destination and explain Lichess's 30/day limit. Read only.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_puzzles_study_capacity",
    description:"Live authorize/read chapter count in one Lichess study, including the starter chapter. Refuse 64/64 capacity before external PGN writes.",
    schema:puzzleCapacitySchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_puzzles_study_create",
    description:"Explicit teacher-approved creation of a new private Puzzles/Puzzles N study with study:write grant, 30/day local budget, unique reserved suffix and never automatically retried provider intent.",
    schema:puzzleSeriesCreateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_puzzles_study_reconcile",
    description:"Read live provider studies to reconcile an ambiguous private Puzzles N creation by original UUID; never make a second remote POST.",
    schema:puzzleSeriesReconcileSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lichess_connection_status",
    description:"Read teacher Lichess account username, study scopes and connection status. No provider credentials are accessible.",
    schema:z.object({}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lichess_image_fen_propose",
    description:"With explicit teacher consent, send a chessboard photo (PNG/JPEG/WebP, at most 2MB) to a teacher-configured external AI to PROPOSE a FEN. Images may contain personal information. This is an unverified draft, not a factual reconstruction or a publishing action. All 64 squares and game-state placeholders must be reviewed and corrected before a separate PGN preview and Lichess publication approval.",
    schema:imageFenInputSchema.extend({confirmed:z.literal(true)}).strict(),
    scope:"coach:read",readOnly:false,
  },
  {
    name:"ccp_lichess_puzzle_preview",
    description:"Review a teacher-supplied FEN and every solution SAN move with native GigaChess legality before returning an 8x8 board, a verified move-by-move continuation, and a SHA-256 Lichess import preview. Reject impossible/ambiguous continuations. NEVER publish; a photograph cannot prove its position or unknown game-state fields.",
    schema:puzzleDraftSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lichess_puzzle_publish",
    description:"Publish one explicitly approved GigaChess-legality-validated puzzle continuation to Lichess. Requires separate study:write browser grant, unchanged preview SHA-256, new UUID receipt and external-write confirmation. Native SAN legality cannot be bypassed; provider timeouts are ambiguous and must be reconciled, not automatically retried.",
    schema:puzzlePublishSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lichess_studies_search",
    description:"Discover your connected Lichess studies by name, then search a selected 8-character study ID by PGN chapter metadata, opening, ECO or exact chapter number (including chapter 32). Requires study:read browser consent; returns only sanitized chapter metadata, never PGN text or access tokens.",
    schema:z.object({
      studyId:z.string().regex(/^[A-Za-z0-9]{8}$/).optional(),
      query:z.string().max(120).optional(),
      chapterNumber:z.number().int().min(1).max(64).optional(),
      limit:z.number().int().min(1).max(100).default(50),
    }).strict().refine(x=>x.chapterNumber===undefined||!!x.studyId,
      "Choose a study ID before searching an exact chapter number"),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lichess_chapter_replay_info",
    description:"Read the exact connected Lichess study chapter's verified current content digest, initial FEN, mainline ply count and source URL. Requires study:read. Private PGN and annotations are not sent to MCP; open the signed-in website for interactive replay.",
    schema:lichessChapterReplaySchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lichess_study_import_preview",
    description:"Review an import of a whole connected Lichess study or exact chapter IDs into an owned collection or a new folder. Requires provider read consent and confirmed external fetch. No library writes until confirmed commit.",
    schema:lichessImportPreviewSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lichess_study_import_commit",
    description:"Commit the exact reviewed Lichess import with explicit confirmation. Atomic deduplicated materials, versioned snapshots and placement; repeat the review ID for its receipt.",
    schema:lichessImportCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lichess_snapshot_replay_info",
    description:"Read metadata for an exact owned stored material content revision, including the source digest, initial FEN and mainline ply count, without private PGN or annotations.",
    schema:lichessSnapshotInputSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_custom_ratings_read",
    description:"Read student-specific custom manual rating sources and a paginated dated point history for one exact source. These observations are not verified online ratings or assessed skills.",
    schema:customRatingReadSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_custom_rating_source_create",
    description:"Create a distinct student-specific named manual points source with explicit confirmation and UUID identity. Does not link an external account or record a grade.",
    schema:customRatingSourceSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_custom_rating_record",
    description:"Append an explicitly confirmed dated integer point observation (0–4000) to an exact custom student rating source. Preserve history and reuse the request and observation UUIDs for retries. Never changes assessed strength.",
    schema:customRatingRecordSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_journal_read",
    description:"With explicit teacher confirmation of private access, read dated independent journal notes for an exact owned student, including archived learners. Omit noteId for latest entries (voided notes marked with null body) ordered by original timestamp; supply noteId for revision history including voids. Use the returned cursor to continue. Never share private notes with contacts or infer mastery.",
    schema:studentJournalReadSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_journal_write",
    description:"Append or correct an exact student's private journal note, using a new UUID and expectedRevision=0 for creation, current revision for correction, and explicit confirmation with a request UUID. A null body voids an existing note while retaining its history. Does not change lesson evidence or legacy undated notes.",
    schema:studentJournalWriteSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lesson_handover_read",
    description:"With explicit teacher confirmation of private-note access, read next-lesson handover notes written in an exact owned source lesson or assigned to an exact owned target lesson. Never share these notes with learners or family contacts.",
    schema:lessonHandoverReadSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lesson_handover_save",
    description:"Save a reviewed coach-private next-lesson instruction from an owned lesson, optionally for a frozen participant. Requires the exact source timestamp, latest note revision (0 for new), explicit confirmation and UUID request. Empty body explicitly clears a previous note. No attendance or finance changes.",
    schema:lessonHandoverSaveSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lesson_handover_acknowledge",
    description:"Acknowledge the exact latest private handover revision for its current eligible target lesson with explicit confirmation and current target timestamp. Cancellation or a revised note can reopen it. Does not complete a lesson.",
    schema:lessonHandoverAckSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lesson_recording_draft_read",
    description:"Read an exact owned lesson's private unfinished recording checkpoint with explicit confirmation of private access. Reports ready, stale or empty; stale content may be reviewed manually but never applied automatically.",
    schema:recordingDraftReadSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lesson_recording_draft_save",
    description:"Save a bounded private unfinished recording checkpoint, including exact session/attendance revisions, unmarked learners, notes and optional material selection. Requires confirmation and request ID. No attendance, completion, instruction or payment is recorded. Never store final approval.",
    schema:recordingDraftSaveSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lesson_recording_draft_discard",
    description:"Explicitly discard the exact current private recording checkpoint using its revision and a UUID request. Does not discard canonical attendance or notes. The draft revision remains monotonic.",
    schema:recordingDraftDiscardSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lichess_connect_handoff",
    description:"Return a secure browser URL to authorize Lichess study:read or study:write with OAuth PKCE. Optionally return to Account Settings or Training & Materials. No credentials enter MCP.",
    schema:z.object({
      mode:z.enum(["read","write"]).default("read"),
      returnTo:z.enum(["learning","account"]).default("learning"),
    }).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lichess_connection_disconnect",
    description:"Disconnect/revoke the teacher's Lichess token only with explicit approval. Report provider revocation failures and manual action truthfully.",
    schema:z.object({confirmed:z.literal(true)}).strict(),scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_student_skill_assessments_list",
    description:"Page through complete timestamped skill history for an owned student, including archived learners. The active schema determines the assessment scale (1–5 baseline or 1–10 candidate); converted grades retain original rating and recorded scale.",
    schema:z.object({studentId:uuid,limit:z.number().int().min(1).max(1000).default(1000),offset:z.number().int().min(0).max(1000000).default(0)}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_student_skill_assessments_record",
    description:"Append teacher-approved skill assessments atomically using the active schema rating range, optionally backdated to an explicit coach-local assessedOn date (YYYY-MM-DD; not future). Supply the same idempotencyKey UUID on retries; replays retain the original date.",
    schema:z.object({studentId:uuid,ratings:z.array(z.object({
      dimensionId:uuid,rating:z.number().int().min(1).max(skillAssessmentMax()),note:z.string().max(2000).optional(),
    }).strict()).min(1).max(20),assessedOn:z.string().date().optional(),idempotencyKey:uuid.optional(),confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name: "ccp_students_roster",
    description: "Page through active learners by default or explicitly include archived learners. Optional query matches names and aliases, as in the website directory. Omit workplaceId or use null for the global identity catalogue; use context for the teacher’s selected roster or supply an owned workplace UUID. Learning homework uses this roster for learner discovery only; materials and assignments of an identified learner stay teacher-owned. Current members use the workplace’s local date; archived pupils qualify only through a started, noncancelled membership period there. Private notes and guardian contacts are excluded.",
    schema: z.object({query:z.string().trim().max(80).optional(),workplaceId:studentRosterWorkplaceFilter,
      includeArchived:z.boolean().default(false),archivedOnly:z.boolean().default(false),
      offset:z.number().int().min(0).max(100000).default(0),limit:z.number().int().min(1).max(100).default(50)}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_students_workplaces",
    description:"List one owned student's current and future workplace enrollment periods, prior recorded memberships and source workplace attribution of imported historical attendance. Historical without current enrollment is informational; do not infer membership or calendar sessions.",
    schema:studentWorkplacesSchema,scope:"coach:read",readOnly:true,
  },
  {
    name: "ccp_students_profile",
    description: "Read an identified student's profile. Private teacher notes and family/contact fields are excluded unless includePrivate=true AND confirmed=true. Avoid exposing children's information unnecessarily.",
    schema:z.object({studentId:uuid,includePrivate:z.boolean().default(false),confirmed:z.literal(true).optional()}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_students_chess_history",
    description:"Read teacher-entered 1-10 strength, goals, handles and provider/time-control rating changes; timestamps and old/new values are recorded, but no provider verification is implied.",
    schema:z.object({studentId:uuid,
      offset:z.number().int().min(0).max(100000).default(0),
      limit:z.number().int().min(1).max(100).default(50)}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_students_delete_impact",
    description:"Read owner-scoped teaching, roster, material, progress and credit dependencies before permanent deletion. Prefer archive for historical students.",
    schema:z.object({studentId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_students_delete",
    description:"Permanently remove an unlinked student profile only with the reviewed revision and explicit teacher confirmation. Historical linked records block this action; archive instead.",
    schema:z.object({studentId:uuid,expectedUpdatedAt:instant,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name: "ccp_students_archive_preview",
    description: "Read the teacher-owned student's archival blockers (recurring slots, future private/group lessons, current group memberships) before requesting archival. No private notes or contacts are exposed.",
    schema:z.object({studentId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name: "ccp_students_profile_edit",
    description: "Edit one student's chess handles, aliases, strength (1-10), teacher-entered ratings, private notes and birthdate. The candidate strengthMode manual/auto selects the effective grade without replacing the retained manual strength. Set changes.fideId to a validated ID or null to unlink; unlinking keeps immutable observations. Archiving/reactivation requires the separate reviewed ccp_students_lifecycle_preview and ccp_students_lifecycle_commit; this general profile tool cannot change lifecycle state. Reload after conflicts; never blindly retry.",
    schema:z.object({studentId:uuid,expectedUpdatedAt:instant,changes:studentUpdateSchema,
      confirmed:z.literal(true)}).strict().refine(v=>Object.keys(v.changes).length>0,"Changes required"),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_students_lifecycle_preview",
    description:"Preview an exact owned learner's current, future and previous workplace periods, recurring/future-session blockers and all remaining prepaid credits with funding/expiry. Required before archive or reactivation, never assume an old workplace is active.",
    schema:lifecyclePreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_students_lifecycle_commit",
    description:"Teacher-confirmed, idempotent atomic archive or reactivation with a stable student ID and exact expectedUpdatedAt from preview. Archiving closes current membership periods, cancels future periods and holds credits without refunds, but blocks unresolved groups, slots and future lessons. Reactivation creates ONLY explicitly selected previously verified workplace periods, never guesses lesson or credit activity.",
    schema:lifecycleCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name: "ccp_students_search",
    description: "Search only your teacher-owned students. If NEEDS_RESOLUTION is returned ask the teacher which ID they mean before writing.",
    // Unlike ID-directed search inputs, an empty query means an owner-scoped
    // roster browse. The website's students.search permits this too.
    schema: z.object({ query: z.string().trim().max(80).default("") }).strict(),
    scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_groups_list",
    description: "List teacher-owned class groups and their workplace IDs.",
    schema: z.object({}).strict(), scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_groups_members",
    description: "Read exact dated group memberships as of a workplace-local civil date; optionally include ended and cancelled intervals. For lessons use the frozen participant roster.",
    schema: groupMembershipReadSchema, scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_sessions_list",
    description: "Find sessions, their revision/topic and sessionTimeZone for displaying starts_at without changing the stored instant. An explicit owned workplace filters discovery before the limit; null or omitted workplaceId leaves All. Exact session IDs and frozen rosters are unaffected. Omit query for recent sessions; ambiguity returns NEEDS_RESOLUTION.",
    schema: z.object({
      query: searchText.optional(), workplaceId: uuid.nullable().optional(),
    }).strict(), scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_sessions_participants",
    description: "List a session's frozen participant roster and student IDs, even after group membership changes.",
    schema: sessionId, scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_attendance_preview",
    description: "Read current attendance of each frozen participant, including nullable updated_at revision (null if unmarked). For each student, obtain explicit confirmation before calling attendance_record; this is not a bulk-write tool.",
    schema: sessionId, scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_attendance_record",
    description: "Confirm one observed attendance decision or clear using the exact session and participant revisions, actual participation facts and provenance. Explicit notifyFamily:true on teacher_cancelled queues a single approved contact notice, without private notes or reasons.",
    schema:canonicalAttendanceSetSchema.safeExtend({sessionId:uuid}).strict(),scope:"coach:write",readOnly:false,
  },
  {
    name: "ccp_attendance_bulk_record",
    description: "Atomically mark or correct 1–50 frozen participants without completing the session. Preview attendance first; supply each learner's exact updated_at (null if unmarked), one UUID key for the entire batch and explicit decisions. All changes roll back on a stale/missing participant; retry with the same key and arguments.",
    schema: attendanceBulkRecordSchema,
    scope: "coach:write", readOnly: false,
  },
  {
    name: "ccp_sessions_note_update",
    description: "Set a confirmed shared lesson topic/note on an identified session with an expected revision from sessions_list. Rejects stale edits; retry using the original idempotencyKey and arguments.",
    schema: z.object({
      sessionId: uuid, lessonNote: z.string().max(10000),
      expectedUpdatedAt: z.string().datetime({ offset: true }),
      idempotencyKey: uuid,confirmed:z.literal(true),
    }).strict(), scope: "coach:write", readOnly: false,
  },
  {
    name:"ccp_chess_categories_create",
    description:"Create a teacher-owned chess skill category. Confirm its label before adding to progress history.",
    schema:z.object({name:categoryName,description:z.string().max(500).optional(),
      sortOrder:z.number().int().min(0).max(10000).optional(),confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_chess_categories_update",
    description:"Rename, describe or reorder an existing chess skill category without rewriting observations. Explicit confirmation required.",
    schema:z.object({categoryId:chessUuid,name:categoryName.optional(),
      description:z.string().max(500).optional(),
      sortOrder:z.number().int().min(0).max(10000).optional(),
      confirmed:z.literal(true)}).strict().refine(a=>a.name!==undefined||a.description!==undefined||
      a.sortOrder!==undefined,"Provide a change"),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_material_links_unlink_impact",
    description:"Preview removal of one canonical material association; learning material and attested evidence remain intact.",
    schema:z.object({linkId:chessUuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_material_links_unlink",
    description:"Remove one current material/student or material/session association with expected revision and explicit approval. History is preserved.",
    schema:materialLinkUnlinkInput,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_chess_categories_delete_impact",
    description:"Preview whether a teacher-owned chess skill category has historical observations. Used before a confirmed deletion.",
    schema:z.object({categoryId:chessUuid}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_chess_categories_delete",
    description:"Delete only an unused teacher-owned chess skill category after explicit confirmation. Never erase recorded chess observations.",
    schema:z.object({categoryId:chessUuid,confirmed:z.literal(true)}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_chess_observations_update",
    description:"Correct a teacher-owned existing chess observation, skill category or observation date. Do not silently alter confirmed history; teacher approval required.",
    schema:z.object({observationId:chessUuid,observation:observationText.optional(),
      categoryId:chessUuid.optional(),observedAt:observedAt.optional(),
      confirmed:z.literal(true)}).strict().refine(a=>a.observation!==undefined||
      a.categoryId!==undefined||a.observedAt!==undefined,"Provide a correction"),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_material_links_update",
    description:"Reassign one identified student/session material link to another canonical typed material; revision check and confirmation required. Edit content via learning_materials_update.",
    schema:materialLinkUpdateInput,scope:"coach:write",readOnly:false,
  },
  {
    name: "ccp_chess_categories_list",
    description: "Read configurable teacher-owned chess skills. Select stable category IDs before proposing an observation.",
    schema: z.object({}).strict(), scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_chess_observations_list",
    description: "Read student chess observation history including source and verification. Never treat agent suggestions as approved.",
    schema: z.object({studentId:chessUuid,sessionId:chessUuid.optional()}).strict(),
    scope: "coach:read", readOnly: true,
  },
  {
    name: "ccp_chess_observations_propose",
    description: "PROPOSE an unverified AI-authored observation for one identified student. This never approves or overrides teacher assessments.",
    schema: observationInput, scope: "coach:write", readOnly: false,
  },
  {
    name:"ccp_materials_history_list",
    description:"List **explicitly recorded** study/material stages for a teacher-owned student, workplace or session. To reproduce Coaching’s selected-workplace history, pass its explicit workplaceId; omit it for All with a student or session ID. The teacher-global catalog is not this ledger. Stages distinguish assigned, actually taught, and teacher-attested completed; mere study links are never counted. Workplace results deduplicate sessions in page summary.",
    schema:materialsHistoryFilter,
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_materials_aggregate",
    description:"For material preview set usage=true with materialId and optionally workplaceId. Usage counts distinct students taught or completed, groups lessons by session and pages learners by offset and limit. Otherwise summarize the entire filtered student/workplace/session material evidence ledger (not merely the current page). Counts assigned/taught/completed separately and deduplicates group sessions. Explicit teacher evidence only, not inferred mastery; up to 5000 claims.",
    schema:materialsAggregateFilter,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_material_defaults_list",
    description:"Read teacher-owned default Lichess studies for one workplace and optional group, including versioned change history. Defaults do not imply taught or completed.",
    schema:z.object({workplaceId:uuid,groupId:uuid.optional(),
      includeArchived:z.boolean().default(false)}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_material_default_create",
    description:"Attach one explicitly confirmed official Lichess study/chapter default to a workplace or group. Idempotent request ID and owner validation; does not claim any student learned it.",
    schema:defaultCreateSchema.omit({operation:true}),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_material_default_update",
    description:"Correct a study default label/link/notes with latest revision and explicit confirmation, retaining the prior values in the audit trail.",
    schema:defaultUpdateToolSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_material_default_archive",
    description:"Archive a study default with revision and confirmation, retaining historical audits and teaching evidence.",
    schema:defaultArchiveSchema.omit({operation:true}),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_materials_history_record",
    description:"After explicit teacher confirmation, append an assigned/taught/completed claim for a canonical typed material ID and identified learner, optionally tied to workplace/session. requestId makes repeats idempotent; a model must never infer completed from merely opening a study.",
    schema:materialsHistoryRecord,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_materials_history_void",
    description:"Correct mistaken teaching/learning evidence. Requires exact updatedAt revision, reason and explicit confirmation. Retains original claim in the audit trail; does not silently delete history.",
    schema:materialsHistoryVoid,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_materials_lesson_use_preview",
    description:"Read-only preview for using a known OR newly created typed chess material in an EXISTING COMPLETED lesson. Validates session date, exact frozen participant IDs, documented attendance and explicitly attested assigned/taught/completed stage per chosen learner. Returns a safe proposed commit and current revision; no writes or inferred mastery. Use lesson capture tools first if the session does not yet exist.",
    schema:materialInLessonPreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_materials_lesson_use_commit",
    description:"After reviewing ccp_materials_lesson_use_preview and confirming exact session, material and selected learners, atomically create/reuse the typed material, link it to the completed session and record individual teacher-attested evidence with a single retry-safe UUID. The server enforces revisions, presence, ownership and rollback; neither a link nor taught status proves mastery.",
    schema:materialInLessonCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_material_links_list",
    description:"List canonical typed material associations for one teacher-owned student or lesson, including catalog title and source URL.",
    schema:materialLinkListInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_material_links_create",
    description:"Attach an existing typed learning material to a student or coaching session, with explicit approval and an idempotent request UUID. Does not imply mastery.",
    schema:materialLinkCreateInput,scope:"coach:write",readOnly:false,
  },
  // All new writes are routed through the single transactional teacher-owned SQL
  // operation. The receipt is replay-safe and contains only IDs and audit metadata.
  {
    name: "ccp_workplaces_create",
    description: "Create a teacher-owned workplace. Confirm its name, IANA time zone, currency and optional whole-hour make-up notice override (null inherits the teacher default).",
    schema: z.object({name:shortName, timezone:z.string().min(1).max(80),
      currency:currency.default("USD"),locale:locale.default("en"),
      policy:resourcePolicy.default({}),cancellationWindowHours:workplaceCancellationWindowInput.optional(),...mutation}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_workplaces_update",
    description:"Edit an identified workplace using its latest revision from workplaces_list. Set cancellationWindowHours to whole hours (including 0) or null to inherit. Cancellation applies to new student cancellations only and does not set invoice policy. Operational type, owned contact ID, and coaching notes are independently editable. Use null to clear type/contact. No silent overwrite.",
    schema:z.object({workplaceId:uuid,name:shortName.optional(),timezone:z.string().min(1).max(80).optional(),
      currency:currency.optional(),locale:locale.optional(),policy:resourcePolicy.optional(),
      cancellationWindowHours:workplaceCancellationWindowInput.optional(),...workplaceOperationalFields,...revision}).strict()
      .refine(v => v.name!==undefined || v.timezone!==undefined || v.currency!==undefined ||
        v.locale!==undefined || v.policy!==undefined || v.cancellationWindowHours!==undefined || v.operationalType!==undefined || v.coachingContactId!==undefined || v.coachingNotes!==undefined,"At least one change is required"),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_students_create",
    description:"Create a basic teacher-owned learner with name and optional level. For an optional independent contact, birthdate, notes, or direct archiving use the full student create tool.",
    schema:z.object({name:shortName,level:z.string().trim().max(120).nullable().optional(),...mutation}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_students_create_full",
    description:"Create an active or already archived teacher-owned learner with optional independent contact, birthdate, level and private notes in ONE atomic website/MCP transaction. The name is the only required learner detail; omit optional fields to create a minimal record and enrich it later. Reuse the same idempotency key for an identical retry; never infer workplace enrollment from a directory filter. A contact grants neither portal access nor billing authority. archived=true never consumes active quota. Requires an idempotency key and approval; output redacts private notes and contact details.",
    schema:studentCreateSchema.extend({
      idempotencyKey:uuid,confirmed:z.literal(true),
    }).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_students_update",
    description:"Edit a specific student ID, never an ambiguous name. Requires revision from students_search.",
    schema:z.object({studentId:uuid,name:shortName.optional(),
      level:z.string().trim().max(120).nullable().optional(),...revision}).strict()
      .refine(v=>v.name!==undefined||v.level!==undefined,"At least one change is required"),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_workplaces_enroll",
    description:"Enroll a stable student ID in a stable teacher-owned workplace ID. Never guess a workplace from a student name or historical attendance; when missing, list valid workplaces and ask teacher to choose. Single-member operation; do not imply group membership, portal access or billing authority.",
    schema:workplaceMembershipJoinSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_workplaces_unenroll_preview",
    description:"Preview ending the exact owned dated workplace membership. Returns membership revision, exact dependent group closure plan, future lesson/slot blockers, historical-preserving end date and the explicit hold-only credit policy. Read the preview before confirming an end.",
    schema:z.object({workplaceId:uuid,studentId:uuid}).strict(),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_workplaces_unenroll",
    description:"After preview, confirm the exact workplace membership revision and all affectedGroupMemberships as groupReviews, in the returned order, plus a reason and retry key. Resolve future lessons and recurring slots first. End or cancel dependent memberships atomically; retain history and credits. No refund or transfer.",
    schema:workplaceMembershipEndSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_workplaces_enrollments",
    description:"List nonarchived students’ current dated enrollments in one owned workplace, by its local day. Returns display name, stable IDs and period bounds only, sorted by name then student ID. Use the paged Students roster for very large rosters.",
    schema:z.object({workplaceId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_groups_create",
    description:"Create a class group inside one identified authorized workplace.",
    schema:z.object({workplaceId:uuid,name:shortName,...mutation}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_groups_update",
    description:"Rename an identified group within its workplace, with revision and retry key.",
    schema:z.object({groupId:uuid,workplaceId:uuid,name:shortName,...revision}).strict(),
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_groups_enroll",
    description:"Join an identified learner to a group for an explicitly confirmed inclusive date interval within a verified workplace enrollment. Never creates or backdates a workplace membership.",
    schema:groupMembershipJoinSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_groups_unenroll",
    description:"End the exact membership with expected revision, inclusive last day and reason, or cancel an unstarted interval. Resolve affected booked lessons first; historical frozen rosters remain unchanged.",
    schema:groupMembershipCloseSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_schedule_day_preview",
    description:"Review one teacher-owned workplace-local calendar date for 1–50 explicit active student IDs. Check every venue-date enrollment and exact canonical actual or projected booking, including its complete roster. Review existingBooking and its calendar link; never create an ad-hoc duplicate. No writes or silent enrollment.",
    schema:scheduleDayPreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_students_resolve",
    description:"Resolve up to 100 exact teacher-owned student full names and registered Unicode aliases to stable IDs. Active-only by default; includeArchived=true explicitly checks archived identities for clarification, without reactivation. Return ambiguity candidates or missing-name issues without guessing, fuzzy search or private contacts. Optional outputLocale (en/he/ru) adds human-facing displayMessage without changing canonical codes, diagnostics or IDs. Read-only.",
    schema:studentNamesResolveSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lessons_capture_commit_with_chapter",
    description:"After a read-only reviewed lesson-capture preview with an exact authorized study/chapter, atomically create ONE multi-student session and its assigned chapter evidence inside the SAME SQL transaction. Confirm stable roster, source verified timestamp and roster hash; use two distinct UUID receipts and confirmed=true. Never infer attendance, lesson completion or mastery; failed chapter writes roll back the lesson.",
    schema:atomicLessonChapterCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lessons_completed_archived_recovery_preview",
    description:"Read-only review of an explicitly attended lesson completed today after archival, with exact owned IDs, verified venue, offset time and one present/late/excused decision per learner. Supports one returning learner or a mixed roster, not a historical backfill. Review the returned database calendar, exact roster and capacity before separate confirmation.",
    schema:completedArchivedRecoveryPreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lessons_completed_archived_recovery_commit",
    description:"After exact preview and explicit teacher approval, atomically reactivate only reviewed learners and record one completed same-day lesson with individually attested attendance. Requires the returned calendar/revisions, reason and one request ID. No material, notification, portal or finance action.",
    schema:completedArchivedRecoveryCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lessons_archived_recovery_preview",
    description:"For a new future lesson with an archived learner, review exact stable student IDs (1–50), explicitly chosen historically verified workplace, schedule, current lifecycle revisions, aggregate advisory quota and retained credit notices without funding claims. Read-only; resolve names first, then ask the coach whether to reactivate and create the lesson. Never use this for a historical correction.",
    schema:archivedLessonRecoveryPreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lessons_archived_recovery_commit",
    description:"Only AFTER explicit coach approval, atomically reactivate precisely the reviewed archived student IDs at one verified historical workplace AND create a new future 1:1 or ad-hoc lesson with frozen attendance-unmarked roster. Recheck expectedUpdatedAt, capacity, tenant, enrollment and schedule in SQL; all changes roll back together, retries are idempotent. Requires reason, confirmed=true and request UUID. No automatic group/credit/financial changes.",
    schema:archivedLessonRecoveryCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lessons_capture_preview",
    description:"Read-only exact names/aliases preview for 1–50 learners. If ambiguous, ask the teacher to choose a returned owned ID and submit studentChoices (zero-based name index + studentId). Never choose by archive status. Omitted workplace inherits selection; null requires unambiguous independent resolution. Supply explicit offset start+duration or localDate to review an exact existing canonical booking. Do not create a duplicate; review and materialize the exact projected recurrence separately. No writes, attendance or mastery inference. Exact archived selections offer no-write Keep archived, Choose another learner and Review history via ccp_learner_evidence_get. Reactivation requires a separate exact scheduled or completed recovery preview and explicit approval; active learners use ccp_sessions_create or ccp_sessions_ad_hoc_create.",
    schema:lessonCapturePreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_lessons_capture_completed",
    description:"After ccp_lessons_capture_preview resolves the exact enrolled learner IDs, workplace and time, record a COMPLETED group lesson with one explicit attendance decision and independent note for each frozen learner. Backend creates the session AND completes attendance in one owner-scoped SQL transaction, counts teacher minutes once, rejects ambiguities and retries safely. Teacher confirmation and request UUID are mandatory. No material mastery inferred. To SCHEDULE without attendance, use ccp_sessions_ad_hoc_create instead.",
    schema:completedGroupCaptureSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_occurrence_combination_preview",description:"Review two to ten exact scheduled, unstarted compatible bookings with revisions, chosen anchor and title. Same teacher, workplace, civil date, duration and location; only one group host (if any), no notes, attendance, linked evidence, financial terms or outbox. Shows effective roster, guests, source dispositions and no posting. No writes.",schema:combinationPreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_occurrence_combination_commit",description:"Confirm a reviewed booking combination with exact preview hash, original booking revisions, anchor, title, reason and request UUID. One active lesson, other originals become immutable superseded bookings (not cancellations); no attendance, notifications, charges or automatic transfer of terms.",schema:combinationCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_occurrence_inspect",description:"Read exact owned session roster, guest origins and effective original-date group membership, or a projected recurring group by series and slot revision. No writes.",schema:occurrenceInspectSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_occurrence_guest_compensation_review",description:"Confirm an explicit reviewed inclusion or exclusion of guests in the instructor per-attendee compensation component for this occurrence. Fixed terms are unchanged. Exact session revision and reason required; existing posted evidence blocks changes.",schema:guestCompensationReviewSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_group_roster_preview",description:"Read the exact dated group roster and membership pins before creating or overriding a single occurrence. No writes.",schema:groupRosterPreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_occurrence_create",description:"Confirm one lesson with selected learner IDs. Group context requires dated preview digest and explicit guest IDs. No membership, attendance or financial posting.",schema:occurrenceCreateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_occurrence_materialize",description:"Confirm one not-yet-materialized recurring group occurrence with reviewed dated roster and explicit guests. Never change the recurrence template or later lessons.",schema:occurrenceMaterializeSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_occurrence_roster_correct",description:"Confirm a revision-checked occurrence roster correction; explicit added guests, full desired roster and reason. Existing evidence and financial locks apply.",schema:occurrenceCorrectSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_sessions_ad_hoc_create",
    description:"Schedule a single one-off lesson for 2–50 already enrolled students without a permanent class. Freeze roster and unmarked attendance atomically. Confirm approved participants and time.",
    schema:adHocSessionCreateSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_sessions_details",
    description:"Read one identified lesson, including its current revision, saved session timezone (or workplace/UTC fallback), and frozen roster.",
    schema:sessionId,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_sessions_create",
    description:"Confirm one native lesson with exact scope, title, instant, typed location and duration resolution. Null workplaceId means implicit personal private coaching only; an initial personal membership is atomic. Named workplaces require existing enrollment. Notes are saved atomically.",
    schema:successorCommands["session.create"].schema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_sessions_edit",
    description:"Confirm a native lesson observation or note correction. Include the reviewed session and attendance revisions, explicit actual provenance and complete frozen roster when closing.",
    schema:successorCommands["lesson.observe"].schema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_sessions_complete",
    description:"Atomically complete one lesson with every frozen learner\u0027s explicit attendance and current revisions. Omit optional lessonNote to preserve the existing note; providing it intentionally REPLACES the session\u0027s shared note. Participant notes live separately. No material mastery inferred.",
    schema:lessonCompletionSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_sessions_reschedule",
    description:"Confirm a future session reschedule with reviewed exact local wall time, UTC offset, revision, location, duration and reason.",
    schema:successorCommands["session.reschedule"].schema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_sessions_roster_preview",
    description:"Read the exact frozen roster and revision of one owned session. Optional dailyWorkplaceId (null means All) checks current selection and a scheduled lesson that has ended, returning recorded attendance and revisions for explicit review. Omit it for the original roster view. Neither mode mutates.",
    schema:dailyCloseRosterInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_sessions_roster_correct",
    description:"Confirm one revision-checked correction to a session's FROZEN historical roster, not group membership. Provide all desired owned student IDs, reason and idempotency key. Additions require verified original-date membership. Removed attendance and roster pins remain in immutable history; linked materials, used make-ups and posted financial decisions block unsafe changes. Added historical learners need separate terms review.",
    schema:rosterCorrectionSchema,
    scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_sessions_roster_revisions_list",
    description:"Read append-only historical roster corrections, redacting removed attendance notes unless includePrivate=true and confirmed=true.",
    schema:z.object({sessionId:uuid,includePrivate:z.boolean().default(false),
      confirmed:z.literal(true).optional()}).strict()
      .refine(v=>!v.includePrivate||v.confirmed===true,"Private attendance notes require explicit confirmation"),
    scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_sessions_cancel",
    description:"Confirm cancellation with the complete reviewed frozen roster and explicit non-attending decisions. Never overwrite observed attendance implicitly.",
    schema:successorCommands["lesson.observe"].schema,scope:"coach:write",readOnly:false,
  },

  {
    name:"ccp_learning_materials_list",
    description:"Search/list teacher-owned chess learning materials by type and title; games, puzzles, drills and studies share a catalog but have different typed details.",
    schema:materialCatalogFilterSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_learning_materials_get",
    description:"Fetch one specific teacher-owned typed chess learning material and its details. A link alone is not proof of teaching.",
    schema:z.object({materialId:uuid}).strict(),scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_learning_materials_create",
    description:"Create a typed game, puzzle, drill, study chapter or HTTPS link. For games, GigaChess checks all PGN mainline and variation moves against their starting FEN; invalid moves are refused. Do not infer player identity, mastery or lesson attendance. Require an idempotency UUID.",
    schema:materialCatalogCreateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_learning_materials_update",
    description:"Correct a teacher-owned typed chess material using the shared atomic root/subtype service, with GigaChess legality validation for revised game PGN mainlines and variations. Same kind, current revision, explicit confirmation and idempotency UUID required.",
    schema:materialCatalogUpdateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_learning_material_relations_list",
    description:"List typed source-game, derived and prerequisite material relationships. A relationship is not evidence of teaching or mastery.",
    schema:materialRelationListSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_learning_material_relation_change",
    description:"Link/unlink two authorized typed chess materials. Require source revision, explicit confirmation and an idempotency request ID; source-game puzzle extraction requires puzzle → game.",
    schema:materialRelationSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_learning_material_archive_preview",
    description:"Inspect a material's revision, linked homework and relations before attempting a history-preserving library archive.",
    schema:materialArchivePreviewSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_learning_material_lifecycle_change",
    description:"Archive or restore a teacher-owned learning material from active search without erasing history. Requires current revision, request UUID and explicit confirmation; linked materials cannot be archived.",
    schema:materialLifecycleSchema,scope:"coach:write",readOnly:false,
  },

  {
    name:"ccp_training_assignments_list",
    description:"List a teacher's student-specific chess homework, linked materials, documented attempts and reviews. A completed item is not a verified skill assessment.",
    schema:assignmentListSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_training_assignments_create",
    description:"Assign one existing game/puzzle/drill/study material to 1-100 active students, with independent assignment IDs. Explicit confirmation and retry-safe request UUID required.",
    schema:assignmentCreateSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_training_attempt_record",
    description:"Record instructor-entered homework attempt/completion evidence without claiming mastery; explicit confirmed idempotent write.",
    schema:assignmentAttemptSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_training_review_record",
    description:"Record separate teacher feedback on one homework assignment or attempt; does not alter a teacher-verified student skill grade.",
    schema:assignmentReviewSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_training_plans_list",
    description:"Read a teacher-owned student's explicit training plans, goals and statuses with no inferred skill mastery; paginated and archived-aware.",
    schema:trainingPlanListSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_training_plans_get",
    description:"Get one training plan with immutable revision snapshots and manually evidenced goal decisions.",
    schema:trainingPlanGetSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_training_plans_commit",
    description:"Create or revision-guard edit a training plan and independent chess goals, requiring teacher confirmation and an idempotency UUID. Achieved goals require explicit coach-written evidence; no inference from homework.",
    schema:trainingPlanCommitSchema,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_daily_homework_focus_get",
    description:"Read one exact assignment from the Daily homework queue using its assignmentId and the queue's dueThrough date. Requires active All workplaces context. Only current actionable evidence for an owned active learner is returned: material, due date, current review status and learner display name. Never includes notes, feedback, other assignments or writes.",
    schema:dailyHomeworkFocusInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_daily_lesson_complete_with_materials_preview",
    description:"Review closing one exact ended lesson with every frozen learner's attendance and up to ten distinct owned materials. Each material has explicitly taught present/late learners and an optional individual note. Pins current content revisions. No writes.",
    schema:multiMaterialPreviewInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_daily_lesson_complete_with_materials_commit",
    description:"After explicit coach confirmation, submit the exact multiple-material preview payload unchanged with confirmed=true and requestId. One atomic completion records attendance, instructor evidence, pinned material links and per-learner teaching observations; no inferred mastery. Retry identical request ID safely.",
    schema:multiMaterialCommitInput,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_daily_lesson_complete_with_material_preview",
    description:"Review closing the exact ended scheduled Daily lesson with the complete frozen roster, separately entered participant and optional shared notes, and independent optional instructor service evidence and one existing owned catalog material whose exact content revision was taught only to explicitly selected present or late learners. First read the exact Daily roster with ccp_sessions_roster_preview and keep its workplace, session and individual revisions unchanged while supplying the proposed decisions. This read changes nothing.",
    schema:dailyCombinedPreviewInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_daily_lesson_complete_with_material_commit",
    description:"Only after the coach explicitly confirms the exact combined preview, send its proposed payload unchanged, confirmed=true and a fresh request ID. Atomically close the lesson, record reviewed instructor service and pin the exact confirmed content revision as taught only to the chosen learners. Retry the same request ID with identical content; if context or revisions changed, get a new review. No inferred mastery or external calls.",
    schema:dailyCombinedCommitInput,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_lesson_preparation_get",
    description:"Read one upcoming exact canonical lesson from the active workplace or All. Uses only its frozen roster for bounded recorded material coverage, verified observations at that venue, teacher-wide assignment counts, and current planned/in-progress goal counts on active teacher-wide plans. Goals are not venue evidence. Shows unavailable, unrecorded and truncated evidence separately. When the workspace candidate is enabled, returns pending and acknowledged handover counts only; use ccp_lesson_handover_read with explicit private confirmation to read the original note. No goal text, participant notes, inferred proficiency, or writes.",
    schema:dailyLessonPreparationInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_private_learner_report_review",
    description:"Read-only approval review of one exact owned learner, workplace, inclusive local dates and output language. Show the sanitized candidate and ask for explicit consent to save it privately before using ccp_private_learner_report_save. The review digest binds underlying evidence; this does not save, publish, grant access or notify anyone.",
    schema:privateLearnerReportReviewInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_private_learner_report_save",
    description:"Only after the teacher explicitly approves the exact private report review: supply the same learner, workplace, dates, language, digest, confirmed:true and a fresh UUID requestId. For uncertain delivery retry exactly the same request; stale evidence requires a fresh review and approval. Creates one private immutable report only, never a recipient, notification, charge, or share.",
    schema:privateLearnerReportSaveInput,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_private_learner_reports_list",
    description:"Read the 30 newest private sealed reports for one exact owned learner. Reports list includes status and owned workplace; if truncated, older entries are not shown. Does not publish or return notes, provenance, family data or permissions.",
    schema:privateLearnerReportListInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_private_learner_report_get",
    description:"Reopen one exact previously saved private report by learner ID and publication ID. Returns the original sanitized facts and revision, not a live recomputation, source identifiers or audience. No writes or sharing.",
    schema:privateLearnerReportGetInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_private_learner_report_audience_list",
    description:"List potential existing issued portal grants for one exact owned saved learner report, and separately page its previous audience approvals for inspection or withdrawal. A choice is not access. No token, link, message, or write.",
    schema:reportAudienceListInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_private_learner_report_audience_review",
    description:"Read-only review of one explicitly selected existing issued portal grant against an exact owned saved learner report. Show the exact recipient, learner, workplace, expiry and previously saved report before asking the teacher for explicit approval. You must never select a recipient solely by relationship, payment or an ambiguous name.",
    schema:reportAudienceReviewInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_private_learner_report_audience_approve",
    description:"Only after explicit teacher consent for the exact reviewed report and recipient, submit the same student, report, portal grant and review digest with confirmed:true and a fresh request UUID. Retry uncertain delivery with identical values. This allows the selected existing portal grant to read that saved report; it never issues a link or sends communication.",
    schema:reportAudienceApproveInput,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_private_learner_report_audience_revoke",
    description:"Only after the teacher explicitly confirms withdrawal, revoke one exact previously approved report audience by learner, publication, portal grant and approval ID. This is one-way; repeating it returns the same revocation time. Keeps the teacher's original saved report and does not revoke other portal capabilities or send communication.",
    schema:reportAudienceWithdrawInput,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_private_learner_report_replacement_choices",
    description:"Read possible previously saved newer private reports for the same owned learner and workplace. A result is not approval or access; the exact replacement needs independent review. Returns no recipients, links, or writes.",
    schema:reportLifecycleChoicesInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_private_learner_report_lifecycle_review",
    description:"Read-only exact review of revoking one saved report (replacementId:null) or marking it replaced by a specific newer private report for the same learner and workplace. Show both applicable sealed artifacts and the number of prior approvals not individually withdrawn. Ask the teacher for explicit confirmation. No notification, change, link or transfer of access.",
    schema:reportLifecycleReviewInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_private_learner_report_revoke_or_supersede",
    description:"After explicit teacher confirmation for the exact reviewed decision, resend identical learner, publication, replacement (null for revocation), digest, confirmed:true and a fresh UUID. Retry uncertain delivery with the same values. Ends guest access to the whole old report, leaves it readable privately, and never transfers access or sends a message.",
    schema:reportLifecycleCommitInput,scope:"coach:write",readOnly:false,
  },
  {
    name:"ccp_learner_report_preview",
    description:"Review a teacher-only, read-only candidate for one owned learner and one explicit owned workplace, with inclusive local dates and output language. Sources are completed sessions with frozen membership and the selected learner’s recorded attendance only. Unrecorded attendance stays unknown; sessions without a recorded local date are excluded. No private notes, other learners, payments, publishing, recipients, or permissions.",
    schema:learnerReportPreviewInput,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_learner_evidence_get",
    description:"Read recent completed lessons with frozen participation and exact attendance, separately from dated historical imports and aggregate-only source counts for one owned active or archived student ID. This is a bounded, read-only sample with separate totals and recorded workplace provenance. Unknown stays unknown; no notes, synthetic sessions, hours, mastery or enrollment inference.",
    schema:learnerEvidenceSchema,scope:"coach:read",readOnly:true,
  },
  {
    name:"ccp_coach_briefing_get",
    description:"Prepare a fact-based teacher-owned student briefing: recent lesson history, explicitly attested material, assigned homework, coach reviews and approved chess observations within the requested teacher-local dates. Each item has stored source IDs, with unknowns marked. No AI-inferred mastery.",
    schema:coachBriefingSchema,scope:"coach:read",readOnly:true,
  },
] as const;

// OAuth permission is a real operation contract. The readOnly annotation is
// only a side-effect hint: external vision/rating previews legitimately use a
// coach:read grant while being annotated non-read-only due to outbound calls.
// Conflating the two previously hid those tools from read-only tools/list.
const candidateTools=new Set<string>(["ccp_occurrence_combination_preview","ccp_occurrence_combination_commit","ccp_occurrence_inspect","ccp_occurrence_guest_compensation_review","ccp_group_roster_preview","ccp_occurrence_create","ccp_occurrence_materialize","ccp_occurrence_roster_correct","ccp_student_custom_ratings_read","ccp_student_custom_rating_source_create","ccp_student_custom_rating_record","ccp_lichess_study_import_preview","ccp_lichess_study_import_commit","ccp_lichess_snapshot_replay_info","ccp_lesson_handover_read","ccp_lesson_handover_save","ccp_lesson_handover_acknowledge","ccp_lesson_recording_draft_read","ccp_lesson_recording_draft_save","ccp_lesson_recording_draft_discard","ccp_daily_lesson_complete_with_materials_preview","ccp_daily_lesson_complete_with_materials_commit","ccp_student_journal_read","ccp_student_journal_write"]);
const availableCatalogue=catalogue.filter(t=>!candidateTools.has(t.name)||lichessImportAvailable());
export const toolScopeByName = new Map<string,string>(availableCatalogue.map(t => [t.name,t.scope]));

const destructiveTool = (name:string,readOnly:boolean) => !readOnly &&
  (/(?:^|_)(?:delete|void|revoke|rotate|cancel|unlink|reverse|clear|refund|split|correct)(?:_|$)/.test(name) ||
   ["ccp_recurring_occurrence_cancellation_commit","ccp_students_bulk_lifecycle_commit","ccp_learning_material_lifecycle_change",
    "ccp_billing_invoices_bulk"].includes(name));
const externalTool = (name:string) => [
  "ccp_student_ratings_refresh_preview","ccp_lichess_image_fen_propose",
  "ccp_lichess_puzzle_publish","ccp_lichess_chapter_replay_info","ccp_lichess_study_import_preview","ccp_events_email_invites",
  "ccp_billing_invoice_checkout","ccp_billing_invoice_checkout_cancel","ccp_billing_invoice_send",
  "ccp_billing_invoices_bulk","ccp_materials_chapters_sync",
  "ccp_import_spreadsheet_suggest",
].includes(name);

export const exposedTools = availableCatalogue.map(t => ({
  name: t.name, title: t.name,
  description: t.description,
  inputSchema: z.toJSONSchema(t.schema),
  annotations: {
    readOnlyHint: t.readOnly,
    destructiveHint: materialLibraryByName.get(t.name)?.annotations.destructiveHint ?? destructiveTool(t.name,t.readOnly),
    openWorldHint: externalTool(t.name),
    ...(materialLibraryByName.has(t.name)||(!t.readOnly&&(t.name.startsWith("ccp_coaching_")||["ccp_finance_obligation_approve","ccp_finance_payment_record","ccp_finance_allocation_record","ccp_finance_reversal_record"].includes(t.name)))?{idempotentHint:true}:{}),
  },
}));

export function validateCall(name: string, input: unknown) {
  const tool = availableCatalogue.find(t => t.name === name);
  if (!tool) return { error: { code: "NOT_FOUND", message: "Unknown tool" } };
  const parsed = tool.schema.safeParse(input);
  if (!parsed.success) return { error: {
    code: "VALIDATION_ERROR", message: "Invalid input",
    issues: parsed.error.issues.map(i => ({ path: i.path.join("."), message: i.message })),
  } };
  return { tool, args: parsed.data };
}

export async function runTool(db: SupabaseClient, teacherId: string,
  name: string, input: unknown, scopes: string[], clientId: string) {
  // Check the permission *before* parsing input or disclosing validation
  // details of an operation unavailable to this OAuth grant.
  const requiredScope=toolScopeByName.get(name);
  if (!requiredScope) return {error:{code:"NOT_FOUND",message:"Unknown tool"}};
  if (!scopes.includes(requiredScope))
    return { error: { code: "FORBIDDEN", message: "Insufficient OAuth scope" } };
  const parsed = validateCall(name, input);
  if ("error" in parsed) return materialLibraryByName.has(name)
    ? {error:{code:"INVALID_INPUT",message:"INVALID_INPUT"}} : {error:parsed.error};
  const { tool, args } = parsed;
  void tool;
  try {
    // Scoped SQL RPC uses the end-user's JWT and RLS, not the service role.
    // It checks expected revision and stores the receipt and domain write in the same transaction.
    const operations: Record<string,string> = {
      ccp_workplaces_create:"workplaces.create",ccp_workplaces_update:"workplaces.update",
      ccp_workplaces_enroll:"workplaces.enroll",
      ccp_students_create:"students.create",ccp_students_update:"students.update",
      ccp_groups_create:"groups.create",ccp_groups_update:"groups.update",
    };
    if (name in operations) {
      // A repeated student-create idempotency key must be able to replay
      // even after its first success used the last hosted slot. Capacity is
      // enforced atomically by the database trigger on all NEW inserts.
      const payload = args as Record<string,unknown>;
      if (payload.timezone !== undefined) {
        // The browser's canonical domain operation also rejects invalid IANA zones.
        const {assertTimezone} = await import("@/lib/server/coach-service");
        assertTimezone(payload.timezone as string);
      }
      const {data,error} = await db.rpc("agent_coaching_mutate",{
        p_operation:operations[name],
        p_payload:payload,
        p_expected_updated_at:payload.expectedUpdatedAt ?? null,
        p_idempotency_key:payload.idempotencyKey,
        p_client_id:clientId,
      });
      if (error) {
        const msg = error.message || "";
        const code = /CAPACITY_EXCEEDED|HOSTED_LIMIT_REACHED/.test(msg)?"CAPACITY_EXCEEDED":
          /FUTURE_COMMITMENTS/.test(msg)?"FUTURE_COMMITMENTS":
          (error.code==="23P01"||error.code==="23505"||/CONFLICT|23505|23P01/.test(msg))?"CONFLICT":
          /NOT_FOUND/.test(msg)?"NOT_FOUND":"VALIDATION_ERROR";
        return {error:{code,message:"Mutation rejected. Re-read the authorized record and verify IDs, revision, and schedule."}};
      }
      return {data};
    }
    switch (name) {
      case "ccp_material_library_collections_list":
      case "ccp_material_library_collection_get":
      case "ccp_material_library_collection_resolve":
      case "ccp_material_library_materials_list":
      case "ccp_material_library_memberships_list":
      case "ccp_material_library_templates_list":
      case "ccp_material_library_classification_suggest":
      case "ccp_material_library_export_page":
      case "ccp_material_library_collection_create":
      case "ccp_material_library_collection_rename":
      case "ccp_material_library_membership_add":
      case "ccp_material_library_membership_remove":
      case "ccp_material_library_collection_move_preview":
      case "ccp_material_library_collection_move_commit":
      case "ccp_material_library_collection_archive_preview":
      case "ccp_material_library_collection_archive_commit":
      case "ccp_material_library_collection_restore_preview":
      case "ccp_material_library_collection_restore_commit":
      case "ccp_material_library_restructure_preview":
      case "ccp_material_library_restructure_commit":
      case "ccp_material_library_template_preview":
      case "ccp_material_library_template_apply":
      case "ccp_material_library_import_preview":
      case "ccp_material_library_import_commit":
      {
        const result=await dispatchMaterialLibrary({db,teacherId,scopes},name,args);
        return result.ok?{data:result.data}:{error:result.error};
      }
      case "ccp_training_plans_list":
        return {data:await teacherTrainingPlansList(db,teacherId,args as Parameters<typeof teacherTrainingPlansList>[2])};
      case "ccp_training_plans_get":
        return {data:await teacherTrainingPlanGet(db,teacherId,(args as {planId:string}).planId)};
      case "ccp_training_plans_commit":
        return {data:await teacherTrainingPlanCommit(db,teacherId,args as Parameters<typeof teacherTrainingPlanCommit>[2])};
      case "ccp_daily_homework_focus_get":
        return {data:await teacherDailyHomeworkFocus(db,teacherId,args as z.infer<typeof dailyHomeworkFocusInput>)};
      case "ccp_daily_lesson_complete_with_materials_preview":
        return {data:await teacherMultiMaterialPreview(db,teacherId,args as z.input<typeof multiMaterialPreviewInput>)};
      case "ccp_daily_lesson_complete_with_materials_commit":
        return {data:await teacherMultiMaterialCommit(db,args as z.input<typeof multiMaterialCommitInput>)};
      case "ccp_daily_lesson_complete_with_material_preview":
        return {data:await teacherDailyCombinedPreview(db,teacherId,args as z.infer<typeof dailyCombinedPreviewInput>)};
      case "ccp_daily_lesson_complete_with_material_commit":
        return {data:await teacherDailyCombinedCommit(db,args as z.infer<typeof dailyCombinedCommitInput>)};
      case "ccp_lesson_preparation_get": {
        const {sessionId}=args as z.infer<typeof dailyLessonPreparationInput>;
        return {data:await teacherDailyLessonPreparation(db,teacherId,sessionId)};
      }
      case "ccp_private_learner_report_review":
        return {data:await reviewPrivateLearnerReport(db,args as z.infer<typeof privateLearnerReportReviewInput>)};
      case "ccp_private_learner_report_save":
        return {data:await savePrivateLearnerReport(db,args as z.infer<typeof privateLearnerReportSaveInput>)};
      case "ccp_private_learner_reports_list":
        return {data:await listPrivateLearnerReports(db,teacherId,args as z.infer<typeof privateLearnerReportListInput>)};
      case "ccp_private_learner_report_get":
        return {data:await getPrivateLearnerReport(db,teacherId,args as z.infer<typeof privateLearnerReportGetInput>)};
      case "ccp_private_learner_report_audience_list":
        return {data:await listReportAudience(db,teacherId,args as z.infer<typeof reportAudienceListInput>)};
      case "ccp_private_learner_report_audience_review":
        return {data:await reviewReportAudience(db,teacherId,args as z.infer<typeof reportAudienceReviewInput>)};
      case "ccp_private_learner_report_audience_approve":
        return {data:await approveReportAudience(db,teacherId,args as z.infer<typeof reportAudienceApproveInput>)};
      case "ccp_private_learner_report_audience_revoke":
        return {data:await withdrawReportAudience(db,teacherId,args as z.infer<typeof reportAudienceWithdrawInput>)};
      case "ccp_private_learner_report_replacement_choices":
        return {data:await listReportLifecycleChoices(db,teacherId,args as z.infer<typeof reportLifecycleChoicesInput>)};
      case "ccp_private_learner_report_lifecycle_review":
        return {data:await reviewReportLifecycle(db,teacherId,args as z.infer<typeof reportLifecycleReviewInput>)};
      case "ccp_private_learner_report_revoke_or_supersede":
        return {data:await commitReportLifecycle(db,teacherId,args as z.infer<typeof reportLifecycleCommitInput>)};
      case "ccp_learner_report_preview":
        return {data:await teacherLearnerReportPreview(db,teacherId,args as z.infer<typeof learnerReportPreviewInput>)};
      case "ccp_learner_evidence_get":
        return {data:await teacherLearnerEvidence(db,teacherId,args as z.infer<typeof learnerEvidenceSchema>)};
      case "ccp_coach_briefing_get":
        return {data:await teacherCoachBriefing(db,teacherId,args as Parameters<typeof teacherCoachBriefing>[2])};
      case "ccp_training_assignments_list":
        return {data:await teacherAssignmentsList(db,teacherId,args as Parameters<typeof teacherAssignmentsList>[2])};
      case "ccp_training_assignments_create":
        return {data:await teacherAssignmentsCreate(db,teacherId,args as Parameters<typeof teacherAssignmentsCreate>[2])};
      case "ccp_training_attempt_record":
        return {data:await teacherAssignmentAttempt(db,teacherId,args as Parameters<typeof teacherAssignmentAttempt>[2])};
      case "ccp_training_review_record":
        return {data:await teacherAssignmentReview(db,teacherId,args as Parameters<typeof teacherAssignmentReview>[2])};
      case "ccp_learning_materials_list":
        return {data:await teacherMaterialCatalogList(db,teacherId,args as Parameters<typeof teacherMaterialCatalogList>[2])};
      case "ccp_learning_materials_get":
        return {data:await teacherMaterialCatalogGet(db,teacherId,(args as {materialId:string}).materialId)};
      case "ccp_learning_materials_create":
        return {data:await teacherMaterialCatalogCreate(db,teacherId,args as Parameters<typeof teacherMaterialCatalogCreate>[2])};
      case "ccp_learning_materials_update":
        return {data:await teacherMaterialCatalogUpdate(db,teacherId,args as Parameters<typeof teacherMaterialCatalogUpdate>[2])};
      case "ccp_learning_material_relations_list":
        return {data:await teacherMaterialRelationsList(db,teacherId,(args as {materialId:string}).materialId)};
      case "ccp_learning_material_relation_change":
        return {data:await teacherMaterialRelationChange(db,teacherId,args as Parameters<typeof teacherMaterialRelationChange>[2])};
      case "ccp_learning_material_archive_preview":
        return {data:await teacherMaterialArchivePreview(db,teacherId,(args as {materialId:string}).materialId)};
      case "ccp_learning_material_lifecycle_change":
        return {data:await teacherMaterialLifecycleChange(db,teacherId,args as Parameters<typeof teacherMaterialLifecycleChange>[2])};
      case "ccp_students_create_full": {
        const a=args as Parameters<typeof createStudentWithOptionalContact>[2];
        const result=await createStudentWithOptionalContact(db,teacherId,a);
        if(!result.ok)return {error:{
          code:result.status===403?"CAPACITY_EXCEEDED":
            result.status===404?"NOT_FOUND":
            result.status===409?"IDEMPOTENCY_CONFLICT":
            result.status===400?"VALIDATION_ERROR":"DATABASE_ERROR",
          message:result.error,
        }};
        return {data:{...safeStudentProfile(result.student),
          createdContactId:result.createdContactId}};
      }
      case "ccp_billing_generation_preview":
        return await billingActionResponse(await teacherBillingGenerate(db,teacherId,{...(args as Record<string,unknown>),operation:"choices"}));
      case "ccp_billing_generation_commit":
        return await billingActionResponse(await teacherBillingGenerate(db,teacherId,{...(args as Record<string,unknown>),operation:"saveDraft"}));
      case "ccp_billing_invoice_regenerate": {
        const {invoiceId,...review}=args as {invoiceId:string}&Record<string,unknown>;
        return await billingActionResponse(await teacherBillingRegenerate(db,teacherId,invoiceId,review));
      }
      case "ccp_billing_invoice_pdf": {
        const a=args as {invoiceId:string};
        const loaded=await loadInvoicePdf(db,{invoiceId:a.invoiceId,teacherId});
        if(!loaded.ok)return {error:{code:loaded.code.toUpperCase(),message:"Unable to generate invoice PDF"}};
        return invoicePdfMcpPayload(loaded.data.pdfBytes,loaded.data.filename);
      }
      case "ccp_billing_invoice_checkout_review": {
        const a=args as {invoiceId:string};
        return await billingActionResponse(await successorCheckoutReview(db,teacherId,a.invoiceId));
      }
      case "ccp_billing_invoice_checkout_cancel": {
        const {invoiceId,...approval}=args as z.infer<typeof checkoutExpiryInput>&{invoiceId:string};
        return await billingActionResponse(await successorCheckoutExpire(db,teacherId,invoiceId,approval));
      }
      case "ccp_billing_invoice_checkout": {
        const {invoiceId,...approval}=args as {invoiceId:string;expectedHash:string;confirmed:true;confirmedExternal:true};
        return await billingActionResponse(await teacherBillingCheckout(db,teacherId,invoiceId,oauthOrigin(),approval));
      }
      case "ccp_billing_invoices_bulk_preview": {
        const a=args as {ids:string[];includeRecipients:boolean;confirmed?:boolean};
        return await billingActionResponse(await teacherBillingBulkPreview(
          db,teacherId,a.ids,a.includeRecipients&&a.confirmed===true));
      }
      case "ccp_billing_invoices_bulk": {
        const a=args as {ids:string[];action:"send"|"delete"|"void";
          confirmedEmail?:boolean;previewDigest?:string};
        const user=(await db.auth.getUser()).data.user;
        return await billingActionResponse(await teacherBillingBulk(
          db,teacherId,user?.email,oauthOrigin(),{
            ids:a.ids,action:a.action,confirmedEmail:a.confirmedEmail,
            previewDigest:a.previewDigest,
          }));
      }
      case "ccp_students_bulk_lifecycle_preview": {
        const a=args as {rows:Parameters<typeof teacherBulkLifecyclePreview>[2]};
        return {data:await teacherBulkLifecyclePreview(db,teacherId,a.rows)};
      }
      case "ccp_students_bulk_lifecycle_commit": {
        const a=args as Parameters<typeof teacherBulkLifecycleCommit>[2];
        return {data:await teacherBulkLifecycleCommit(db,teacherId,a)};
      }
      case "ccp_historical_import_upload_handoff":
        return {data:{
          uploadUrl:oauthOrigin()+"/account",
          method:"Authenticated browser upload",
          instructions:"Upload the spreadsheet under Historical Attendance Import. Then use the returned private stageId with ccp_historical_attendance_preview. Never paste large private files into the chat.",
        }};
      case "ccp_historical_import_stage_info":
        return {data:await teacherHistoricalStageInfo(db,teacherId,
          (args as {stageId:string}).stageId)};
      case "ccp_historical_import_stage_delete":
        return {data:await teacherHistoricalStageDelete(db,teacherId,
          (args as {stageId:string}).stageId)};
      case "ccp_historical_attendance_dates_preview":
        return {data:await teacherHistoricalDatesPreview(db,teacherId,args)};
      case "ccp_historical_attendance_dates_commit":
        return {data:await teacherHistoricalDatesCommit(db,teacherId,args)};
      case "ccp_historical_attendance_preview":
        return {data:await teacherHistoricalAttendancePreview(db,teacherId,args)};
      case "ccp_historical_attendance_commit":
        return {data:await teacherHistoricalAttendanceCommit(db,teacherId,args)};
      case "ccp_historical_attendance_report":
        return {data:await teacherHistoricalAttendanceReport(db,teacherId,args)};
      case "ccp_historical_attendance_summary":
        return {data:await teacherHistoricalAttendanceSummary(
          db,teacherId,args as {studentId?:string;workplaceId?:string})};
      case "ccp_import_spreadsheet_parse": {
        const a=args as {filename:string;base64:string};
        const bytes=Buffer.from(a.base64,"base64");
        if(bytes.length>MAX_SPREADSHEET_BYTES)
          return {error:{code:"FILE_TOO_LARGE",message:"Spreadsheet exceeds 2 MB"}};
        const arrayBuffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
        return {data:teacherSpreadsheetParse(a.filename,arrayBuffer)};
      }
      case "ccp_import_spreadsheet_preview": {
        const a=args as Parameters<typeof teacherSpreadsheetReview>[2];
        return {data:await teacherSpreadsheetReview(db,teacherId,a)};
      }
      case "ccp_import_spreadsheet_suggest": {
        const a=args as {headers:string[];sampleRows?:Record<string,string>[];useAi:boolean;confirmedExternal?:boolean};
        return {data:await teacherSpreadsheetSuggest(db,teacherId,a)};
      }
      case "ccp_import_spreadsheet_commit": {
        const a=args as Parameters<typeof teacherSpreadsheetCommit>[2];
        const response=await teacherSpreadsheetCommit(db,teacherId,a);
        const data=await response.json();
        if(!response.ok)
          return {error:{code:data.code??(response.status===403?"FORBIDDEN":
            response.status===409?"CONFLICT":"VALIDATION_ERROR"),
            message:data.error??"Spreadsheet import failed",workplaces:data.workplaces}};
        return {data};
      }
      case "ccp_settings_export":
        return {data:await teacherSafeExport(db,teacherId)};
      case "ccp_settings_export_csv":
        return {data:await teacherCsvExport(db,teacherId,args as {
          table?:string;offset:number;limit:number})};
      case "ccp_settings_import_preview": {
        const a=args as {payload:unknown};
        const preview=teacherImportPreview(a.payload,teacherId);
        return {data:preview};
      }
      case "ccp_settings_import_apply": {
        const a=args as {payload:unknown;expectedSha256:string};
        return {data:await teacherImportApply(db,teacherId,a.payload,a.expectedSha256)};
      }
      case "ccp_billing_manual_payment_record": {
        const {invoiceId,...review}=args as Parameters<typeof teacherManualPaymentRecord>[3]&{invoiceId:string};
        return {data:await teacherManualPaymentRecord(db,teacherId,invoiceId,review)};
      }
      case "ccp_billing_manual_payment_delete": {
        const {invoiceId,paymentId,...review}=args as Parameters<typeof teacherManualPaymentDelete>[4]&{invoiceId:string;paymentId:string};
        return {data:await teacherManualPaymentDelete(db,teacherId,invoiceId,paymentId,review)};
      }
      case "ccp_credits_packages_list": {
        const a=args as {studentId?:string;offset:number;limit:number};
        return {data:await teacherCreditPackagesList(db,teacherId,a.studentId,a.offset,a.limit)};
      }
      case "ccp_credits_package_create": {
        const a=args as Parameters<typeof teacherCreditPackageCreate>[2];
        return {data:await teacherCreditPackageCreate(db,teacherId,a)};
      }
      case "ccp_credits_package_expiry": {
        const a=args as {packageId:string;expiresOn:string;expectedBalance:number;requestId:string;reason:string};
        return {data:await teacherCreditPackageExpiry(db,teacherId,a.packageId,a.expiresOn,{
          expectedBalance:a.expectedBalance,requestId:a.requestId,reason:a.reason,
        })};
      }
      case "ccp_credits_redemption_return": {
        const {redemptionId,...review}=args as Parameters<typeof teacherCreditRedemptionReturn>[3]&{redemptionId:string};
        return {data:await teacherCreditRedemptionReturn(db,teacherId,redemptionId,review)};
      }
      case "ccp_connections_list":
        return {data:await teacherConnectionsList(teacherId)};
      case "ccp_connections_revoke": {
        const a=args as {connectionId:string};
        return {data:await teacherConnectionRevoke(teacherId,a.connectionId)};
      }
      case "ccp_billing_invoice_draft_update": {
        const {invoiceId,...review}=args as Parameters<typeof teacherInvoiceDraftUpdate>[3]&{invoiceId:string};
        return {data:await teacherInvoiceDraftUpdate(db,teacherId,invoiceId,review)};
      }
      case "ccp_billing_invoice_void": {
        const {invoiceId,...review}=args as Parameters<typeof teacherInvoiceVoid>[3]&{invoiceId:string};
        return {data:await teacherInvoiceVoid(db,teacherId,invoiceId,review)};
      }
      case "ccp_billing_invoice_delete": {
        const a=args as {invoiceId:string};
        return {data:await teacherInvoiceDelete(db,teacherId,a.invoiceId)};
      }
      case "ccp_billing_invoice_send_preview": {
        const a=args as {invoiceId:string;includeRecipients:boolean;confirmed?:boolean};
        return {data:await teacherInvoiceSendPreview(
          db,teacherId,a.invoiceId,a.includeRecipients&&a.confirmed===true)};
      }
      case "ccp_billing_invoice_send": {
        const {invoiceId,...approval}=args as {invoiceId:string;approvalDigest:string;idempotencyKey:string;confirmed:true;confirmedEmail:true};
        const user=(await db.auth.getUser()).data.user;
        const result=await teacherInvoiceSend(db,teacherId,invoiceId,user?.email,oauthOrigin(),approval);
        const {checkoutUrl,...safe}=result;
        return {data:{...safe,checkoutCreated:Boolean(checkoutUrl)}};
      }
      case "ccp_billing_invoices_list": {
        const a=args as Parameters<typeof teacherInvoicesList>[2];
        return {data:await teacherInvoicesList(db,teacherId,a)};
      }
      case "ccp_billing_invoice_detail": {
        const a=args as {invoiceId:string;includePrivate:boolean;confirmed?:boolean};
        const invoice=await teacherInvoiceDetail(db,teacherId,a.invoiceId);
        return {data:safeInvoice(invoice,a.includePrivate&&a.confirmed===true)};
      }
      case "ccp_billing_payments_export": {
        const a=args as {from?:string;to?:string};
        const report=await teacherPaymentsExport(db,teacherId,a);
        return {data:{...report,format:"csv"}};
      }
      case "ccp_teacher_settings_get": {
        const a=args as {includePaymentQrCode:boolean;confirmed?:boolean};
        const p=await teacherPolicyView(db,teacherId);
        return {data:{...p,
          payment_qr_code:a.includePaymentQrCode&&a.confirmed===true
            ?p.payment_qr_code:null,
          paymentQrCodeConfigured:Boolean(p.payment_qr_code)}};
      }
      case "ccp_teacher_credentials_handoff": {
        const a=args as {kind:"ai"|"stripe"};
        const policy=await teacherPolicyView(db,teacherId);
        const isAi=a.kind==="ai";
        const setupPath=isAi
          ?"/account#optional-ai-credentials"
          :"/billing?paymentSettings=1";
        return {data:{
          kind:a.kind,setupPath,setupUrl:oauthOrigin()+setupPath,
          configured:isAi?Boolean(policy.ai.apiKey.configured):
            Boolean(policy.stripe.secretKey.configured&&
              policy.stripe.publishableKey.configured),
          requiresAuthenticatedBrowser:true,
          credentialValuesIncluded:false,
          instruction:"Open the setup URL in your authenticated browser and enter the credentials there. Never paste API keys into AI chat.",
        }};
      }
      case "ccp_teacher_settings_update": {
        const a=args as {changes:Record<string,unknown>};
        const user=(await db.auth.getUser()).data.user;
        const response=await teacherPolicyUpdate(db,teacherId,user?.email,a.changes);
        const body=await response.json();
        if(!response.ok)return {error:{
          code:response.status===400?"VALIDATION_ERROR":"DATABASE_ERROR",
          message:body.error??"Could not update studio policy",
        }};
        return {data:{...body,payment_qr_code:null,
          paymentQrCodeConfigured:Boolean(body.payment_qr_code)}};
      }
      case "ccp_events_list":
        return {data:await teacherEventsList(db,teacherId)};
      case "ccp_events_detail": {
        const a=args as {eventId:string;includeRsvps:boolean;confirmed?:boolean};
        const result=await teacherEventDetail(db,teacherId,a.eventId);
        return {data:{event:{
          ...result.event,
          rsvps:a.includeRsvps&&a.confirmed===true?result.event.rsvps:[],
        }}};
      }
      case "ccp_events_create": {
        const a=args as Parameters<typeof teacherEventCreate>[2];
        return {data:await teacherEventCreate(db,teacherId,a)};
      }
      case "ccp_events_update": {
        const a=args as Parameters<typeof teacherEventUpdate>[3]&{eventId:string};
        return {data:await teacherEventUpdate(db,teacherId,a.eventId,a)};
      }
      case "ccp_events_delete_impact": {
        const a=args as {eventId:string};
        return {data:await teacherEventDeleteImpact(db,teacherId,a.eventId)};
      }
      case "ccp_events_delete": {
        const a=args as {eventId:string};
        return {data:await teacherEventDelete(db,teacherId,a.eventId)};
      }
      case "ccp_events_portal_invitations_list": {
        const a=args as {eventId:string};
        return {data:await teacherPortalEventInvitesList(db,teacherId,a.eventId)};
      }
      case "ccp_events_portal_invitations_create": {
        const {eventId,...input}=args as {eventId:string}&Parameters<typeof teacherPortalEventInviteCreate>[3];
        return {data:await teacherPortalEventInviteCreate(db,teacherId,eventId,input)};
      }
      case "ccp_events_portal_invitations_revoke": {
        const {eventId,inviteId,...input}=args as {eventId:string;inviteId:string}&
          Parameters<typeof teacherPortalEventInviteRevoke>[4];
        return {data:await teacherPortalEventInviteRevoke(db,teacherId,eventId,inviteId,input)};
      }
      case "ccp_reports_student_progress":
        return {data:await teacherStudentProgressReport(
          db,teacherId,(args as {studentId:string}).studentId)};
      case "ccp_account_security_handoff":
        return {data:{
          url:oauthOrigin()+"/account#security",
          browserOnly:true,
          action:"account-security",
          explanation:"Open the signed-in Account page and complete any required reauthentication. Email, password, MFA keys and recovery codes must never be submitted to a model.",
        }};
      case "ccp_hosted_subscription_handoff": {
        const {loadAccountEntitlementSummary}=await import("@/lib/server/entitlements");
        return {data:{
          url:oauthOrigin()+"/account",
          browserOnly:true,
          action:"account-entitlements",
          entitlements:await loadAccountEntitlementSummary(db),
          explanation:"Account capacity and plan access come from the shared SQL entitlement state. Subscription checkout is not yet active.",
        }};
      }
      case "ccp_teacher_federation_default_get":
        return {data:await federationDefaultGet(db,teacherId)};
      case "ccp_teacher_federation_default_set": {
        const a=args as Parameters<typeof federationDefaultSet>[2];
        return {data:await federationDefaultSet(db,teacherId,a)};
      }
      case "ccp_student_billing_assignments_list": {
        const a=args as Parameters<typeof payerAssignmentsList>[2];
        return {data:await payerAssignmentsList(db,teacherId,a)};
      }
      case "ccp_student_billing_assignments_create": {
        const a=args as Parameters<typeof payerAssignmentCreate>[2];
        return {data:await payerAssignmentCreate(db,teacherId,a)};
      }
      case "ccp_student_billing_assignments_end": {
        const a=args as Parameters<typeof payerAssignmentEnd>[2];
        return {data:await payerAssignmentEnd(db,teacherId,a)};
      }
      case "ccp_student_federations_get": {
        const a=args as z.infer<typeof federationSummaryInput>;
        return {data:await federationStudentSummary(db,teacherId,a.studentId,a.fideOn)};
      }
      case "ccp_student_federations_link": {
        const a=args as Parameters<typeof federationMembershipCreate>[2];
        return {data:await federationMembershipCreate(db,teacherId,a)};
      }
      case "ccp_student_federations_update": {
        const a=args as Parameters<typeof federationMembershipUpdate>[2];
        return {data:await federationMembershipUpdate(db,teacherId,a)};
      }
      case "ccp_student_federation_ratings_record": {
        const a=args as Parameters<typeof federationManualRatingRecord>[2];
        return {data:await federationManualRatingRecord(db,teacherId,a)};
      }
      case "ccp_coaching_preview_context":
        return {data:await coachingSuccessorCall(db,"context.preview",args)};
      case "ccp_coaching_list_defaults":
        return {data:await coachingSuccessorCall(db,"defaults.list",args)};
      case "ccp_coaching_save_defaults":
        return {data:await coachingSuccessorCall(db,"defaults.save",args)};
      case "ccp_coaching_create_session":
        return {data:await coachingSuccessorCall(db,"session.create",args)};
      case "ccp_coaching_capture_completed_group":
        return {data:await coachingSuccessorCall(db,"session.captureCompletedGroup",args)};
      case "ccp_coaching_commit_lesson_observations":
        return {data:await coachingSuccessorCall(db,"lesson.observe",args)};
      case "ccp_coaching_correct_roster":
        return {data:await coachingSuccessorCall(db,"roster.correct",args)};
      case "ccp_coaching_clear_attendance":
        return {data:await coachingSuccessorCall(db,"attendance.clear",args)};
      case "ccp_coaching_reschedule_scheduled_session":
        return {data:await coachingSuccessorCall(db,"session.reschedule",args)};
      case "ccp_coaching_list_provider_refunds":
        return {data:await providerRefundList(db,teacherId,args)};
      case "ccp_coaching_preview_provider_refund":
        return {data:await providerRefundPreview(db,teacherId,args)};
      case "ccp_coaching_reconcile_provider_refund":
        return {data:await providerRefundCommit(db,teacherId,args)};
      case "ccp_coaching_list_group_memberships":
        return {data:await coachingSuccessorCall(db,"group.memberships",args)};
    case "ccp_coaching_preview_calendar":
        return {data:await coachingSuccessorCall(db,"calendar.preview",args)};
      case "ccp_coaching_create_series":
        return {data:await coachingSuccessorCall(db,"series.create",args)};
      case "ccp_coaching_materialize_occurrence":
        return {data:await coachingSuccessorCall(db,"series.materialize",args)};
      case "ccp_coaching_change_occurrence":
        return {data:await coachingSuccessorCall(db,"series.changeOccurrence",args)};
      case "ccp_coaching_preview_occurrence_move":
        return {data:await coachingSuccessorCall(db,"series.previewMove",args)};
      case "ccp_coaching_commit_occurrence_move":
        return {data:await coachingSuccessorCall(db,"series.commitMove",args)};
      case "ccp_coaching_revoke_cancelled_occurrence":
        return {data:await coachingSuccessorCall(db,"series.revokeCancellation",args)};
      case "ccp_coaching_preview_scoped_series":
        return {data:await coachingSuccessorCall(db,"series.previewScopedEdit",args)};
      case "ccp_coaching_commit_scoped_series":
        return {data:await coachingSuccessorCall(db,"series.commitScopedEdit",args)};
      case "ccp_coaching_split_series":
        return {data:await coachingSuccessorCall(db,"series.split",args)};
      case "ccp_coaching_create_makeup":
        return {data:await coachingSuccessorCall(db,"makeup.create",args)};
      case "ccp_coaching_list_agreements":
        return {data:await coachingSuccessorCall(db,"agreement.list",args)};
      case "ccp_coaching_list_packages":
        return {data:await coachingSuccessorCall(db,"package.list",args)};
      case "ccp_coaching_finance_options":
        return {data:await coachingSuccessorCall(db,"finance.options",args)};
      case "ccp_coaching_close_agreement_version":
        return {data:await coachingSuccessorCall(db,"agreement.closeVersion",args)};
      case "ccp_coaching_save_agreement_version":
        return {data:await coachingSuccessorCall(db,"agreement.saveVersion",args)};
      case "ccp_coaching_preview_terms_review":
        return {data:await coachingSuccessorCall(db,"terms.preview",args)};
      case "ccp_coaching_commit_terms_review":
        return {data:await coachingSuccessorCall(db,"terms.commit",args)};
      case "ccp_coaching_preview_occurrence":
        return {data:await coachingSuccessorCall(db,"occurrence.preview",args)};
      case "ccp_coaching_preview_coverage":
        return {data:await coachingSuccessorCall(db,"coverage.preview",args)};
      case "ccp_coaching_commit_coverage":
        return {data:await coachingSuccessorCall(db,"coverage.commit",args)};
      case "ccp_coaching_review_periods":
        return {data:await coachingSuccessorCall(db,"period.review",args)};
      case "ccp_coaching_preview_period":
        return {data:await coachingSuccessorCall(db,"period.preview",args)};
      case "ccp_coaching_reverse_period_liabilities":
        return {data:await coachingSuccessorCall(db,"period.reverseSplit",args)};
      case "ccp_coaching_post_period":
        return {data:await coachingSuccessorCall(db,"period.post",args)};
      case "ccp_coaching_record_revenue_evidence":
        return {data:await coachingSuccessorCall(db,"revenue.record",args)};
      case "ccp_coaching_obligation_read":
        return {data:await coachingSuccessorCall(db,"finance.read",args)};
      case "ccp_coaching_credit_preview":
        return {data:await coachingSuccessorCall(db,"package.preview",args)};
      case "ccp_coaching_create_credit_package":
        return {data:await coachingSuccessorCall(db,"package.create",args)};
      case "ccp_coaching_adjust_package":
        return {data:await coachingSuccessorCall(db,"package.adjust",args)};
      case "ccp_coaching_transfer_package_units":
        return {data:await coachingSuccessorCall(db,"package.transfer",args)};
      case "ccp_coaching_record_package_refund":
        return {data:await coachingSuccessorCall(db,"package.refund",args)};
      case "ccp_coaching_reverse_participant_settlement":
        return {data:await coachingSuccessorCall(db,"settlement.reverse",args)};
      case "ccp_coaching_archived_student_recovery":
        return {data:await coachingSuccessorCall(db,"student.archivedRecovery",args)};
      case "ccp_coaching_daily_complete_with_material":
        return {data:await coachingSuccessorCall(db,"daily.completeWithMaterial",args)};
      case "ccp_coaching_review_invoice_delivery":
        return {data:await coachingSuccessorCall(db,"invoice.deliveryPreview",args)};
      case "ccp_coaching_invoice_choices":
        return {data:await coachingSuccessorCall(db,"invoice.choices",args)};
      case "ccp_coaching_create_invoice_document":
        return {data:await coachingSuccessorCall(db,"invoice.createFromObligations",args)};
      case "ccp_coaching_revise_invoice":
        return {data:await coachingSuccessorCall(db,"invoice.reviseObligations",args)};
      case "ccp_coaching_preview_invoice":
        return {data:await coachingSuccessorCall(db,"invoice.preview",args)};
      case "ccp_coaching_preview_invoice_source":
        return {data:await coachingSuccessorCall(db,"invoice.sourcePreview",args)};
      case "ccp_coaching_save_invoice_draft":
        return {data:await coachingSuccessorCall(db,"invoice.saveDraft",args)};
      case "ccp_coaching_record_invoice_payment":
        return {data:await coachingSuccessorCall(db,"invoice.recordPayment",args)};
      case "ccp_coaching_issue_invoice":
        return {data:await coachingSuccessorCall(db,"invoice.approveDelivery",args)};
      case "ccp_coaching_void_invoice_document":
        return {data:await coachingSuccessorCall(db,"invoice.void",args)};
      case "ccp_finance_ledger_list":
        return {data:await financeLedgerList(db,teacherId)};
      case "ccp_finance_obligation_approve": {
        const a=args as Parameters<typeof financialObligationApprove>[2];
        return {data:await financialObligationApprove(db,teacherId,a)};
      }
      case "ccp_finance_payment_record": {
        const a=args as Parameters<typeof receivedPaymentRecord>[2];
        return {data:await receivedPaymentRecord(db,teacherId,a)};
      }
      case "ccp_finance_allocation_record": {
        const a=args as Parameters<typeof paymentAllocate>[2];
        return {data:await paymentAllocate(db,teacherId,a)};
      }
      case "ccp_finance_reversal_record": {
        const a=args as Parameters<typeof financialReverse>[2];
        return {data:await financialReverse(db,teacherId,a)};
      }
      case "ccp_workplace_context_get":
        return {data:await teacherWorkplaceContextGet(db,teacherId)};
      case "ccp_workplace_context_set": {
        const a=args as Parameters<typeof teacherWorkplaceContextSet>[2];
        return {data:await teacherWorkplaceContextSet(db,teacherId,a)};
      }
      case "ccp_teacher_profile_get":
        return {data:await teacherProfileGet(db,teacherId)};
      case "ccp_teacher_profile_update": {
        const a=args as {displayName?:string;avatarUrl?:string|null;preferredLocale?:"en"|"he"|"ru";confirmed:true};
        // Approval is an MCP transport control, never an editable profile field.
        // Pass only the same domain fields accepted by the website.
        return {data:await teacherProfileUpdate(db,teacherId,{
          displayName:a.displayName,avatarUrl:a.avatarUrl,preferredLocale:a.preferredLocale,
        })};
      }
      case "ccp_calendar_feed_status":
        return {data:await teacherCalendarFeedStatus(db,teacherId)};
      case "ccp_calendar_feed_rotate":
        return {data:await teacherCalendarFeedRotate(db,teacherId)};
      case "ccp_events_email_preview": {
        const a=args as {eventId:string;includeRecipients:boolean;confirmed?:boolean};
        return {data:await teacherEventInvitePreview(
          db,teacherId,a.eventId,a.includeRecipients&&a.confirmed===true)};
      }
      case "ccp_events_email_invites": {
        const a=args as {eventId:string};
        const user=(await db.auth.getUser()).data.user;
        return {data:await teacherEventInviteEmail(db,teacherId,a.eventId,user?.email,oauthOrigin())};
      }
      case "ccp_session_attendance_list": {
        const a=args as {sessionId:string};
        return {data:await canonicalAttendanceList(db,teacherId,a.sessionId)};
      }
      case "ccp_session_attendance_set": {
        const {sessionId,...a}=args as CanonicalAttendanceSetInput&{sessionId:string};
        return {data:await canonicalAttendanceSet(db,teacherId,sessionId,a)};
      }
      case "ccp_session_attendance_bulk_set": {
        const {sessionId,...a}=args as CanonicalAttendanceBulkInput&{sessionId:string};
        return {data:await canonicalAttendanceBulkSet(db,teacherId,sessionId,a)};
      }
      case "ccp_canonical_makeup_credits_list": {
        return {data:{credits:await canonicalMakeupCreditsList(db,teacherId)}};
      }
      case "ccp_session_notes_list": {
        const a=args as {sessionId:string;includePrivate:boolean;confirmed?:boolean};
        return {data:await sessionNotesList(db,teacherId,a.sessionId,a)};
      }
      case "ccp_session_notes_save": {
        const a=args as SaveSessionNoteInput&{sessionId:string};
        return {data:await sessionNoteSave(db,teacherId,a.sessionId,a)};
      }
      case "ccp_private_sessions_create":
        return {data:await canonicalPrivateSessionCreate(db,teacherId,args as CanonicalPrivateSessionCreateInput)};
      case "ccp_recurring_slots_list": {
        const a=args as {studentId?:string;activeOnly?:boolean};
        return {data:await canonicalSlotsList(db,teacherId,a)};
      }
      case "ccp_recurring_slots_create":
        return {data:await canonicalSlotCreate(db,teacherId,args as import("@/lib/server/canonical-slot-service").CanonicalSlotCreateInput)};
      case "ccp_recurring_slots_update": {
        const {slotId,...input}=args as z.input<typeof canonicalSlotEditSchema>&{slotId:string};
        return {data:await canonicalSlotUpdate(db,teacherId,slotId,input)};
      }
      case "ccp_recurring_series_edit_preview":
        return {data:await previewProfessionalRecurrence(db,args as z.infer<typeof recurrencePreviewSchema>)};
      case "ccp_recurring_series_edit_commit":
        return {data:await commitProfessionalRecurrence(db,args as z.infer<typeof recurrenceCommitSchema>)};
      case "ccp_recurring_occurrence_move_preview":
        return {data:await previewProfessionalOccurrenceMove(db,args as z.infer<typeof occurrenceMovePreviewSchema>)};
      case "ccp_recurring_occurrence_move_commit":
        return {data:await commitProfessionalOccurrenceMove(db,args as z.infer<typeof occurrenceMoveCommitSchema>)};
      case "ccp_recurring_occurrence_cancellation_preview":
        return {data:await previewProfessionalOccurrenceCancellation(db,teacherId,args as z.infer<typeof occurrenceCancellationPreviewSchema>)};
      case "ccp_recurring_occurrence_cancellation_commit":
        return {data:await commitProfessionalOccurrenceCancellation(db,args as z.infer<typeof occurrenceCancellationCommitSchema>)};
      case "ccp_recurring_slots_delete": {
        const {slotId,...input}=args as z.input<typeof canonicalSlotDeleteSchema>&{slotId:string};
        return {data:await canonicalSlotDelete(db,teacherId,slotId,input)};
      }
      case "ccp_contacts_list":
        return {data:await contactsList(db,teacherId,(args as {query?:string}).query)};
      case "ccp_contacts_detail": {
        const a=args as {contactId:string;includeDetails:boolean;confirmed?:boolean};
        return {data:safeContact(await contactDetail(db,teacherId,a.contactId),
          a.includeDetails&&a.confirmed===true)};
      }
      case "ccp_contacts_links_list": {
        const a=args as {contactId:string};
        return {data:await contactStudentLinksList(db,teacherId,a.contactId)};
      }
      case "ccp_contacts_create": {
        const a=args as Parameters<typeof contactCreate>[2];
        const created=await contactCreate(db,teacherId,a);
        return {data:{...created,email:undefined,phone:undefined,preferredLocale:undefined}};
      }
      case "ccp_contacts_update": {
        const a=args as Parameters<typeof contactUpdate>[3] & {contactId:string};
        const updated=await contactUpdate(db,teacherId,a.contactId,a);
        return {data:{...updated,email:undefined,phone:undefined,preferredLocale:undefined}};
      }
      case "ccp_student_contacts_list": {
        const a=args as {studentId:string};
        return {data:await studentContactsList(db,teacherId,a.studentId)};
      }
      case "ccp_student_contacts_link": {
        const a=args as Parameters<typeof studentContactLink>[3] & {studentId:string};
        return {data:await studentContactLink(db,teacherId,a.studentId,a)};
      }
      case "ccp_student_contacts_unlink": {
        const a=args as Parameters<typeof studentContactUnlink>[4] & {studentId:string;linkId:string};
        return {data:await studentContactUnlink(db,teacherId,a.studentId,a.linkId,a)};
      }
      case "ccp_billing_accounts_list":
        return {data:await billingAccountsList(db,teacherId)};
      case "ccp_billing_accounts_detail": {
        const a=args as {billingAccountId:string;includeContact:boolean;confirmed?:boolean};
        return {data:safeBillingAccount(await billingAccountDetail(db,teacherId,a.billingAccountId),
          a.includeContact&&a.confirmed===true)};
      }
      case "ccp_billing_accounts_create": {
        const a=args as Parameters<typeof billingAccountCreate>[2];
        const created=await billingAccountCreate(db,teacherId,a);
        return {data:{...created,contactId:undefined}};
      }
      case "ccp_billing_accounts_update": {
        const a=args as Parameters<typeof billingAccountUpdate>[3] & {billingAccountId:string};
        const updated=await billingAccountUpdate(db,teacherId,a.billingAccountId,a);
        return {data:{...updated,contactId:undefined}};
      }
      case "ccp_portal_grants_list": {
        const a=args as {contactId?:string;studentId?:string};
        return {data:await teacherPortalGrantsList(db,teacherId,a.contactId,a.studentId)};
      }
      case "ccp_portal_grants_get": {
        const a=args as {grantId:string};
        return {data:await teacherPortalGrantGet(db,teacherId,a.grantId)};
      }
      case "ccp_portal_grants_create": {
        const a=args as Parameters<typeof teacherPortalGrantCreate>[2];
        return {data:await teacherPortalGrantCreate(db,teacherId,a)};
      }
      case "ccp_portal_grants_renew_preview": {
        const {grantId,...input}=args as {grantId:string}&Parameters<typeof teacherPortalGrantRenewPreview>[3];
        return {data:await teacherPortalGrantRenewPreview(db,teacherId,grantId,input)};
      }
      case "ccp_portal_grants_renew": {
        const {grantId,...input}=args as {grantId:string}&Parameters<typeof teacherPortalGrantRenew>[3];
        return {data:await teacherPortalGrantRenew(db,teacherId,grantId,input)};
      }
      case "ccp_portal_grants_revoke": {
        const {grantId,...input}=args as {grantId:string}&Parameters<typeof teacherPortalGrantRevoke>[3];
        return {data:await teacherPortalGrantRevoke(db,teacherId,grantId,input)};
      }
      case "ccp_skill_dimensions_list":
        return {data:await skillDimensionsList(db,teacherId)};
      case "ccp_skill_dimensions_create": {
        const a=args as {name:string;requestId?:string};
        return {data:await skillDimensionsCreate(db,teacherId,a.name,a.requestId)};
      }
      case "ccp_skill_dimensions_update": {
        const a=args as {dimensionId:string;name:string};
        return {data:await skillDimensionsUpdate(db,teacherId,a.dimensionId,a.name)};
      }
      case "ccp_skill_dimensions_delete_impact": {
        const a=args as {dimensionId:string};
        return {data:await skillDimensionsDeleteImpact(db,teacherId,a.dimensionId)};
      }
      case "ccp_skill_dimensions_delete": {
        const a=args as {dimensionId:string;expectedAssessmentCount:number};
        return {data:await skillDimensionsDelete(db,teacherId,a.dimensionId,a.expectedAssessmentCount)};
      }
      case "ccp_teacher_context_get":
        return {data:await teacherContextGet(db,teacherId)};
      case "ccp_student_ratings_list":
        return {data:await teacherStudentRatingHistory(db,teacherId,
          args as Parameters<typeof teacherStudentRatingHistory>[2])};
      case "ccp_student_ratings_record":
        return {data:await teacherStudentRatingRecord(db,teacherId,
          args as Parameters<typeof teacherStudentRatingRecord>[2])};
      case "ccp_student_ratings_consent_get":
        return {data:await teacherOnlineRatingConsentRead(db,teacherId,
          args as Parameters<typeof teacherOnlineRatingConsentRead>[2])};
      case "ccp_student_ratings_consent_set":
        return {data:await teacherOnlineRatingConsentApply(db,teacherId,
          args as Parameters<typeof teacherOnlineRatingConsentApply>[2])};
      case "ccp_student_ratings_refresh_preview":
        return {data:await teacherStudentRatingRefreshPreview(db,teacherId,
          args as Parameters<typeof teacherStudentRatingRefreshPreview>[2])};
      case "ccp_student_ratings_refresh_commit":
        return {data:await teacherStudentRatingRefreshCommit(db,teacherId,
          args as Parameters<typeof teacherStudentRatingRefreshCommit>[2])};
      case "ccp_materials_preferences_list":
        return {data:await teacherStudyPreferencesList(db,teacherId,
          args as Parameters<typeof teacherStudyPreferencesList>[2])};
      case "ccp_materials_preferences_resolve":
        return {data:await teacherStudyPreferenceResolve(db,teacherId,
          args as Parameters<typeof teacherStudyPreferenceResolve>[2])};
      case "ccp_materials_preferences_set":
        return {data:await teacherStudyPreferenceSet(db,teacherId,
          args as Parameters<typeof teacherStudyPreferenceSet>[2])};
      case "ccp_materials_chapters_search":
        return {data:await teacherStudyIndexSearch(db,teacherId,
          args as Parameters<typeof teacherStudyIndexSearch>[2])};
      case "ccp_materials_chapters_get":
        return {data:await teacherStudyIndexGet(db,teacherId,
          args as Parameters<typeof teacherStudyIndexGet>[2])};
      case "ccp_materials_chapters_sync":
        return {data:await teacherStudyIndexSync(db,teacherId,
          args as Parameters<typeof teacherStudyIndexSync>[2])};
      case "ccp_materials_link_preview":
        return {data:await teacherLessonChapterPreview(db,teacherId,
          args as Parameters<typeof teacherLessonChapterPreview>[2])};
      case "ccp_materials_link_commit":
        return {data:await teacherLessonChapterCommit(db,teacherId,
          args as Parameters<typeof teacherLessonChapterCommit>[2])};
      case "ccp_chess_fen_validate": {
        const a=args as {fen:string;source:"manual"|"image"};
        return {data:teacherFenValidate(a.fen,a.source)};
      }
      case "ccp_puzzles_study_series_list":
        return {data:await teacherPuzzleSeriesList(db,teacherId)};
      case "ccp_puzzles_study_capacity":
        return {data:await teacherPuzzleStudyCapacity(teacherId,
          args as Parameters<typeof teacherPuzzleStudyCapacity>[1])};
      case "ccp_puzzles_study_create":
        return {data:await teacherPuzzleSeriesCreate(db,teacherId,
          args as Parameters<typeof teacherPuzzleSeriesCreate>[2])};
      case "ccp_puzzles_study_reconcile":
        return {data:await teacherPuzzleSeriesReconcile(db,teacherId,
          args as Parameters<typeof teacherPuzzleSeriesReconcile>[2])};
      case "ccp_lichess_connection_status": {
        return {data:await lichessConnectionStatus(teacherId)};
      }
      case "ccp_lichess_image_fen_propose": {
        const input=args as Parameters<typeof teacherImageFenPropose>[2];
        return {data:await teacherImageFenPropose(db,teacherId,input)};
      }
      case "ccp_lichess_puzzle_preview": {
        return {data:teacherLichessPuzzlePreview(args as Parameters<typeof teacherLichessPuzzlePreview>[0])};
      }
      case "ccp_lichess_puzzle_publish": {
        return {data:await teacherLichessPuzzlePublish(
          db,teacherId,args as Parameters<typeof teacherLichessPuzzlePublish>[2])};
      }
      case "ccp_lichess_studies_search": {
        const a=args as {studyId?:string;query?:string;chapterNumber?:number;limit:number};
        return {data:await teacherLichessStudiesSearch(teacherId,a)};
      }
      case "ccp_lichess_chapter_replay_info": {
        return {data:await teacherLichessChapterReplay(teacherId,lichessChapterReplaySchema.parse(args),"model")};
      }
      case "ccp_lichess_study_import_preview": {
        return {data:await teacherLichessImportPreview(teacherId,lichessImportPreviewSchema.parse(args))};
      }
      case "ccp_lichess_study_import_commit": {
        return {data:await teacherLichessImportCommit(db,lichessImportCommitSchema.parse(args))};
      }
      case "ccp_lichess_snapshot_replay_info": {
        return {data:await teacherLichessSnapshotReplay(teacherId,lichessSnapshotInputSchema.parse(args),"model")};
      }
      case "ccp_student_custom_ratings_read":
        return {data:await teacherCustomRatingRead(db,teacherId,customRatingReadSchema.parse(args))};
      case "ccp_student_custom_rating_source_create":
        return {data:await teacherCustomRatingCreate(db,customRatingSourceSchema.parse(args))};
      case "ccp_student_custom_rating_record":
        return {data:await teacherCustomRatingRecord(db,teacherId,customRatingRecordSchema.parse(args))};
      case "ccp_student_journal_read": {
        return {data:await teacherStudentJournalRead(db,studentJournalReadSchema.parse(args))};
      }
      case "ccp_student_journal_write": {
        return {data:await teacherStudentJournalWrite(db,studentJournalWriteSchema.parse(args))};
      }
      case "ccp_occurrence_combination_preview": return {data:await teacherOccurrenceRoster(db,teacherId,{action:"combinePreview",input:combinationPreviewSchema.parse(args)})};
      case "ccp_occurrence_combination_commit": return {data:await teacherOccurrenceRoster(db,teacherId,{action:"combineCommit",input:combinationCommitSchema.parse(args)})};
      case "ccp_occurrence_inspect": return {data:await teacherOccurrenceRoster(db,teacherId,{action:"inspect",input:occurrenceInspectSchema.parse(args)})};
      case "ccp_occurrence_guest_compensation_review": return {data:await teacherOccurrenceRoster(db,teacherId,{action:"reviewCompensation",input:guestCompensationReviewSchema.parse(args)})};
      case "ccp_group_roster_preview": return {data:await teacherOccurrenceRoster(db,teacherId,{action:"preview",input:groupRosterPreviewSchema.parse(args)})};
      case "ccp_occurrence_create": return {data:await teacherOccurrenceRoster(db,teacherId,{action:"create",input:occurrenceCreateSchema.parse(args)})};
      case "ccp_occurrence_materialize": return {data:await teacherOccurrenceRoster(db,teacherId,{action:"materialize",input:occurrenceMaterializeSchema.parse(args)})};
      case "ccp_occurrence_roster_correct": return {data:await teacherOccurrenceRoster(db,teacherId,{action:"correct",input:occurrenceCorrectSchema.parse(args)})};
      case "ccp_lesson_handover_read": {
        return {data:await teacherLessonHandoverRead(db,lessonHandoverReadSchema.parse(args))};
      }
      case "ccp_lesson_handover_save": {
        return {data:await teacherLessonHandoverSave(db,lessonHandoverSaveSchema.parse(args))};
      }
      case "ccp_lesson_handover_acknowledge": {
        return {data:await teacherLessonHandoverAcknowledge(db,lessonHandoverAckSchema.parse(args))};
      }
      case "ccp_lesson_recording_draft_read": {
        return {data:await teacherRecordingDraftRead(db,recordingDraftReadSchema.parse(args))};
      }
      case "ccp_lesson_recording_draft_save": {
        return {data:await teacherRecordingDraftSave(db,recordingDraftSaveSchema.parse(args))};
      }
      case "ccp_lesson_recording_draft_discard": {
        return {data:await teacherRecordingDraftDiscard(db,recordingDraftDiscardSchema.parse(args))};
      }
      case "ccp_lichess_connect_handoff": {
        const a=args as {mode:"read"|"write";returnTo:"learning"|"account"};
        return {data:lichessConnectionHandoff(a.mode,a.returnTo)};
      }
      case "ccp_lichess_connection_disconnect": {
        return {data:await disconnectLichess(teacherId)};
      }
      case "ccp_student_skill_assessments_list": {
        const a=args as {studentId:string;limit:number;offset:number};
        return {data:await studentSkillAssessmentsList(db,teacherId,a.studentId,{limit:a.limit,offset:a.offset})};
      }
      case "ccp_student_skill_assessments_record": {
        const a=args as {studentId:string;ratings:Parameters<typeof studentSkillAssessmentsRecord>[3];idempotencyKey?:string;assessedOn?:string};
        return {data:await studentSkillAssessmentsRecord(db,teacherId,a.studentId,a.ratings,a.idempotencyKey,a.assessedOn)};
      }
      case "ccp_students_roster": {
        const a=args as Parameters<typeof teacherStudentsRoster>[2];
        const result=await teacherStudentsRoster(db,teacherId,a);
        return {data:{students:result.students.map(safeStudentProfile),nextOffset:result.nextOffset}};
      }
      case "ccp_students_workplaces":
        return {data:await studentWorkplacesList(db,teacherId,args as Parameters<typeof studentWorkplacesList>[2])};
      case "ccp_students_profile": {
        const a=args as {studentId:string;includePrivate:boolean;confirmed?:boolean};
        const profile=await teacherStudentProfile(db,teacherId,a.studentId);
        return {data:a.includePrivate && a.confirmed ? profile : safeStudentProfile(profile)};
      }
      case "ccp_students_chess_history": {
        const a=args as {studentId:string;offset:number;limit:number};
        return {data:await teacherStudentChessHistory(db,teacherId,a.studentId,a)};
      }
      case "ccp_students_delete_impact": {
        const a=args as {studentId:string};
        return {data:await teacherStudentDeleteImpact(db,teacherId,a.studentId)};
      }
      case "ccp_students_delete": {
        const a=args as {studentId:string;expectedUpdatedAt:string};
        return {data:await teacherStudentDelete(db,teacherId,a.studentId,a.expectedUpdatedAt)};
      }
      case "ccp_students_archive_preview": {
        const arg=args as {studentId:string};
        return {data:await teacherStudentArchivePreview(db,teacherId,arg.studentId)};
      }
      case "ccp_students_profile_edit": {
        const a=args as {studentId:string;expectedUpdatedAt:string;changes:Parameters<typeof teacherStudentPatch>[3]};
        return {data:await teacherStudentPatch(db,teacherId,a.studentId,a.changes,a.expectedUpdatedAt)};
      }
      case "ccp_dashboard_summary": {
        const { workplaceId, date, homeworkAfter, closeReview, ratingFreshness, upcomingAfter } = args as z.infer<typeof teacherDashboardSummaryInput>;
        try{
          return {data:await teacherDashboardSummary(db,teacherId,workplaceId,date,homeworkAfter,closeReview,ratingFreshness,upcomingAfter)};
        }catch(error){
          if(error instanceof TeacherOverviewError && error.status===400)
            return {error:{code:"VALIDATION_ERROR",message:error.message}};
          throw error;
        }
      }
      case "ccp_professional_credit_expiry_get":
        return {data:await teacherProfessionalCreditExpiry(db,teacherId,args as z.infer<typeof professionalCreditExpiryInput>)};
      case "ccp_notifications_list":
        return { data: await teacherNotificationsList(db, teacherId) };
      case "ccp_notifications_mark_read": {
        const a = args as { id?: string; all?: boolean };
        try {
          return { data: await teacherNotificationsMarkRead(db, teacherId, a) };
        } catch (error) {
          if (error instanceof TeacherOverviewError) return { error: {
            code: error.status === 400 ? "VALIDATION_ERROR" : "DATABASE_ERROR",
            message: error.message,
          } };
          throw error;
        }
      }
      case "ccp_lessons_history_unified": {
        const a=args as Parameters<typeof teacherUnifiedLessonHistory>[2];
        return {data:await teacherUnifiedLessonHistory(db,teacherId,a)};
      }
      case "ccp_reports_workplace_summary": {
        const a = args as { workplaceId?: string|null; from: string; to: string; format: "json" | "csv" | "text"; outputLocale?:"en"|"he"|"ru" };
        try {
          const result = await workplaceTeachingReport(
            db,teacherId,a.workplaceId,a.from,a.to,a.outputLocale
          );
          if (a.format === "csv") return { data: { ...result, format: "csv", export: reportCsv(result.report,a.outputLocale) } };
          if (a.format === "text") return { data: { ...result, format: "text", export: reportText(result.report,a.outputLocale) } };
          return { data: result };
        } catch (error) {
          if (error instanceof ReportServiceError) return { error: {
            code: error.status === 404 ? "NOT_FOUND" : error.status === 400 ? "VALIDATION_ERROR" : "DATABASE_ERROR",
            message: error.status === 404 ? "Workplace not found" :
              error.status === 400 ? "Invalid report range or workplace" : "Report unavailable",
          } };
          throw error;
        }
      }
      case "ccp_chess_categories_create": {
        const a=args as {name:string;description?:string;sortOrder?:number};
        return {data:await chessCategoriesCreate(db,teacherId,a)};
      }
      case "ccp_chess_categories_update": {
        const a=args as {categoryId:string;name?:string;description?:string;sortOrder?:number};
        return {data:await chessCategoriesUpdate(db,teacherId,a.categoryId,a)};
      }
      case "ccp_chess_categories_delete_impact": {
        const a=args as {categoryId:string};
        return {data:await chessCategoriesDeleteImpact(db,teacherId,a.categoryId)};
      }
      case "ccp_chess_categories_delete": {
        const a=args as {categoryId:string;confirmed:true};
        return {data:await chessCategoriesDelete(db,teacherId,a.categoryId)};
      }
      case "ccp_chess_observations_update": {
        const a=args as {observationId:string;observation?:string;categoryId?:string;observedAt?:string};
        return {data:await chessObservationsUpdate(db,teacherId,a.observationId,a)};
      }
      case "ccp_material_links_unlink_impact": {
        const a=args as {linkId:string};
        return {data:await materialLinksUnlinkImpact(db,teacherId,a.linkId)};
      }
      case "ccp_material_links_unlink": {
        const a=args as Parameters<typeof materialLinksUnlink>[2];
        return {data:await materialLinksUnlink(db,teacherId,a)};
      }
      case "ccp_material_links_update": {
        const a=args as Parameters<typeof materialLinksUpdate>[2];
        return {data:await materialLinksUpdate(db,teacherId,a)};
      }
      case "ccp_chess_categories_list":
        return { data: await chessCategoriesList(db,teacherId) };
      case "ccp_chess_observations_list": {
        const a=args as {studentId:string;sessionId?:string};
        return { data: await chessObservationsList(db,teacherId,a.studentId,a.sessionId) };
      }
      case "ccp_chess_observations_propose": {
        const a=args as Parameters<typeof chessObservationsCreate>[2];
        return { data: await chessObservationsCreate(db,teacherId,a,"agent") };
      }
      case "ccp_materials_history_list": {
        const a=args as Parameters<typeof teacherMaterialHistory>[2];
        return {data:await teacherMaterialHistory(db,teacherId,a)};
      }
      case "ccp_materials_aggregate": {
        return {data:await teacherMaterialAggregate(db,teacherId,args as Parameters<typeof teacherMaterialAggregate>[2])};
      }
      case "ccp_material_defaults_list": {
        const a=args as Parameters<typeof teacherMaterialDefaultsList>[2];
        return {data:await teacherMaterialDefaultsList(db,teacherId,a)};
      }
      case "ccp_material_default_create": {
        return {data:await teacherMaterialDefaultCreate(db,teacherId,
          defaultCreateSchema.parse({...args,operation:"default.create"}))};
      }
      case "ccp_material_default_update": {
        return {data:await teacherMaterialDefaultUpdate(db,teacherId,
          defaultUpdateSchema.parse({...args,operation:"default.update"}))};
      }
      case "ccp_material_default_archive": {
        return {data:await teacherMaterialDefaultArchive(db,teacherId,
          defaultArchiveSchema.parse({...args,operation:"default.archive"}))};
      }
      case "ccp_materials_history_record": {
        const a=args as Parameters<typeof teacherMaterialRecord>[2];
        return {data:await teacherMaterialRecord(db,teacherId,a)};
      }
      case "ccp_materials_history_void": {
        const a=args as Parameters<typeof teacherMaterialVoid>[2];
        return {data:await teacherMaterialVoid(db,teacherId,a)};
      }
      case "ccp_materials_lesson_use_preview":
        return {data:await teacherMaterialInLessonPreview(db,teacherId,
          args as Parameters<typeof teacherMaterialInLessonPreview>[2])};
      case "ccp_materials_lesson_use_commit":
        return {data:await teacherMaterialInLessonCommit(db,teacherId,
          args as Parameters<typeof teacherMaterialInLessonCommit>[2])};
      case "ccp_material_links_list": {
        const a=args as Parameters<typeof materialLinksList>[2];
        return {data:await materialLinksList(db,teacherId,a)};
      }
      case "ccp_material_links_create": {
        const a=args as Parameters<typeof materialLinksCreate>[2];
        return {data:await materialLinksCreate(db,teacherId,a)};
      }
      case "ccp_workplaces_enrollments":
        return {data:await workplacesEnrollments(db,teacherId,(args as {workplaceId:string}).workplaceId)};
      case "ccp_workplaces_unenroll_preview": {
        const a=args as {workplaceId:string;studentId:string};
        return {data:await workplacesUnenrollPreview(db,teacherId,a.workplaceId,a.studentId)};
      }
      case "ccp_workplaces_unenroll":
        return {data:await workplacesUnenroll(db,args as Parameters<typeof workplacesUnenroll>[1])};
      case "ccp_schedule_day_preview":
        return {data:await teacherScheduleDayPreview(db,teacherId,
          args as Parameters<typeof teacherScheduleDayPreview>[2])};
      case "ccp_students_resolve": {
        const input=args as z.infer<typeof studentNamesResolveSchema>;
        return {data:await teacherStudentNamesResolve(db,teacherId,input.names,{outputLocale:input.outputLocale,includeArchived:input.includeArchived})};
      }
      case "ccp_lessons_capture_commit_with_chapter":
        return {data:await teacherAtomicLessonChapterCommit(db,teacherId,
          args as Parameters<typeof teacherAtomicLessonChapterCommit>[2])};
      case "ccp_lessons_capture_preview":
        return {data:await teacherLessonCapturePreview(db,teacherId,
          args as Parameters<typeof teacherLessonCapturePreview>[2])};
      case "ccp_lessons_completed_archived_recovery_preview":
        return {data:await teacherCompletedArchivedRecoveryPreview(db,teacherId,
          args as Parameters<typeof teacherCompletedArchivedRecoveryPreview>[2])};
      case "ccp_lessons_completed_archived_recovery_commit":
        return {data:await teacherCompletedArchivedRecoveryCommit(db,
          args as Parameters<typeof teacherCompletedArchivedRecoveryCommit>[1])};
      case "ccp_lessons_archived_recovery_preview":
        return {data:await teacherArchivedLessonRecoveryPreview(db,teacherId,
          args as Parameters<typeof teacherArchivedLessonRecoveryPreview>[2])};
      case "ccp_lessons_archived_recovery_commit":
        return {data:await teacherArchivedLessonRecoveryCommit(db,teacherId,
          args as Parameters<typeof teacherArchivedLessonRecoveryCommit>[2])};
      case "ccp_lessons_capture_completed":
        return {data:await teacherCompletedGroupCapture(db,teacherId,
          args as Parameters<typeof teacherCompletedGroupCapture>[2])};
      case "ccp_sessions_ad_hoc_create":
        return {data:await sessionsAdHocCreate(db,args as z.input<typeof adHocSessionCreateSchema>)};
      case "ccp_sessions_create":
        return {data:await coachingSuccessorCall(db,"session.create",args)};
      case "ccp_sessions_reschedule":
        return {data:await coachingSuccessorCall(db,"session.reschedule",args)};
      case "ccp_sessions_cancel": {
        const a=args as {changes:{status?:string};attendance:{status:string}[]};
        if(a.changes.status!=="cancelled"||!a.attendance.length||a.attendance.some(x=>["present","late"].includes(x.status)))
         return {error:{code:"VALIDATION_ERROR",message:"Review cancelled lesson and complete non-attending roster"}};
        return {data:await coachingSuccessorCall(db,"lesson.observe",args)};
      }
      case "ccp_sessions_edit":
        return {data:await coachingSuccessorCall(db,"lesson.observe",args)};
      case "ccp_sessions_complete": {
        return {data:await sessionsComplete(db,teacherId,args as LessonCompletionInput)};
      }
      case "ccp_sessions_roster_preview": {
         const a=args as z.infer<typeof dailyCloseRosterInput>;
         return {data:a.dailyWorkplaceId===undefined
           ?await teacherSessionRosterPreview(db,teacherId,a.sessionId)
           :await teacherDailyClosePreview(db,teacherId,a.sessionId,a.dailyWorkplaceId)};
       }
       case "ccp_sessions_roster_correct": {
         const {sessionId,...input}=args as z.input<typeof rosterCorrectionSchema>;
         return {data:await teacherSessionRosterCorrect(db,teacherId,sessionId,input)};
       }
       case "ccp_sessions_roster_revisions_list": {
         const a=args as {sessionId:string;includePrivate:boolean;confirmed?:boolean};
         return {data:await teacherSessionRosterAudit(db,teacherId,a.sessionId,
           a.includePrivate&&a.confirmed===true)};
       }
       case "ccp_sessions_details": {
        const data=await sessionsDetails(db,teacherId,(args as {sessionId:string}).sessionId);
        return data?{data}:{error:{code:"NOT_FOUND",message:"Lesson not found"}};
      }
      case "ccp_workplaces_list":
        return { data: await workplacesList(db, teacherId) };
      case "ccp_students_lifecycle_preview":
        return {data:await studentLifecyclePreview(db,teacherId,
          args as Parameters<typeof studentLifecyclePreview>[2])};
      case "ccp_students_lifecycle_commit":
        return {data:await studentLifecycleCommit(db,teacherId,
          args as Parameters<typeof studentLifecycleCommit>[2])};
      case "ccp_students_search": {
        const a = args as {query:string};
        const result = await teacherStudentsRoster(db,teacherId,{query:a.query,includeArchived:true,limit:100});
        const rows = result.students;
        const norm = (v:string) => v.normalize("NFC").toLocaleLowerCase();
        const exact = rows.filter(row => norm(row.name)===norm(a.query) ||
          (row.name_aliases as string[]).some(alias=>norm(alias)===norm(a.query)));
        if (exact.length > 1) return {error:{code:"NEEDS_RESOLUTION",
          message:"Multiple students share this name or alias. Ask for a stable student ID.",
          candidates:exact.map(row=>({id:row.id,name:row.name}))}};
        return {data:rows.map(safeStudentProfile)};
      }
      case "ccp_groups_list":
        return { data: await groupsList(db, teacherId) };
      case "ccp_groups_members":
        return {data:await groupsMembers(db,args as Parameters<typeof groupsMembers>[1])};
      case "ccp_groups_enroll":
        return {data:await groupsEnroll(db,args as Parameters<typeof groupsEnroll>[1],clientId)};
      case "ccp_groups_unenroll":
        return {data:await groupsUnenroll(db,args as Parameters<typeof groupsUnenroll>[1],clientId)};
      case "ccp_sessions_list": {
        const a = args as {query?:string;workplaceId?:string|null};
        const sessions = await sessionsList(db, teacherId,a.workplaceId);
        const filtered = sessions?.filter((s: {title:string;workplace_id:string}) =>
          (!a.query || s.title.toLocaleLowerCase().includes(a.query.toLocaleLowerCase()))) ?? [];
        if (a.query) {
          const exact = filtered.filter((s: {title:string}) =>
            s.title.toLocaleLowerCase() === a.query!.toLocaleLowerCase());
          if (exact.length > 1) return { error: { code: "NEEDS_RESOLUTION",
            message: "Multiple sessions match. Choose by date, workplace and stable ID.",
            candidates: exact.map((s: {id:string;title:string;starts_at:string}) =>
              ({ id: s.id, title: s.title, startsAt: s.starts_at })),
          } };
        }
        // The shared read contains the revision of the exact returned row.
        // A second revision read could falsely authorize edits to a changed record.
        return {data:filtered};
      }
      case "ccp_sessions_participants":
        return { data: await sessionsParticipants(db, teacherId, (args as {sessionId:string}).sessionId) };
      case "ccp_attendance_preview": {
        const sid = (args as {sessionId:string}).sessionId;
        const [roster, register] = await Promise.all([
          sessionsParticipants(db, teacherId, sid),
          attendanceList(db, teacherId, sid),
        ]);
        return { data: { sessionId: sid, participants: roster, attendance: register,
          requiresConfirmation: true, bulkCommitAvailable: true } };
      }
      case "ccp_attendance_record": {
        const {sessionId,...row}=args as CanonicalAttendanceSetInput&{sessionId:string};
        return {data:await canonicalAttendanceSet(db,teacherId,sessionId,row)};
      }
      case "ccp_attendance_bulk_record":
        return {data:await attendanceBulkRecord(db,teacherId,
          args as import("@/lib/lesson-completion").AttendanceBulkRecordInput)};
      case "ccp_sessions_note_update": {
        const a=args as {sessionId:string;lessonNote:string;expectedUpdatedAt:string;idempotencyKey:string};
        const updated=await sessionsUpdate(db,teacherId,a.sessionId,{
          lessonNote:a.lessonNote,expectedUpdatedAt:a.expectedUpdatedAt,
          requestId:a.idempotencyKey,confirmed:true,
        });
        return {data:{operation:"sessions.note.update",sessionId:a.sessionId,
          revision:updated.updated_at,idempotencyKey:a.idempotencyKey}};
      }
    }
    return { error: { code: "NOT_FOUND", message: "Unknown tool" } };
  } catch (error) {
    if (error instanceof TrainingPlanError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof PrivateLearnerReportError || error instanceof LearnerReportPreviewError || error instanceof LearnerEvidenceError || error instanceof CoachBriefingError || error instanceof DailyPreparationError || error instanceof DailyCloseError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof OccurrenceRosterError || error instanceof CustomRatingError || error instanceof StudentJournalError || error instanceof RecordingDraftError || error instanceof LessonHandoverError || error instanceof UnifiedHistoryError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof MaterialDefaultError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof AssignmentServiceError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof StudyPreferenceError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof StudentRatingError||error instanceof StudyIndexError||
        error instanceof ChapterEvidenceError||error instanceof PuzzleSeriesError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof PuzzleReviewError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof LessonTimingError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof MaterialInLessonError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof CompletedGroupCaptureError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof AtomicLessonChapterError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof LessonCapturePreviewError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof MaterialCatalogError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof MaterialHistoryError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof BulkLifecycleError||error instanceof HistoricalImportError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof SpreadsheetImportError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof TeacherTransferError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof ManualPaymentError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof CreditServiceError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof ConnectionError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof InvoiceSendPreviewError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof InvoiceActionError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof TeacherBillingError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof TeacherProfileError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof CalendarFeedTokenError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof TeacherEventError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof CanonicalAttendanceError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof SessionNoteError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof CanonicalPrivateSessionError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof ProfessionalOccurrenceCancellationError || error instanceof ProfessionalOccurrenceMoveError || error instanceof ProfessionalRecurrenceError || error instanceof CanonicalSlotError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof PayerAssignmentError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof FederationError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof SuccessorCommandError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof FinanceLedgerError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof WorkplaceContextError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof PortalGrantError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof ContactServiceError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof LichessPuzzleError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof ImageFenError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof LichessConnectionError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof TeacherSkillsError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof StudentProfileError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof SessionRosterCorrectionError)
      return {error:{code:error.code,message:error.message}};
    if(error instanceof CompletedArchivedRecoveryError)
      return {error:{code:error.code,message:error.message}};
    if (error instanceof CoachError)
      return { error: { code: error.code, message: error.message } };
    return { error: { code: "DATABASE_ERROR", message: "Operation failed" } };
  }
}
