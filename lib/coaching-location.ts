import {z} from "zod";

export const coachingLocationSchema=z.object({
 kind:z.enum(["physical_venue","student_home","coach_home","online","telephone","other","unspecified"]),
 delivery_mode:z.enum(["in_person","video","telephone","hybrid","other","unspecified"]),
 label:z.string().trim().min(1).max(160).nullable(),
 address:z.string().trim().min(1).max(1000).nullable(),
 remote_platform:z.string().trim().min(1).max(120).nullable(),
 meeting_url:z.url().max(2048).refine(v=>v.startsWith("https://")).nullable(),
}).strict();
export type CoachingLocation=z.infer<typeof coachingLocationSchema>;
