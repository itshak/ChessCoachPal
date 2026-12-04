-- Pinned supported currency exponent contract (minor units, no FX).
CREATE FUNCTION public.ccp_currency_exponent(p_currency text)
RETURNS integer LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $currency_exponent$
 SELECT CASE
  WHEN p_currency IN ('BIF','CLP','DJF','GNF','ISK','JPY','KMF','KRW','PYG','RWF','UGX','VND','VUV','XAF','XOF','XPF') THEN 0
  WHEN p_currency IN ('AED','AFN','ALL','AMD','ANG','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BGN','BMD','BND','BOB','BRL','BSD','BTN','BWP','BYN','BZD','CAD','CDF','CHF','CNY','COP','CRC','CUP','CVE','CZK','DKK','DOP','DZD','EGP','ERN','ETB','EUR','FJD','FKP','GBP','GEL','GHS','GIP','GMD','GTQ','GYD','HKD','HNL','HTG','HUF','IDR','ILS','INR','IRR','JMD','KES','KGS','KHR','KPW','KYD','KZT','LAK','LBP','LKR','LRD','LSL','MAD','MDL','MGA','MKD','MMK','MNT','MOP','MRU','MUR','MVR','MWK','MXN','MYR','MZN','NAD','NGN','NIO','NOK','NPR','NZD','PAB','PEN','PGK','PHP','PKR','PLN','QAR','RON','RSD','RUB','SAR','SBD','SCR','SDG','SEK','SGD','SHP','SLE','SOS','SRD','SSP','STN','SVC','SYP','SZL','THB','TJS','TMT','TOP','TRY','TTD','TWD','TZS','UAH','USD','UYU','UZS','VES','WST','XCD','XCG','XSU','YER','ZAR','ZMW','ZWG') THEN 2
  WHEN p_currency IN ('BHD','IQD','JOD','KWD','LYD','OMR','TND') THEN 3
  ELSE NULL END
