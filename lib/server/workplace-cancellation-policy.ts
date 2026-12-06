import {z} from "zod";

/** NULL means inherit the teacher's typed default. Zero is an override. */
export const workplaceCancellationWindowInput=z.number().int().min(0).max(8760).nullable();
export type CancellationPolicySnapshotOrigin="observed"|"restored_unverified";

/** Operational metadata, independent of compensation and lesson defaults. */
export const workplaceOperationalFields={
 operationalType:z.string().trim().min(1).max(80).nullable().optional(),
 coachingContactId:z.string().uuid().nullable().optional(),
 coachingNotes:z.string().max(5000).optional(),
};