$currency_exponent$;
REVOKE ALL ON FUNCTION public.ccp_currency_exponent(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_currency_exponent(text) TO authenticated,service_role;
-- Physical schema construction input, NOT a migration and NOT an installed
-- database schema. These definitions replace the affected CREATE TABLE /
-- ALTER TABLE / FK / ACL sections of the single canonical fresh baseline.
-- The unchanged teacher, workplace, student, contact, group, enrollment,
-- billing-account and receipt identities must precede this section.
-- Do not execute against an existing database. Do not activate until every
-- dependent routine, manifest, generated type and fixture is reconciled.
-- No legacy rate columns, invoice payments table, or compatibility views.

CREATE TYPE public.coaching_location_kind AS ENUM
 ('physical_venue','student_home','coach_home','online','telephone','other','unspecified');
CREATE TYPE public.coaching_delivery_mode AS ENUM
 ('in_person','video','telephone','hybrid','other','unspecified');
CREATE TYPE public.coaching_participation_mode AS ENUM
 ('in_person','video','telephone','other','mixed','unknown');
CREATE TYPE public.coaching_default_resolution AS ENUM
 ('inherit','specified','unspecified');
CREATE TYPE public.coaching_context_source AS ENUM
 ('occurrence','series','group','student_workplace','student','workplace','unspecified');
CREATE TYPE public.coaching_observation_origin AS ENUM
 ('unknown','teacher_observed','teacher_confirmed_planned','restored_unverified','contact_reported');
CREATE TYPE public.coaching_location AS (
 kind public.coaching_location_kind,
 delivery_mode public.coaching_delivery_mode,
 label text,
 address text,
 remote_platform text,
 meeting_url text
);

-- The composite is a typed value, not a separately mutable venue catalogue.
-- Null on a default means inherit; an explicit unspecified value stops fallback.
CREATE FUNCTION public.ccp_coaching_location_valid(p public.coaching_location)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
SET search_path=pg_catalog,public AS $location$
 SELECT coalesce(
   (p).kind IS NOT NULL AND (p).delivery_mode IS NOT NULL
   AND ((p).label IS NULL OR length(btrim((p).label)) BETWEEN 1 AND 160)
   AND ((p).address IS NULL OR length(btrim((p).address)) BETWEEN 1 AND 1000)
   AND ((p).remote_platform IS NULL OR length(btrim((p).remote_platform)) BETWEEN 1 AND 120)
   AND ((p).meeting_url IS NULL OR
        (length((p).meeting_url)<=2048 AND (p).meeting_url ~ '^https://[^[:space:]]+$'))
   AND ((p).kind NOT IN ('online','telephone','unspecified') OR (p).address IS NULL)
   AND ((p).delivery_mode NOT IN ('in_person','telephone','unspecified') OR
        ((p).remote_platform IS NULL AND (p).meeting_url IS NULL))
   AND ((p).kind<>'unspecified' OR
        ((p).label IS NULL AND (p).address IS NULL))
   AND ((p).kind<>'online' OR (p).delivery_mode IN ('video','other','unspecified'))
   AND ((p).kind<>'telephone' OR (p).delivery_mode IN ('telephone','other','unspecified'))
 ,false)
$location$;

CREATE FUNCTION public.ccp_coaching_duration_default_valid(
 p_resolution public.coaching_default_resolution,p_minutes integer
) RETURNS boolean LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog,public AS $duration$
 SELECT coalesce(
   CASE WHEN p_resolution='specified' THEN p_minutes BETWEEN 15 AND 480
        WHEN p_resolution IN ('inherit','unspecified') THEN p_minutes IS NULL
        ELSE false END,false)
$duration$;

-- These additions are composed into the existing authoritative identities;
-- they do not create a parallel workplace, group, student or membership.
ALTER TABLE public.workplaces
 ADD COLUMN default_location public.coaching_location,
 ADD COLUMN coaching_defaults_revision bigint NOT NULL DEFAULT 1 CHECK(coaching_defaults_revision>0),
 ADD COLUMN default_duration_resolution public.coaching_default_resolution NOT NULL DEFAULT 'inherit',
 ADD COLUMN default_duration_minutes integer,
 ADD COLUMN coaching_contact_id uuid,
 ADD COLUMN coaching_notes text NOT NULL DEFAULT '' CHECK(length(coaching_notes)<=5000),
 ADD COLUMN operational_type text CHECK(operational_type IS NULL OR length(btrim(operational_type)) BETWEEN 1 AND 80),
 ADD CONSTRAINT workplaces_coaching_location CHECK(default_location IS NOT DISTINCT FROM NULL OR public.ccp_coaching_location_valid(default_location)),
 ADD CONSTRAINT workplaces_coaching_duration CHECK(public.ccp_coaching_duration_default_valid(default_duration_resolution,default_duration_minutes)),
 ADD CONSTRAINT workplaces_coaching_contact_fk FOREIGN KEY(coaching_contact_id,teacher_id)
 REFERENCES public.contacts(id,teacher_id) ON DELETE RESTRICT;
ALTER TABLE public.class_groups
 ADD COLUMN default_location public.coaching_location,
 ADD COLUMN coaching_defaults_revision bigint NOT NULL DEFAULT 1 CHECK(coaching_defaults_revision>0),
 ADD COLUMN default_duration_resolution public.coaching_default_resolution NOT NULL DEFAULT 'inherit',
 ADD COLUMN default_duration_minutes integer,
 ADD CONSTRAINT groups_coaching_location CHECK(default_location IS NOT DISTINCT FROM NULL OR public.ccp_coaching_location_valid(default_location)),
 ADD CONSTRAINT groups_coaching_duration CHECK(public.ccp_coaching_duration_default_valid(default_duration_resolution,default_duration_minutes));
ALTER TABLE public.students
 ADD COLUMN default_location public.coaching_location,
 ADD COLUMN coaching_defaults_revision bigint NOT NULL DEFAULT 1 CHECK(coaching_defaults_revision>0),
 ADD COLUMN default_duration_resolution public.coaching_default_resolution NOT NULL DEFAULT 'inherit',
 ADD COLUMN default_duration_minutes integer,
 ADD CONSTRAINT students_coaching_location CHECK(default_location IS NOT DISTINCT FROM NULL OR public.ccp_coaching_location_valid(default_location)),
 ADD CONSTRAINT students_coaching_duration CHECK(public.ccp_coaching_duration_default_valid(default_duration_resolution,default_duration_minutes));
ALTER TABLE public.workplace_enrollments
 ADD COLUMN default_location public.coaching_location,
 ADD COLUMN coaching_defaults_revision bigint NOT NULL DEFAULT 1 CHECK(coaching_defaults_revision>0),
 ADD COLUMN default_duration_resolution public.coaching_default_resolution NOT NULL DEFAULT 'inherit',
 ADD COLUMN default_duration_minutes integer,
 ADD CONSTRAINT enrollment_coaching_location CHECK(default_location IS NOT DISTINCT FROM NULL OR public.ccp_coaching_location_valid(default_location)),
 ADD CONSTRAINT enrollment_coaching_duration CHECK(public.ccp_coaching_duration_default_valid(default_duration_resolution,default_duration_minutes));

-- Canonical recurring segment, for either a private learner or a group.
-- Root is a retained slot row, not a second schedule table. Writers assign
-- id and series_id together for a new root. Existing exception records must
-- point to this same root/local-date identity after integration.
CREATE TABLE public.lesson_slots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 workplace_id uuid NOT NULL,
 student_id uuid,
 group_id uuid,
 scope_kind text GENERATED ALWAYS AS
  (CASE WHEN student_id IS NOT NULL THEN 'private' ELSE 'group' END) STORED,
 scope_id uuid GENERATED ALWAYS AS (coalesce(student_id,group_id)) STORED,
 series_id uuid NOT NULL,
 day_of_week integer NOT NULL CHECK(day_of_week BETWEEN 0 AND 6),
 start_time time NOT NULL,
 duration_resolution public.coaching_default_resolution NOT NULL DEFAULT 'inherit',
 duration_minutes integer,
 default_location public.coaching_location,
 coaching_defaults_revision bigint NOT NULL DEFAULT 1 CHECK(coaching_defaults_revision>0),
 start_date date NOT NULL,
 end_date date,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,workplace_id),
 UNIQUE(id,teacher_id,workplace_id,scope_kind,scope_id),
 FOREIGN KEY(workplace_id,teacher_id) REFERENCES public.workplaces(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(group_id,teacher_id,workplace_id)
  REFERENCES public.class_groups(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(series_id,teacher_id,workplace_id,scope_kind,scope_id)
  REFERENCES public.lesson_slots(id,teacher_id,workplace_id,scope_kind,scope_id)
  DEFERRABLE INITIALLY DEFERRED,
 CHECK((student_id IS NULL)<>(group_id IS NULL)),
 CHECK(public.ccp_coaching_duration_default_valid(duration_resolution,duration_minutes)),
 CHECK(default_location IS NOT DISTINCT FROM NULL OR public.ccp_coaching_location_valid(default_location)),
 CHECK(end_date IS NULL OR end_date>=start_date),
 EXCLUDE USING gist(teacher_id WITH =,series_id WITH =,daterange(start_date,end_date,'[]') WITH &&)
  WHERE(active) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX lesson_slots_owner_series_idx ON public.lesson_slots(teacher_id,series_id,start_date,id);
CREATE INDEX lesson_slots_owner_group_idx ON public.lesson_slots(teacher_id,group_id) WHERE group_id IS NOT NULL;
CREATE INDEX lesson_slots_owner_student_idx ON public.lesson_slots(teacher_id,student_id) WHERE student_id IS NOT NULL;

CREATE TABLE public.teaching_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 workplace_id uuid NOT NULL,
 student_id uuid,
 group_id uuid,
 roster_mode text NOT NULL DEFAULT 'standard' CHECK(roster_mode IN ('standard','ad_hoc')),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 160),
 starts_at timestamptz NOT NULL CHECK(isfinite(starts_at)),
 duration_minutes integer NOT NULL CHECK(duration_minutes BETWEEN 15 AND 480),
 local_timezone text NOT NULL CHECK(length(local_timezone) BETWEEN 1 AND 80),
 planned_location public.coaching_location NOT NULL,
 planned_location_source public.coaching_context_source NOT NULL,
 planned_location_source_id uuid,
 planned_location_source_revision bigint CHECK(planned_location_source_revision>0),
 planned_duration_source public.coaching_context_source NOT NULL,
 planned_duration_source_id uuid,
 planned_duration_source_revision bigint CHECK(planned_duration_source_revision>0),
 instructor_outcome text NOT NULL DEFAULT 'unknown' CHECK(instructor_outcome IN ('unknown','worked','available','not_performed')),
 instructor_outcome_origin text NOT NULL DEFAULT 'unknown' CHECK(instructor_outcome_origin IN ('unknown','teacher_observed','restored_unverified')),
 instructor_outcome_note text NOT NULL DEFAULT '' CHECK(length(instructor_outcome_note)<=1000),
 instructor_outcome_recorded_at timestamptz,
 instructor_outcome_recorded_by uuid,
 financial_service_date_basis text CHECK(financial_service_date_basis IN ('planned','actual')),
 actual_starts_at timestamptz CHECK(actual_starts_at IS NULL OR isfinite(actual_starts_at)),
 actual_start_origin public.coaching_observation_origin NOT NULL DEFAULT 'unknown',
 actual_duration_minutes integer CHECK(actual_duration_minutes BETWEEN 1 AND 480),
 actual_duration_origin public.coaching_observation_origin NOT NULL DEFAULT 'unknown',
 actual_location public.coaching_location,
 actual_location_origin public.coaching_observation_origin NOT NULL DEFAULT 'unknown',
 status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','completed','cancelled')),
 lesson_note text NOT NULL DEFAULT '' CHECK(length(lesson_note)<=10000),
 request_id uuid,
 slot_id uuid,
 source_series_id uuid,
 slot_occurrence_date date,
 rescheduled_from_date date,
 makeup_for_session_id uuid,
 makeup_for_student_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,workplace_id),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(workplace_id,teacher_id) REFERENCES public.workplaces(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(group_id,teacher_id,workplace_id) REFERENCES public.class_groups(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(slot_id,teacher_id,workplace_id) REFERENCES public.lesson_slots(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(source_series_id,teacher_id,workplace_id) REFERENCES public.lesson_slots(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 CHECK((roster_mode='standard' AND ((group_id IS NULL)<>(student_id IS NULL))) OR
       (roster_mode='ad_hoc' AND group_id IS NULL AND student_id IS NULL)),
 CHECK(public.ccp_coaching_location_valid(planned_location)),
 CHECK((planned_location_source IN ('occurrence','unspecified') AND num_nonnulls(planned_location_source_id,planned_location_source_revision)=0)
    OR (planned_location_source NOT IN ('occurrence','unspecified') AND num_nonnulls(planned_location_source_id,planned_location_source_revision)=2)),
 CHECK((planned_duration_source IN ('occurrence','unspecified') AND num_nonnulls(planned_duration_source_id,planned_duration_source_revision)=0)
    OR (planned_duration_source NOT IN ('occurrence','unspecified') AND num_nonnulls(planned_duration_source_id,planned_duration_source_revision)=2)),
 CHECK(actual_location IS NOT DISTINCT FROM NULL OR public.ccp_coaching_location_valid(actual_location)),
 CHECK(actual_start_origin<>'contact_reported' AND actual_duration_origin<>'contact_reported' AND actual_location_origin<>'contact_reported'),
 CHECK((actual_starts_at IS NULL)=(actual_start_origin='unknown')),
 CHECK((actual_duration_minutes IS NULL)=(actual_duration_origin='unknown')),
 CHECK((actual_location IS NOT DISTINCT FROM NULL)=(actual_location_origin='unknown')),
 CHECK((instructor_outcome='unknown')=(instructor_outcome_origin='unknown')),
 CHECK((instructor_outcome='unknown' AND instructor_outcome_recorded_at IS NULL AND instructor_outcome_recorded_by IS NULL AND instructor_outcome_note='')
   OR (instructor_outcome<>'unknown' AND instructor_outcome_recorded_at IS NOT NULL AND instructor_outcome_recorded_by IS NOT NULL AND instructor_outcome_recorded_by=teacher_id)),
 CHECK(instructor_outcome='unknown' OR status IN ('completed','cancelled')),
 CHECK(instructor_outcome<>'worked' OR status='completed'),
 CHECK(instructor_outcome<>'not_performed' OR actual_duration_minutes IS NULL),
 CHECK(financial_service_date_basis<>'actual' OR actual_start_origin IN ('teacher_observed','teacher_confirmed_planned')),
 CHECK(actual_start_origin<>'teacher_confirmed_planned' OR actual_starts_at=starts_at),
 CHECK(actual_duration_origin<>'teacher_confirmed_planned' OR actual_duration_minutes=duration_minutes),
 CHECK(actual_location_origin<>'teacher_confirmed_planned' OR actual_location IS NOT DISTINCT FROM planned_location),
 CHECK(status='completed' OR (status='cancelled' AND instructor_outcome='available')
   OR (actual_starts_at IS NULL AND actual_duration_minutes IS NULL AND actual_location IS NOT DISTINCT FROM NULL)),
 CHECK(slot_id IS NULL OR source_series_id IS NOT NULL),
 CHECK((source_series_id IS NULL)=(slot_occurrence_date IS NULL)),
 CHECK(source_series_id IS NULL OR (roster_mode='standard' AND makeup_for_session_id IS NULL)),
 CHECK((makeup_for_session_id IS NULL)=(makeup_for_student_id IS NULL)),
 CHECK(makeup_for_session_id IS NULL OR makeup_for_session_id<>id)
);
CREATE UNIQUE INDEX teaching_sessions_one_series_occurrence
 ON public.teaching_sessions(teacher_id,source_series_id,slot_occurrence_date) WHERE source_series_id IS NOT NULL;
CREATE INDEX teaching_sessions_owner_start_idx ON public.teaching_sessions(teacher_id,starts_at DESC);
CREATE INDEX teaching_sessions_owner_workplace_start_idx ON public.teaching_sessions(teacher_id,workplace_id,starts_at);
CREATE INDEX teaching_sessions_owner_group_idx ON public.teaching_sessions(teacher_id,group_id) WHERE group_id IS NOT NULL;
CREATE INDEX teaching_sessions_owner_student_idx ON public.teaching_sessions(teacher_id,student_id) WHERE student_id IS NOT NULL;

CREATE TABLE public.session_participants (
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 session_id uuid NOT NULL,
 student_id uuid NOT NULL,
 sponsor_billing_review_required boolean NOT NULL DEFAULT false,
 current_financial_decision_id uuid,
 PRIMARY KEY(session_id,student_id),
 UNIQUE(session_id,student_id,teacher_id),
 FOREIGN KEY(session_id,teacher_id) REFERENCES public.teaching_sessions(id,teacher_id) ON DELETE CASCADE,
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT
);
CREATE INDEX session_participants_owner_student_idx ON public.session_participants(teacher_id,student_id,session_id);
ALTER TABLE public.teaching_sessions
 ADD CONSTRAINT teaching_sessions_makeup_source_fk
 FOREIGN KEY(makeup_for_session_id,makeup_for_student_id,teacher_id)
 REFERENCES public.session_participants(session_id,student_id,teacher_id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE public.session_attendance (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 session_id uuid NOT NULL,
 student_id uuid NOT NULL,
 status text NOT NULL CHECK(status IN ('present','late','absent','excused','student_cancelled','teacher_cancelled')),
 status_origin public.coaching_observation_origin NOT NULL CHECK(status_origin IN ('teacher_observed','restored_unverified','contact_reported')),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=5000),
 actual_delivery_mode public.coaching_participation_mode,
 actual_attended_minutes integer CHECK(actual_attended_minutes BETWEEN 0 AND 480),
 delivery_provider text CHECK(delivery_provider IS NULL OR length(btrim(delivery_provider)) BETWEEN 1 AND 120),
 private_location_note text CHECK(private_location_note IS NULL OR length(private_location_note)<=1000),
 left_early boolean,
 delivery_origin public.coaching_observation_origin NOT NULL DEFAULT 'unknown',
 duration_origin public.coaching_observation_origin NOT NULL DEFAULT 'unknown',
 notice_at timestamptz,
 cancelled_by text,
 cancel_reason text NOT NULL DEFAULT '' CHECK(length(cancel_reason)<=1000),
 marked_at timestamptz,
 marked_by uuid,
 updated_at timestamptz NOT NULL DEFAULT now(),
 cancellation_window_hours_snapshot integer,
 cancellation_session_starts_at_snapshot timestamptz,
 cancellation_timely_earns_makeup_snapshot boolean,
 cancellation_late_earns_makeup_snapshot boolean,
 cancellation_policy_snapshot_origin text,
 makeup_eligible_snapshot boolean,
 makeup_expires_at_snapshot timestamptz,
 makeup_policy_snapshot_origin text CHECK(makeup_policy_snapshot_origin IN ('observed','restored_unverified')),
 CHECK((makeup_policy_snapshot_origin IS NULL AND makeup_eligible_snapshot IS NULL AND makeup_expires_at_snapshot IS NULL)
   OR (makeup_policy_snapshot_origin IS NOT NULL AND makeup_eligible_snapshot IS NOT NULL)),
 CHECK(makeup_expires_at_snapshot IS NULL OR isfinite(makeup_expires_at_snapshot)),
 cancellation_was_timely_snapshot boolean GENERATED ALWAYS AS
  (CASE WHEN cancellation_policy_snapshot_origin IS NOT NULL THEN
    cancellation_session_starts_at_snapshot-notice_at >= cancellation_window_hours_snapshot*interval '1 hour'
   END) STORED,
 UNIQUE(id,teacher_id),
 UNIQUE(session_id,student_id),
 FOREIGN KEY(session_id,student_id,teacher_id)
  REFERENCES public.session_participants(session_id,student_id,teacher_id) ON DELETE CASCADE,
 CHECK(
   (status IN ('present','late') AND actual_delivery_mode IS NOT NULL AND
    (actual_attended_minutes IS NULL OR actual_attended_minutes>0) AND
    (delivery_provider IS NULL OR actual_delivery_mode IN ('video','telephone','mixed','other')))
   OR
   (status NOT IN ('present','late') AND actual_delivery_mode IS NULL AND
    actual_attended_minutes IS NOT NULL AND actual_attended_minutes=0 AND
    delivery_provider IS NULL AND private_location_note IS NULL AND left_early IS NULL)
 ),
 CHECK(delivery_origin<>'contact_reported' AND duration_origin<>'contact_reported'),
 CHECK((status IN ('present','late') AND
    ((actual_delivery_mode='unknown')=(delivery_origin='unknown')) AND
    ((actual_attended_minutes IS NULL)=(duration_origin='unknown')))
   OR (status NOT IN ('present','late') AND delivery_origin='unknown' AND duration_origin='unknown')),
 CHECK(status_origin<>'contact_reported' OR status='student_cancelled'),
 CHECK((status='student_cancelled' AND cancelled_by='student' AND notice_at IS NOT NULL)
   OR (status='teacher_cancelled' AND cancelled_by='teacher')
   OR (status NOT IN ('student_cancelled','teacher_cancelled') AND cancelled_by IS NULL AND notice_at IS NULL AND cancel_reason='')),
 CHECK(
  (cancellation_policy_snapshot_origin IS NULL AND num_nonnulls(cancellation_window_hours_snapshot,
   cancellation_session_starts_at_snapshot,cancellation_timely_earns_makeup_snapshot,cancellation_late_earns_makeup_snapshot)=0)
  OR (cancellation_policy_snapshot_origin IN ('observed','restored_unverified') AND status='student_cancelled'
   AND notice_at IS NOT NULL AND isfinite(notice_at)
   AND num_nonnulls(cancellation_window_hours_snapshot,cancellation_session_starts_at_snapshot,
    cancellation_timely_earns_makeup_snapshot,cancellation_late_earns_makeup_snapshot)=4
   AND cancellation_window_hours_snapshot>=0 AND isfinite(cancellation_session_starts_at_snapshot))
 )
);
CREATE INDEX session_attendance_owner_session_idx ON public.session_attendance(teacher_id,session_id);
CREATE INDEX session_attendance_owner_student_idx ON public.session_attendance(teacher_id,student_id);

-- Scope identity and independently dated immutable terms. No model/rate on
-- the agreement header. Payment arrangement kind is independent of payer
-- assignment; the latter remains in student_billing_assignments.
CREATE TYPE public.coaching_agreement_role AS ENUM ('coach_earning','participant_charge');
CREATE TYPE public.coaching_payer_mode AS ENUM ('assignment','coach_counterparty','exact','collective','none');
CREATE TYPE public.coaching_agreement_model AS ENUM
 ('coach_compensation','per_lesson','prepaid','monthly','term','waived','custom_fixed','unpaid');
CREATE TYPE public.coaching_hourly_basis AS ENUM ('instructor_actual','participant_actual','contracted_duration');
CREATE TYPE public.coaching_component_kind AS ENUM
 ('hourly','per_session','per_student','fixed_period','fixed_course','revenue_share','travel_fee');
CREATE TYPE public.coaching_component_role AS ENUM ('standalone','base','extra');
CREATE TYPE public.coaching_component_eligibility AS ENUM
 ('all_qualifying','teacher_selected','after_period_minutes','after_period_sessions');
CREATE TYPE public.coaching_period_cadence AS ENUM ('calendar_month','contract_period');
CREATE TYPE public.coaching_revenue_basis AS ENUM ('allocated_native_receipts','verified_external_total');

CREATE TABLE public.compensation_agreements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 workplace_id uuid NOT NULL,
 student_id uuid,
 group_id uuid,
 series_id uuid,
 exact_session_id uuid,
 agreement_role public.coaching_agreement_role NOT NULL,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,workplace_id,agreement_role),
 FOREIGN KEY(workplace_id,teacher_id) REFERENCES public.workplaces(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(group_id,teacher_id,workplace_id) REFERENCES public.class_groups(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(series_id,teacher_id,workplace_id) REFERENCES public.lesson_slots(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(exact_session_id,teacher_id,workplace_id) REFERENCES public.teaching_sessions(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(exact_session_id,student_id,teacher_id) REFERENCES public.session_participants(session_id,student_id,teacher_id) ON DELETE RESTRICT,
 CHECK(
  (exact_session_id IS NULL AND num_nonnulls(student_id,group_id,series_id)<=1)
  OR (exact_session_id IS NOT NULL AND group_id IS NULL AND series_id IS NULL
    AND ((agreement_role='coach_earning' AND student_id IS NULL)
      OR (agreement_role='participant_charge' AND student_id IS NOT NULL)))
 )
);
CREATE INDEX compensation_agreements_owner_scope_idx
 ON public.compensation_agreements(teacher_id,workplace_id,agreement_role,status,group_id,student_id,series_id,exact_session_id);

CREATE TABLE public.compensation_agreement_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 agreement_id uuid NOT NULL,
 workplace_id uuid NOT NULL,
 agreement_role public.coaching_agreement_role NOT NULL,
 revision bigint NOT NULL CHECK(revision>=1),
 billing_account_id uuid,
 payer_mode public.coaching_payer_mode NOT NULL,
 currency text NOT NULL CHECK(public.ccp_currency_exponent(currency) IS NOT NULL),
 currency_exponent integer GENERATED ALWAYS AS (public.ccp_currency_exponent(currency)) STORED NOT NULL,
 model public.coaching_agreement_model NOT NULL,
 effective_from date NOT NULL,
 effective_to date,
 period_start date,
 period_end date,
 terms_note text NOT NULL DEFAULT '' CHECK(length(terms_note)<=5000),
 credit_selection_policy text CHECK(credit_selection_policy IN ('explicit','earliest_expiry_then_oldest')),
 bill_instructor_work boolean NOT NULL DEFAULT true,
 bill_instructor_availability boolean NOT NULL DEFAULT false,
 bill_attended boolean NOT NULL DEFAULT true,
 bill_no_show boolean NOT NULL DEFAULT false,
 bill_timely_student_cancel boolean NOT NULL DEFAULT false,
 bill_late_student_cancel boolean NOT NULL DEFAULT false,
 bill_teacher_cancel boolean NOT NULL DEFAULT false,
 bill_makeup boolean NOT NULL DEFAULT false,
 approval_request_id uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,agreement_id),
 UNIQUE(id,teacher_id,workplace_id,currency),
 UNIQUE(teacher_id,agreement_id,revision),
 UNIQUE(teacher_id,approval_request_id),
 FOREIGN KEY(agreement_id,teacher_id,workplace_id,agreement_role)
  REFERENCES public.compensation_agreements(id,teacher_id,workplace_id,agreement_role) ON DELETE RESTRICT,
 FOREIGN KEY(billing_account_id,teacher_id) REFERENCES public.billing_accounts(id,teacher_id) ON DELETE RESTRICT,
 CHECK(effective_to IS NULL OR effective_to>=effective_from),
 CHECK((agreement_role='coach_earning' AND model IN ('coach_compensation','unpaid'))
   OR (agreement_role='participant_charge' AND model IN ('per_lesson','prepaid','monthly','term','waived','custom_fixed'))),
 CHECK((payer_mode IN ('coach_counterparty','exact','collective'))=(billing_account_id IS NOT NULL)),
 CHECK((model IN ('unpaid','waived'))=(payer_mode='none')),
 CHECK((agreement_role='coach_earning' AND payer_mode IN ('coach_counterparty','none')) OR
       (agreement_role='participant_charge' AND payer_mode IN ('assignment','exact','collective','none'))),
 CHECK((model='prepaid')=(credit_selection_policy IS NOT NULL)),
 CHECK((period_start IS NULL)=(period_end IS NULL)),
 CHECK(period_start IS NULL OR (period_end>=period_start AND isfinite(period_start) AND isfinite(period_end))),
 CHECK(model NOT IN ('term','custom_fixed') OR period_start IS NOT NULL),
 CHECK(model IN ('term','custom_fixed','coach_compensation') OR period_start IS NULL)
);
CREATE INDEX compensation_versions_owner_agreement_idx
 ON public.compensation_agreement_versions(teacher_id,agreement_id,effective_from,effective_to);
-- An approved future termination is a separate event, not a rewrite of the
-- original version. Overlap resolution must use the effective end from here.
CREATE TABLE public.compensation_version_closures (
 version_id uuid PRIMARY KEY,
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 ends_on date NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(version_id,teacher_id) REFERENCES public.compensation_agreement_versions(id,teacher_id) ON DELETE RESTRICT
);
CREATE INDEX compensation_closures_owner_idx ON public.compensation_version_closures(teacher_id,version_id);

CREATE TABLE public.compensation_agreement_components (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 version_id uuid NOT NULL,
 component_key uuid NOT NULL DEFAULT gen_random_uuid(),
 previous_component_id uuid,
 ordinal integer NOT NULL CHECK(ordinal BETWEEN 1 AND 12),
 kind public.coaching_component_kind NOT NULL,
 component_role public.coaching_component_role NOT NULL,
 hourly_basis public.coaching_hourly_basis,
 eligibility public.coaching_component_eligibility NOT NULL DEFAULT 'all_qualifying',
 threshold_quantity integer CHECK(threshold_quantity BETWEEN 1 AND 1000000),
 extra_all_qualifying_confirmed boolean NOT NULL DEFAULT false,
 amount_minor bigint CHECK(amount_minor BETWEEN 1 AND 1000000000),
 rate_basis_points integer CHECK(rate_basis_points BETWEEN 1 AND 10000),
 revenue_basis public.coaching_revenue_basis,
 period_cadence public.coaching_period_cadence,
 UNIQUE(id,teacher_id),
 UNIQUE(teacher_id,version_id,ordinal),
 UNIQUE(teacher_id,version_id,component_key),
 UNIQUE(teacher_id,previous_component_id),
 FOREIGN KEY(previous_component_id,teacher_id) REFERENCES public.compensation_agreement_components(id,teacher_id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(version_id,teacher_id) REFERENCES public.compensation_agreement_versions(id,teacher_id) ON DELETE RESTRICT,
 CHECK((kind='revenue_share' AND amount_minor IS NULL AND rate_basis_points IS NOT NULL AND revenue_basis IS NOT NULL)
   OR (kind<>'revenue_share' AND amount_minor IS NOT NULL AND rate_basis_points IS NULL AND revenue_basis IS NULL)),
 CHECK((kind IN ('fixed_period','fixed_course','revenue_share') AND period_cadence IS NOT NULL)
   OR (kind NOT IN ('fixed_period','fixed_course','revenue_share') AND period_cadence IS NULL)),
 CHECK((eligibility IN ('after_period_minutes','after_period_sessions') AND threshold_quantity IS NOT NULL AND component_role='extra')
   OR (eligibility NOT IN ('after_period_minutes','after_period_sessions') AND threshold_quantity IS NULL)),
 CHECK((kind='hourly')=(hourly_basis IS NOT NULL)),
 CHECK(component_role<>'base' OR kind='fixed_period'),
 CHECK(extra_all_qualifying_confirmed=(component_role='extra' AND eligibility='all_qualifying'))
);
CREATE INDEX compensation_components_owner_version_idx ON public.compensation_agreement_components(teacher_id,version_id);

-- One canonical monetary authority. A participant charge is also an earning
-- for the same private service; that is a reporting classification, not a
-- second receivable. Corrections use the existing reversal model and a
-- deliberately linked adjustment, not another original source key.
CREATE TYPE public.coaching_obligation_kind AS ENUM
 ('coach_earning','participant_charge','period_compensation','participant_period','package_purchase','adjustment');
-- Period assessment is immutable review evidence, not another receivable.
CREATE TABLE public.period_liability_assessments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 agreement_version_id uuid NOT NULL,
 workplace_id uuid NOT NULL,
 student_id uuid,
 group_id uuid,
 period_start date NOT NULL,
 period_end date NOT NULL,
 currency text NOT NULL CHECK(public.ccp_currency_exponent(currency) IS NOT NULL),
 amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 1 AND 1000000000),
 source_key text NOT NULL CHECK(length(source_key) BETWEEN 12 AND 240),
 source_hash text NOT NULL CHECK(source_hash ~ '^[0-9a-f]{64}$'),
 calculation_snapshot jsonb NOT NULL CHECK(jsonb_typeof(calculation_snapshot)='object'),
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(agreement_version_id,teacher_id,workplace_id,currency)
  REFERENCES public.compensation_agreement_versions(id,teacher_id,workplace_id,currency) ON DELETE RESTRICT,
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(group_id,teacher_id,workplace_id) REFERENCES public.class_groups(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 CHECK(num_nonnulls(student_id,group_id)=1),
 CHECK(isfinite(period_start) AND isfinite(period_end) AND period_end>=period_start)
);
CREATE INDEX period_liability_assessments_source_idx ON public.period_liability_assessments(teacher_id,source_key);
CREATE TABLE public.financial_obligations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 workplace_id uuid NOT NULL,
 billing_account_id uuid NOT NULL,
 agreement_version_id uuid,
 session_id uuid,
 student_id uuid,
 group_id uuid,
 adjusts_obligation_id uuid,
 source_package_id uuid,
 liability_decision_id uuid,
 period_assessment_id uuid,
 period_start date NOT NULL,
 period_end date NOT NULL,
 kind public.coaching_obligation_kind NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 1000000000),
 currency text NOT NULL CHECK(public.ccp_currency_exponent(currency) IS NOT NULL),
 currency_exponent integer GENERATED ALWAYS AS (public.ccp_currency_exponent(currency)) STORED NOT NULL,
 source_key text NOT NULL CHECK(length(source_key) BETWEEN 12 AND 240),
 source_hash text NOT NULL CHECK(source_hash ~ '^[0-9a-f]{64}$'),
 calculation_snapshot jsonb NOT NULL CHECK(jsonb_typeof(calculation_snapshot)='object'),
 approval_request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,billing_account_id,currency),
 UNIQUE(id,teacher_id,source_package_id),
 UNIQUE(teacher_id,source_key),
 UNIQUE(teacher_id,approval_request_id),
 FOREIGN KEY(workplace_id,teacher_id) REFERENCES public.workplaces(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(billing_account_id,teacher_id) REFERENCES public.billing_accounts(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(agreement_version_id,teacher_id,workplace_id,currency)
  REFERENCES public.compensation_agreement_versions(id,teacher_id,workplace_id,currency) ON DELETE RESTRICT,
 FOREIGN KEY(session_id,teacher_id,workplace_id) REFERENCES public.teaching_sessions(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(group_id,teacher_id,workplace_id) REFERENCES public.class_groups(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(session_id,student_id,teacher_id) REFERENCES public.session_participants(session_id,student_id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(adjusts_obligation_id,teacher_id,billing_account_id,currency)
  REFERENCES public.financial_obligations(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT,
 CHECK(period_end>=period_start),
 CHECK((kind='package_purchase')=(source_package_id IS NOT NULL)),
 CHECK(liability_decision_id IS NULL OR kind='participant_charge'),
 CHECK(period_assessment_id IS NULL OR kind='participant_period'),
 FOREIGN KEY(period_assessment_id,teacher_id) REFERENCES public.period_liability_assessments(id,teacher_id) ON DELETE RESTRICT,
 CHECK(
  (kind='coach_earning' AND session_id IS NOT NULL AND student_id IS NULL AND group_id IS NULL AND agreement_version_id IS NOT NULL AND period_start=period_end AND adjusts_obligation_id IS NULL)
  OR (kind='participant_charge' AND session_id IS NOT NULL AND student_id IS NOT NULL AND group_id IS NULL AND agreement_version_id IS NOT NULL AND period_start=period_end AND adjusts_obligation_id IS NULL)
  OR (kind='period_compensation' AND session_id IS NULL AND student_id IS NULL AND agreement_version_id IS NOT NULL AND adjusts_obligation_id IS NULL)
  OR (kind='participant_period' AND session_id IS NULL AND num_nonnulls(student_id,group_id)=1 AND agreement_version_id IS NOT NULL AND adjusts_obligation_id IS NULL)
  OR (kind='package_purchase' AND session_id IS NULL AND student_id IS NOT NULL AND group_id IS NULL AND agreement_version_id IS NULL AND period_start=period_end AND adjusts_obligation_id IS NULL)
  OR (kind='adjustment' AND adjusts_obligation_id IS NOT NULL AND adjusts_obligation_id<>id)
 )
);
CREATE UNIQUE INDEX financial_obligations_one_package_purchase ON public.financial_obligations(teacher_id,source_package_id) WHERE source_package_id IS NOT NULL;
CREATE UNIQUE INDEX financial_obligations_one_coach_occurrence ON public.financial_obligations(teacher_id,session_id) WHERE kind='coach_earning';
CREATE UNIQUE INDEX financial_obligations_one_participant_occurrence ON public.financial_obligations(teacher_id,session_id,student_id) WHERE kind='participant_charge' AND liability_decision_id IS NULL;
CREATE UNIQUE INDEX financial_obligations_one_split_portion ON public.financial_obligations(teacher_id,liability_decision_id,billing_account_id) WHERE liability_decision_id IS NOT NULL;
CREATE UNIQUE INDEX financial_obligations_one_coach_period ON public.financial_obligations(teacher_id,agreement_version_id,period_start,period_end) WHERE kind='period_compensation';
CREATE UNIQUE INDEX financial_obligations_one_participant_period ON public.financial_obligations(teacher_id,agreement_version_id,coalesce(student_id,group_id),period_start,period_end) WHERE kind='participant_period' AND period_assessment_id IS NULL;
CREATE UNIQUE INDEX financial_obligations_one_period_portion ON public.financial_obligations(teacher_id,period_assessment_id,billing_account_id) WHERE period_assessment_id IS NOT NULL;
CREATE INDEX financial_obligations_owner_account_idx ON public.financial_obligations(teacher_id,billing_account_id,currency,created_at);
CREATE INDEX financial_obligations_owner_session_idx ON public.financial_obligations(teacher_id,session_id) WHERE session_id IS NOT NULL;

CREATE TYPE public.coaching_payment_method AS ENUM ('cash','bank_transfer','card','wallet','other');
CREATE TABLE public.received_payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 billing_account_id uuid NOT NULL,
 currency text NOT NULL CHECK(public.ccp_currency_exponent(currency) IS NOT NULL),
 currency_exponent integer GENERATED ALWAYS AS (public.ccp_currency_exponent(currency)) STORED NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 1000000000),
 received_at timestamptz NOT NULL CHECK(isfinite(received_at)),
 method public.coaching_payment_method NOT NULL,
 method_label text CHECK(method_label IS NULL OR length(btrim(method_label)) BETWEEN 1 AND 120),
 provenance text NOT NULL CHECK(provenance IN ('teacher_confirmed','provider_verified')),
 provider text,
 provider_account text,
 external_reference text CHECK(external_reference IS NULL OR length(external_reference)<=240),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
 request_id uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,billing_account_id,currency),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(billing_account_id,teacher_id) REFERENCES public.billing_accounts(id,teacher_id) ON DELETE RESTRICT,
 CHECK((provenance='teacher_confirmed' AND provider IS NULL AND provider_account IS NULL)
   OR (provenance='provider_verified' AND num_nonnulls(provider,provider_account,external_reference)=3 AND length(btrim(provider)) BETWEEN 1 AND 80 AND
       length(btrim(provider_account)) BETWEEN 1 AND 240 AND length(btrim(external_reference)) BETWEEN 1 AND 240))
);
CREATE UNIQUE INDEX received_payments_provider_event_once ON public.received_payments(teacher_id,provider,provider_account,external_reference)
 WHERE provenance='provider_verified';
CREATE INDEX received_payments_owner_account_idx ON public.received_payments(teacher_id,billing_account_id,currency,received_at);

CREATE TABLE public.payment_allocations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 billing_account_id uuid NOT NULL,
 currency text NOT NULL,
 received_payment_id uuid NOT NULL,
 obligation_id uuid NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 1000000000),
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,received_payment_id,obligation_id),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(received_payment_id,teacher_id,billing_account_id,currency)
  REFERENCES public.received_payments(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT,
 FOREIGN KEY(obligation_id,teacher_id,billing_account_id,currency)
  REFERENCES public.financial_obligations(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT
);
CREATE INDEX payment_allocations_owner_payment_idx ON public.payment_allocations(teacher_id,received_payment_id);
CREATE INDEX payment_allocations_owner_obligation_idx ON public.payment_allocations(teacher_id,obligation_id);

CREATE TABLE public.financial_reversals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('allocation_reversal','payment_refund','obligation_correction')),
 allocation_id uuid,
 received_payment_id uuid,
 obligation_id uuid,
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 1000000000),
 request_id uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 effective_at timestamptz NOT NULL CHECK(isfinite(effective_at)),
 operation_request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,received_payment_id,kind),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(allocation_id,teacher_id) REFERENCES public.payment_allocations(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(received_payment_id,teacher_id) REFERENCES public.received_payments(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(obligation_id,teacher_id) REFERENCES public.financial_obligations(id,teacher_id) ON DELETE RESTRICT,
 CHECK((kind='allocation_reversal' AND allocation_id IS NOT NULL AND num_nonnulls(received_payment_id,obligation_id)=0)
   OR (kind='payment_refund' AND received_payment_id IS NOT NULL AND num_nonnulls(allocation_id,obligation_id)=0)
   OR (kind='obligation_correction' AND obligation_id IS NOT NULL AND num_nonnulls(allocation_id,received_payment_id)=0))
);
CREATE INDEX financial_reversals_owner_operation_idx ON public.financial_reversals(teacher_id,operation_request_id);
CREATE INDEX financial_reversals_owner_effective_idx ON public.financial_reversals(teacher_id,effective_at);
CREATE INDEX financial_reversals_owner_allocation_idx ON public.financial_reversals(teacher_id,allocation_id) WHERE allocation_id IS NOT NULL;
CREATE INDEX financial_reversals_owner_payment_idx ON public.financial_reversals(teacher_id,received_payment_id) WHERE received_payment_id IS NOT NULL;
CREATE INDEX financial_reversals_owner_obligation_idx ON public.financial_reversals(teacher_id,obligation_id) WHERE obligation_id IS NOT NULL;

-- A reviewed revenue source is distinct from money owed and from receipts.
-- A native allocation or an explicitly verified external statement can be
-- referenced, but the latter never creates a payment.
CREATE TABLE public.compensation_revenue_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 component_id uuid NOT NULL,
 period_start date NOT NULL,
 period_end date NOT NULL,
 currency text NOT NULL CHECK(public.ccp_currency_exponent(currency) IS NOT NULL),
 basis public.coaching_revenue_basis NOT NULL,
 allocation_id uuid,
 external_reference text,
 verified_amount_minor bigint NOT NULL CHECK(verified_amount_minor BETWEEN 0 AND 1000000000),
 verification_note text NOT NULL CHECK(length(btrim(verification_note)) BETWEEN 3 AND 1000),
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(component_id,teacher_id) REFERENCES public.compensation_agreement_components(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(allocation_id,teacher_id) REFERENCES public.payment_allocations(id,teacher_id) ON DELETE RESTRICT,
 CHECK(period_end>=period_start),
 CHECK((basis='allocated_native_receipts' AND allocation_id IS NOT NULL AND external_reference IS NULL)
   OR (basis='verified_external_total' AND allocation_id IS NULL AND external_reference IS NOT NULL AND length(btrim(external_reference)) BETWEEN 1 AND 240))
);
CREATE UNIQUE INDEX compensation_revenue_allocation_once ON public.compensation_revenue_evidence(teacher_id,component_id,allocation_id) WHERE allocation_id IS NOT NULL;
CREATE UNIQUE INDEX compensation_revenue_external_once ON public.compensation_revenue_evidence(teacher_id,component_id,external_reference,period_start,period_end) WHERE external_reference IS NOT NULL;

-- Invoice is a document, not an account balance or payment ledger.
-- No independent public.payments table; no persisted paid status or paid_at.
CREATE TABLE public.invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 billing_account_id uuid NOT NULL,
 currency text NOT NULL CHECK(public.ccp_currency_exponent(currency) IS NOT NULL),
 currency_exponent integer GENERATED ALWAYS AS (public.ccp_currency_exponent(currency)) STORED NOT NULL,
 period_start date NOT NULL,
 period_end date NOT NULL CHECK(period_end>=period_start),
 document_status text NOT NULL DEFAULT 'draft' CHECK(document_status IN ('draft','sent','void')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1),
 sent_at timestamptz,
 voided_at timestamptz,
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=5000),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,billing_account_id,currency),
 FOREIGN KEY(billing_account_id,teacher_id) REFERENCES public.billing_accounts(id,teacher_id) ON DELETE RESTRICT,
 CHECK((document_status='draft' AND sent_at IS NULL AND voided_at IS NULL)
   OR (document_status='sent' AND sent_at IS NOT NULL AND voided_at IS NULL)
   OR (document_status='void' AND voided_at IS NOT NULL))
);
CREATE INDEX invoices_owner_account_idx ON public.invoices(teacher_id,billing_account_id,period_start);
CREATE TABLE public.invoice_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 invoice_id uuid NOT NULL,
 obligation_id uuid NOT NULL,
 billing_account_id uuid NOT NULL,
 currency text NOT NULL,
 description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 1000),
 display_amount_minor bigint NOT NULL CHECK(display_amount_minor BETWEEN 1 AND 1000000000),
 sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0),
 released_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(invoice_id,obligation_id),
 FOREIGN KEY(invoice_id,teacher_id,billing_account_id,currency)
  REFERENCES public.invoices(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT,
 FOREIGN KEY(obligation_id,teacher_id,billing_account_id,currency)
  REFERENCES public.financial_obligations(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX invoice_items_one_active_document ON public.invoice_items(teacher_id,obligation_id) WHERE released_at IS NULL;
CREATE INDEX invoice_items_owner_document_idx ON public.invoice_items(teacher_id,invoice_id,sort_order);

-- Independent participant financial decision, with one current pointer on
-- the frozen roster. An unreviewed lesson has a null pointer, not a debt.
CREATE TYPE public.coaching_settlement_kind AS ENUM ('charge','split_charge','prepaid','prepaid_residual','prepaid_split_residual','included_period','included_period_addon','included_period_split_addon','waived','not_billable');
CREATE TABLE public.participant_financial_decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 session_id uuid NOT NULL,
 student_id uuid NOT NULL,
 agreement_version_id uuid NOT NULL,
 kind public.coaching_settlement_kind NOT NULL,
 service_amount_minor bigint CHECK(service_amount_minor BETWEEN 1 AND 1000000000),
 obligation_id uuid,
 included_period_obligation_id uuid,
 request_id uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 calculation_snapshot jsonb NOT NULL CHECK(jsonb_typeof(calculation_snapshot)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,session_id,student_id),
 UNIQUE(teacher_id,request_id),
 UNIQUE(obligation_id),
 FOREIGN KEY(session_id,student_id,teacher_id) REFERENCES public.session_participants(session_id,student_id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(agreement_version_id,teacher_id) REFERENCES public.compensation_agreement_versions(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(obligation_id,teacher_id) REFERENCES public.financial_obligations(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(included_period_obligation_id,teacher_id) REFERENCES public.financial_obligations(id,teacher_id) ON DELETE RESTRICT,
 CHECK((kind IN ('charge','prepaid_residual') AND obligation_id IS NOT NULL AND included_period_obligation_id IS NULL)
   OR (kind IN ('split_charge','prepaid_split_residual') AND service_amount_minor IS NOT NULL AND num_nonnulls(obligation_id,included_period_obligation_id)=0)
   OR (kind='included_period_split_addon' AND service_amount_minor IS NOT NULL AND obligation_id IS NULL AND included_period_obligation_id IS NOT NULL)
   OR (kind='included_period' AND obligation_id IS NULL AND included_period_obligation_id IS NOT NULL)
   OR (kind='included_period_addon' AND num_nonnulls(obligation_id,included_period_obligation_id)=2 AND service_amount_minor IS NOT NULL)
   OR (kind IN ('prepaid','waived','not_billable') AND num_nonnulls(obligation_id,included_period_obligation_id)=0))
);
ALTER TABLE public.financial_obligations ADD CONSTRAINT financial_obligations_liability_decision_fk
 FOREIGN KEY(liability_decision_id,teacher_id,session_id,student_id) REFERENCES public.participant_financial_decisions(id,teacher_id,session_id,student_id)
 DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX participant_financial_decisions_owner_roster_idx ON public.participant_financial_decisions(teacher_id,session_id,student_id,created_at);
ALTER TABLE public.session_participants ADD CONSTRAINT session_participants_current_financial_decision_fk
 FOREIGN KEY(current_financial_decision_id,teacher_id,session_id,student_id)
 REFERENCES public.participant_financial_decisions(id,teacher_id,session_id,student_id)
 DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE public.participant_financial_decision_reversals (
 decision_id uuid PRIMARY KEY,
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(decision_id,teacher_id) REFERENCES public.participant_financial_decisions(id,teacher_id) ON DELETE RESTRICT
);

-- Entitlement balance is independent of invoice delivery. Paid packages
-- refer to their one package-purchase obligation. Free grant has no debt.
CREATE TYPE public.coaching_credit_unit AS ENUM ('lesson_count','group_seat','duration_block','monetary_minor_unit');
CREATE TYPE public.coaching_credit_scope AS ENUM ('any','private','group');
CREATE TYPE public.coaching_credit_rounding AS ENUM ('exact','round_up');
CREATE TYPE public.coaching_credit_duration_basis AS ENUM ('instructor_actual','participant_actual','contracted_duration');
CREATE TABLE public.credit_packages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 student_id uuid NOT NULL,
 workplace_id uuid NOT NULL,
 billing_account_id uuid NOT NULL,
 group_id uuid,
 lesson_scope public.coaching_credit_scope NOT NULL DEFAULT 'any',
 unit_kind public.coaching_credit_unit NOT NULL,
 quantity bigint NOT NULL CHECK(quantity BETWEEN 1 AND 1000000000),
 deduction_quantity bigint CHECK(deduction_quantity BETWEEN 1 AND quantity),
 block_minutes integer CHECK(block_minutes BETWEEN 1 AND 480),
 required_duration_minutes integer CHECK(required_duration_minutes BETWEEN 15 AND 480),
 duration_basis public.coaching_credit_duration_basis,
 block_rounding public.coaching_credit_rounding,
 currency text NOT NULL CHECK(public.ccp_currency_exponent(currency) IS NOT NULL),
 currency_exponent integer GENERATED ALWAYS AS (public.ccp_currency_exponent(currency)) STORED NOT NULL,
 funding_policy text NOT NULL CHECK(funding_policy IN ('fully_funded','free_grant')),
 purchase_obligation_id uuid,
 starts_on date NOT NULL,
 expires_on date CHECK(expires_on IS NULL OR expires_on>=starts_on),
 cancellation_deduction_quantity bigint CHECK(cancellation_deduction_quantity BETWEEN 1 AND 1000000000),
 consume_no_show boolean NOT NULL DEFAULT false,
 consume_timely_cancel boolean NOT NULL DEFAULT false,
 consume_late_cancel boolean NOT NULL DEFAULT false,
 consume_teacher_cancel boolean NOT NULL DEFAULT false,
 consume_makeup boolean NOT NULL DEFAULT false,
 request_id uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,student_id,unit_kind,currency),
 UNIQUE(id,teacher_id,purchase_obligation_id),
 UNIQUE(teacher_id,request_id),
 UNIQUE(purchase_obligation_id),
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(workplace_id,teacher_id) REFERENCES public.workplaces(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(group_id,teacher_id,workplace_id) REFERENCES public.class_groups(id,teacher_id,workplace_id) ON DELETE RESTRICT,
 FOREIGN KEY(billing_account_id,teacher_id) REFERENCES public.billing_accounts(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(purchase_obligation_id,teacher_id,billing_account_id,currency)
  REFERENCES public.financial_obligations(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT,
 FOREIGN KEY(purchase_obligation_id,teacher_id,id)
  REFERENCES public.financial_obligations(id,teacher_id,source_package_id) DEFERRABLE INITIALLY DEFERRED,
 CHECK((unit_kind='duration_block' OR required_duration_minutes IS NOT NULL)=(duration_basis IS NOT NULL)),
 CHECK((cancellation_deduction_quantity IS NOT NULL)=(unit_kind<>'monetary_minor_unit' AND (consume_no_show OR consume_timely_cancel OR consume_late_cancel OR consume_teacher_cancel))),
 CHECK(group_id IS NULL OR lesson_scope='group'),
 CHECK(unit_kind<>'group_seat' OR lesson_scope='group'),
 CHECK((funding_policy='fully_funded' AND purchase_obligation_id IS NOT NULL)
   OR (funding_policy='free_grant' AND purchase_obligation_id IS NULL)),
 CHECK((unit_kind IN ('lesson_count','group_seat') AND deduction_quantity IS NOT NULL AND block_minutes IS NULL AND block_rounding IS NULL)
   OR (unit_kind='duration_block' AND deduction_quantity IS NULL AND block_minutes IS NOT NULL AND block_rounding IS NOT NULL)
   OR (unit_kind='monetary_minor_unit' AND deduction_quantity IS NULL AND block_minutes IS NULL AND block_rounding IS NULL))
);
ALTER TABLE public.financial_obligations ADD CONSTRAINT financial_obligation_exact_package_fk
 FOREIGN KEY(source_package_id,teacher_id) REFERENCES public.credit_packages(id,teacher_id)
 DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX credit_packages_owner_student_idx ON public.credit_packages(teacher_id,student_id,workplace_id,starts_on,expires_on);
CREATE TABLE public.credit_redemptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 package_id uuid NOT NULL,
 decision_id uuid NOT NULL,
 session_id uuid NOT NULL,
 student_id uuid NOT NULL,
 unit_kind public.coaching_credit_unit NOT NULL,
 currency text NOT NULL,
 quantity bigint NOT NULL CHECK(quantity BETWEEN 1 AND 1000000000),
 covered_amount_minor bigint CHECK(covered_amount_minor BETWEEN 1 AND 1000000000),
 applied_rule_snapshot jsonb NOT NULL CHECK(jsonb_typeof(applied_rule_snapshot)='object'),
 request_id uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(decision_id,package_id),
 UNIQUE(id,teacher_id,package_id),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(package_id,teacher_id,student_id,unit_kind,currency)
  REFERENCES public.credit_packages(id,teacher_id,student_id,unit_kind,currency) ON DELETE RESTRICT,
 FOREIGN KEY(decision_id,teacher_id,session_id,student_id)
  REFERENCES public.participant_financial_decisions(id,teacher_id,session_id,student_id) ON DELETE RESTRICT,
 CHECK((unit_kind='monetary_minor_unit' AND covered_amount_minor IS NOT NULL AND covered_amount_minor=quantity)
    OR (unit_kind<>'monetary_minor_unit' AND covered_amount_minor IS NULL))
);
CREATE INDEX credit_redemptions_owner_package_idx ON public.credit_redemptions(teacher_id,package_id,created_at);
CREATE TABLE public.credit_redemption_returns (
 redemption_id uuid PRIMARY KEY,
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(redemption_id,teacher_id) REFERENCES public.credit_redemptions(id,teacher_id) ON DELETE RESTRICT
);
CREATE INDEX credit_redemption_returns_owner_idx ON public.credit_redemption_returns(teacher_id,redemption_id);
CREATE TABLE public.credit_adjustment_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 student_id uuid NOT NULL,
 package_id uuid NOT NULL,
 unit_kind public.coaching_credit_unit NOT NULL,
 currency text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('manual_grant','forfeiture','refund_entitlement','transfer_out','transfer_in','expiry_extension')),
 quantity_delta bigint NOT NULL CHECK(quantity_delta BETWEEN -1000000000 AND 1000000000),
 transfer_id uuid,
 new_expires_on date,
 purchase_obligation_id uuid,
 funding_allocation_id uuid,
 source_payment_id uuid,
 refund_reversal_id uuid,
 refund_reversal_kind text GENERATED ALWAYS AS
  (CASE WHEN refund_reversal_id IS NOT NULL THEN 'payment_refund' END) STORED,
 approved_request_id uuid NOT NULL,
 approval_reason text NOT NULL CHECK(length(btrim(approval_reason)) BETWEEN 8 AND 1000),
 evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='object'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,teacher_id),
 UNIQUE(teacher_id,approved_request_id),
 UNIQUE(id,teacher_id,package_id),
 FOREIGN KEY(package_id,teacher_id,student_id,unit_kind,currency)
  REFERENCES public.credit_packages(id,teacher_id,student_id,unit_kind,currency) ON DELETE RESTRICT,
 FOREIGN KEY(package_id,teacher_id,purchase_obligation_id)
  REFERENCES public.credit_packages(id,teacher_id,purchase_obligation_id) ON DELETE RESTRICT,
 FOREIGN KEY(funding_allocation_id,teacher_id,source_payment_id,purchase_obligation_id)
  REFERENCES public.payment_allocations(id,teacher_id,received_payment_id,obligation_id) ON DELETE RESTRICT,
 FOREIGN KEY(refund_reversal_id,teacher_id,source_payment_id,refund_reversal_kind)
  REFERENCES public.financial_reversals(id,teacher_id,received_payment_id,kind) ON DELETE RESTRICT,
 CHECK((kind='refund_entitlement' AND num_nonnulls(purchase_obligation_id,funding_allocation_id,source_payment_id,refund_reversal_id)=4)
   OR (kind<>'refund_entitlement' AND num_nonnulls(purchase_obligation_id,funding_allocation_id,source_payment_id,refund_reversal_id)=0)),
 CHECK((kind='expiry_extension' AND quantity_delta=0 AND new_expires_on IS NOT NULL AND transfer_id IS NULL)
   OR (kind='manual_grant' AND quantity_delta>0 AND new_expires_on IS NULL AND transfer_id IS NULL)
   OR (kind IN ('forfeiture','refund_entitlement') AND quantity_delta<0 AND new_expires_on IS NULL AND transfer_id IS NULL)
   OR (kind='transfer_out' AND quantity_delta<0 AND new_expires_on IS NULL AND transfer_id IS NOT NULL)
   OR (kind='transfer_in' AND quantity_delta>0 AND new_expires_on IS NULL AND transfer_id IS NOT NULL))
);
CREATE UNIQUE INDEX credit_refund_evidence_once ON public.credit_adjustment_events(teacher_id,refund_reversal_id) WHERE refund_reversal_id IS NOT NULL;
CREATE UNIQUE INDEX credit_transfer_leg_once ON public.credit_adjustment_events(teacher_id,transfer_id,kind) WHERE transfer_id IS NOT NULL;
CREATE INDEX credit_adjustments_owner_package_idx ON public.credit_adjustment_events(teacher_id,package_id,recorded_at);

ALTER TABLE public.workplaces ADD CONSTRAINT coaching_workplace_supported_currency CHECK(public.ccp_currency_exponent(currency) IS NOT NULL);
ALTER TABLE public.teacher_settings ADD CONSTRAINT coaching_settings_supported_currency CHECK(public.ccp_currency_exponent(currency) IS NOT NULL);
