#!/usr/bin/env bash
# GitHub-only synthetic integration: full DB + real Storage upload -> second empty Supabase stack.
# Never run this on a live system. Does not accept production credentials or external DB URLs.
set -euo pipefail
umask 077
[[ "${M5_SYNTHETIC_RESTORE:-}" == "1" && "${CI:-}" == "true" ]] ||
  { echo "Synthetic GitHub Actions only" >&2; exit 2; }

# Only disposable CI fixtures are used. Unrelated software can reserve
# Supabase's five default loopback ports on GitHub hosts; source AND target
# must allocate independent sockets rather than try 54322 and fail startup.
root="$(pwd)"
tmp="$(mktemp -d)"
cp "$root/supabase/config.toml" "$tmp/initial-config.toml"
cleanup() {
  if [[ -d "$tmp/restore/supabase" ]]; then
    (cd "$tmp/restore" && supabase stop --no-backup >/dev/null 2>&1) || true
  fi
  # Never leave a synthetic Supabase running or modify the normal config.
  (cd "$root" && supabase stop --no-backup >/dev/null 2>&1) || true
  cp "$tmp/initial-config.toml" "$root/supabase/config.toml"
  rm -rf "$tmp"
}
trap cleanup EXIT
python3 - "$root/supabase/config.toml" "$tmp/source-ports.json" <<'PORTS'
import json,re,socket,sys
from pathlib import Path
path=Path(sys.argv[1]);content=path.read_text()
pattern=r'(?<!\d)5432[0-9](?!\d)'
ports=sorted(set(re.findall(pattern,content)))
if not ports:raise SystemExit('Expected default disposable Supabase port configuration')
mapping={};reservations=[]
try:
 for port in ports:
  sock=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
  sock.bind(('127.0.0.1',0))
  reservations.append(sock)
  mapping[port]=str(sock.getsockname()[1])
 path.write_text(re.sub(pattern,lambda m:mapping[m.group()],content))
 Path(sys.argv[2]).write_text(json.dumps(mapping))
finally:
 for sock in reservations:sock.close()
print('Disposable source ports allocated:',len(mapping))
PORTS
# ADR-0017: deterministic fresh canonical baseline, RLS and portal permissions
# on an isolated stack. This does NOT upgrade old databases.
echo "==> enforce final single-baseline reproducibility and scoped authorization"
CCP_SYNTHETIC_SCHEMA=1 bash scripts/verify-schema-transition-convergence.sh
mkdir -p "$tmp/backups" "$tmp/source-files" "$tmp/target-files" "$tmp/restore"
echo "==> start primary disposable Supabase"
supabase start
supabase db reset --yes
eval "$(supabase status -o env)"
[[ "${API_URL:-}" == http://127.0.0.1:* || "${API_URL:-}" == http://localhost:* ]] ||
  { echo "Refusing nonlocal source" >&2; exit 2; }
key="${SERVICE_ROLE_KEY:-${SECRET_KEY:-}}"
[[ -n "$key" ]] || { echo "Missing synthetic service key" >&2; exit 2; }
source_db="supabase_db_chesscoachpal"
source_storage="supabase_storage_chesscoachpal"
docker inspect "$source_db" "$source_storage" >/dev/null

echo "==> insert synthetic coaching relationships and individual attendance"
docker exec -i "$source_db" psql -U postgres -d postgres -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
INSERT INTO public.class_groups (teacher_id, workplace_id, name)
SELECT '00000000-0000-0000-0000-000000000001', id, 'Restore smoke group'
FROM public.workplaces WHERE teacher_id = '00000000-0000-0000-0000-000000000001'
ORDER BY id LIMIT 1;
INSERT INTO public.group_enrollments (teacher_id, workplace_id, group_id, student_id, workplace_enrollment_id, starts_on)
SELECT g.teacher_id, g.workplace_id, g.id, e.student_id, e.id, e.starts_on
FROM public.class_groups g
JOIN public.workplace_enrollments e
  ON e.teacher_id=g.teacher_id AND e.workplace_id=g.workplace_id
 AND e.student_id='10000000-0000-0000-0000-000000000001'
 AND e.cancelled_at IS NULL
WHERE g.name = 'Restore smoke group'
ORDER BY e.starts_on DESC LIMIT 1;
INSERT INTO public.teaching_sessions
(teacher_id, workplace_id, group_id, title, starts_at, duration_minutes, local_timezone,
 planned_location, planned_location_source, planned_duration_source, request_id)
SELECT teacher_id, workplace_id, id, 'Restore smoke lesson',
'2027-04-01T16:00:00Z'::timestamptz, 60, 'America/Chicago',
ROW('unspecified','unspecified',NULL,NULL,NULL,NULL)::public.coaching_location,
'unspecified', 'occurrence', gen_random_uuid()
FROM public.class_groups WHERE name = 'Restore smoke group';
-- Privileged synthetic fixture: an unmarked participant has no attendance
-- row. Normal authenticated writers use the revisioned session commit RPC.
INSERT INTO public.session_attendance (teacher_id, session_id, student_id, status, status_origin, actual_delivery_mode, actual_attended_minutes, delivery_origin, duration_origin)
SELECT p.teacher_id, p.session_id, p.student_id, 'present', 'teacher_observed', 'unknown', 60, 'unknown', 'teacher_observed'
FROM public.session_participants p
JOIN public.teaching_sessions s ON s.id=p.session_id
WHERE s.title='Restore smoke lesson';
DO $block$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.session_attendance a
    JOIN public.teaching_sessions s ON s.id=a.session_id
    WHERE s.title='Restore smoke lesson' AND a.status='present') THEN
    RAISE EXCEPTION 'synthetic individual attendance was not created';
  END IF;
END
$block$;
COMMIT;
SQL

echo "==> create explicit synthetic contact, payer, guest grant and event RSVP evidence"
docker exec -i "$source_db" psql -U postgres -d postgres -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.contacts (id,teacher_id,display_name,email,preferred_locale)
VALUES('a0000000-0000-4000-8000-000000000001',
       '00000000-0000-0000-0000-000000000001',
       'Synthetic contact only','synthetic-contact@example.invalid','en');
INSERT INTO public.student_contacts
 (teacher_id,student_id,contact_id,relationship_label,is_legal_guardian,may_receive_messages)
VALUES('00000000-0000-0000-0000-000000000001',
       '10000000-0000-0000-0000-000000000001',
       'a0000000-0000-4000-8000-000000000001',
       'Synthetic school contact',false,false);
INSERT INTO public.billing_accounts (id,teacher_id,display_name,account_kind,contact_id)
VALUES('d0000000-0000-4000-8000-000000000001',
       '00000000-0000-0000-0000-000000000001',
       'Synthetic payer only','person','a0000000-0000-4000-8000-000000000001');
INSERT INTO public.portal_access_grants
 (id,teacher_id,contact_id,student_id,workplace_id,billing_account_id,
  permissions,expires_at,token_digest)
SELECT 'c0000000-0000-4000-8000-000000000001',
       '00000000-0000-0000-0000-000000000001',
       'a0000000-0000-4000-8000-000000000001',
       '10000000-0000-0000-0000-000000000001',
       id,'d0000000-0000-4000-8000-000000000001',
       ARRAY['calendar','event_rsvp','finance']::text[],
       '2030-04-01T00:00:00Z'::timestamptz,
       encode(extensions.digest('test-only-private-demo-key','sha256'),'hex')
FROM public.workplaces WHERE teacher_id='00000000-0000-0000-0000-000000000001'
ORDER BY id LIMIT 1;
INSERT INTO public.events(id,teacher_id,workplace_id,title,starts_at)
SELECT 'b0000000-0000-4000-8000-000000000001',
       '00000000-0000-0000-0000-000000000001',id,
       'Synthetic event invitation','2027-04-02T16:00:00Z'::timestamptz
FROM public.workplaces WHERE teacher_id='00000000-0000-0000-0000-000000000001'
ORDER BY id LIMIT 1;
INSERT INTO public.event_students(event_id,student_id,repertoire)
VALUES('b0000000-0000-4000-8000-000000000001',
       '10000000-0000-0000-0000-000000000001','Synthetic repertoire');
INSERT INTO public.portal_event_invitations
 (id,teacher_id,event_id,portal_grant_id,status,party_size,note,responded_at)
VALUES('e0000000-0000-4000-8000-000000000001',
       '00000000-0000-0000-0000-000000000001',
       'b0000000-0000-4000-8000-000000000001',
       'c0000000-0000-4000-8000-000000000001',
       'yes',2,'Synthetic approved guest response','2026-11-18T12:00:00Z'::timestamptz);
SQL

echo "==> verify exact seeded guest sharing exists and old family tokens were never used"
docker exec "$source_db" psql -U postgres -d postgres -tAc \
  "SELECT count(*) FROM public.portal_event_invitations WHERE event_id='b0000000-0000-4000-8000-000000000001' AND status='yes'" | grep -qx 1

echo "==> create populated synthetic material library through authenticated RPCs"
archive_proof="$(docker exec -i "$source_db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO public.learning_materials(id,teacher_id,kind,title,source_url,request_id,request_hash)
VALUES('f9100000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
 'external_link','Synthetic restore material','https://example.invalid/library-restore',gen_random_uuid(),repeat('b',64));
INSERT INTO public.material_content_revisions(teacher_id,material_id,revision,kind,representation,payload,payload_hash,source_provenance,request_id)
VALUES('00000000-0000-0000-0000-000000000001','f9100000-0000-4000-8000-000000000001',1,'external_link','external_reference',
 '{"format":1,"kind":"external_link","details":{"sourceUrl":"https://example.invalid/library-restore"}}'::jsonb,
 public.ccp_coaching_command_hash('{"format":1,"kind":"external_link","details":{"sourceUrl":"https://example.invalid/library-restore"}}'::jsonb),
 'external_unknown',gen_random_uuid());
UPDATE public.learning_materials SET current_content_revision=1 WHERE id='f9100000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub"='00000000-0000-0000-0000-000000000001';
SET LOCAL "request.jwt.claim.role"='authenticated';
SET LOCAL "request.jwt.claims"='{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
DO $library$
DECLARE root uuid; child uuid; plan jsonb;
BEGIN
 root:=(public.ccp_material_library_collection_create('f9100000-0000-4000-8000-000000000002',0,NULL,
  'Synthetic restore root')->'collectionIds'->>0)::uuid;
 child:=(public.ccp_material_library_collection_create('f9100000-0000-4000-8000-000000000003',1,root,
  'Synthetic archived child')->'collectionIds'->>0)::uuid;
 PERFORM public.ccp_material_library_membership_add('f9100000-0000-4000-8000-000000000004',2,
  'f9100000-0000-4000-8000-000000000001',root);
 PERFORM public.ccp_material_library_membership_add('f9100000-0000-4000-8000-000000000005',3,
  'f9100000-0000-4000-8000-000000000001',child);
 plan:=public.ccp_material_library_collection_archive_preview(child,4);
 PERFORM set_config('ccp.test.library_archive_proof',plan->>'reviewProof',true);
 PERFORM public.ccp_material_library_collection_archive_commit('f9100000-0000-4000-8000-000000000006',4,child,plan->>'reviewProof',true);
 IF (SELECT count(*) FROM public.material_library_collections)<>2 OR
    (SELECT count(*) FROM public.material_library_collections WHERE archived_at IS NOT NULL)<>1 OR
    (SELECT count(*) FROM public.material_library_memberships)<>2 OR
    (SELECT revision FROM public.material_library_state)<>5
 THEN RAISE EXCEPTION 'LIBRARY_RESTORE_SOURCE_NOT_POPULATED'; END IF;
END
$library$;
SELECT current_setting('ccp.test.library_archive_proof');
COMMIT;
SQL
)"
[[ "$archive_proof" =~ ^[0-9a-f]{64}[.][0-9]{13}[.][0-9a-f]{64}$ ]] || { echo "Missing synthetic archive proof"; exit 1; }

# Exact row comparisons include stable UUIDs, hierarchy, archive-batch identity,
# ordering, timestamps, membership links, owner revision and replay receipts.
library_snapshot(){
 docker exec -i "$1" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 <<'SQL'
SELECT jsonb_build_object(
 'state',(SELECT jsonb_agg(to_jsonb(t) ORDER BY teacher_id) FROM public.material_library_state t),
 'collections',(SELECT jsonb_agg(to_jsonb(t) ORDER BY teacher_id,id) FROM public.material_library_collections t),
 'memberships',(SELECT jsonb_agg(to_jsonb(t) ORDER BY teacher_id,collection_id,material_id) FROM public.material_library_memberships t),
 'receipts',(SELECT jsonb_agg(to_jsonb(t) ORDER BY teacher_id,request_id) FROM public.material_library_receipts t),
 'material',(SELECT to_jsonb(t) FROM public.learning_materials t WHERE id='f9100000-0000-4000-8000-000000000001')
);
SQL
}
library_snapshot "$source_db" > "$tmp/library-source.json"
[[ -s "$tmp/library-source.json" ]]

echo "==> upload actual synthetic PNG through Storage API"
printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==' |
  base64 -d > "$tmp/restore-smoke.png"
curl --fail-with-body --silent --show-error -X POST \
  -H "Authorization: Bearer $key" -H "apikey: $key" \
  -H 'Content-Type: image/png' \
  --data-binary "@$tmp/restore-smoke.png" \
  "$API_URL/storage/v1/object/avatars/restore-smoke.png" >/dev/null
docker exec "$source_db" psql -U postgres -d postgres -tAc \
  "SELECT count(*) FROM storage.objects WHERE bucket_id='avatars' AND name='restore-smoke.png'" | grep -qx 1

echo "==> obtain real Storage API bytes for the bundled Compose filesystem adapter"
# The Supabase CLI uses a different storage backend path from the Compose
# distribution. Stage the downloaded, hash-checked uploaded object in the
# exact /var/lib/storage layout that the bundled backup service mounts.
mkdir -p "$tmp/source-files/avatars"
curl --fail-with-body --silent --show-error \
  -H "Authorization: Bearer $key" -H "apikey: $key" \
  "$API_URL/storage/v1/object/avatars/restore-smoke.png" \
  -o "$tmp/source-files/avatars/restore-smoke.png"
cmp "$tmp/restore-smoke.png" "$tmp/source-files/avatars/restore-smoke.png"
echo "==> run official backup against only synthetic source volumes"
docker run --rm --network "container:$source_db" \
  -v "$tmp/source-files:/var/lib/storage:ro" \
  -e DB_HOST=127.0.0.1 -e POSTGRES_PASSWORD=postgres -e BACKUP_DIR=/backups \
  -v "$root/docker/supabase/backup.sh:/backup.sh:ro" \
  -v "$tmp/backups:/backups" --entrypoint /bin/bash \
  supabase/postgres:17.6.1.136 /backup.sh
# The smoke may start before midnight UTC and finish the Docker image pull
# after midnight. Derive the stamp from the artifact we actually backed up;
# never assume a date captured before pulling images matches backup.sh's date.
shopt -s nullglob
backups=( "$tmp"/backups/db-????-??-??.sql.gz )
shopt -u nullglob
if [[ "${#backups[@]}" -ne 1 ]]; then
  echo "Expected exactly one completed date-stamped synthetic database backup" >&2
  exit 1
fi
RESTORE_DATE="$(basename "${backups[0]}" .sql.gz)"
RESTORE_DATE="${RESTORE_DATE#db-}"
[[ "$RESTORE_DATE" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] ||
  { echo "Unexpected synthetic backup date" >&2; exit 1; }
export RESTORE_DATE
[[ -s "$tmp/backups/db-$RESTORE_DATE.sql.gz" ]]
[[ -s "$tmp/backups/data-$RESTORE_DATE.sql.gz" ]]
[[ -s "$tmp/backups/storage-$RESTORE_DATE.tar.gz" ]]

echo "==> create second independent Supabase project with distinct ports"
cp -a "$root/supabase" "$tmp/restore/supabase"
# Local GoTrue loads custom Auth templates relative to the project root,
# not relative to config.toml. The second standalone restore project must
# include these same static EN/HE/RU files or CLI startup fails before the
# actual protected backup/restore can be verified.
mkdir -p "$tmp/restore/public"
cp -a "$root/public/auth-email-templates" "$tmp/restore/public/auth-email-templates"
# Restore target must be empty; local CLI would otherwise load synthetic seed.sql.
sed -i '/^\[db.seed\]/,/^\[db.network_restrictions\]/ s/^enabled = true$/enabled = false/' "$tmp/restore/supabase/config.toml"
sed -i 's/project_id = "chesscoachpal"/project_id = "chesscoachpal_restore"/' \
  "$tmp/restore/supabase/config.toml"
# The source allocation was random; choose a second disjoint port for
# every exposed Supabase service. Replace ONLY the previously selected
# source-port strings, not arbitrary digits or private filesystem paths.
python3 - "$tmp/restore/supabase/config.toml" "$tmp/source-ports.json" <<'PORTS'
import json,re,socket,sys
from pathlib import Path
path=Path(sys.argv[1]);content=path.read_text()
source=list(json.loads(Path(sys.argv[2]).read_text()).values())
if not source:raise SystemExit('Missing source port allocation')
reserved=[];mapping={}
try:
 for port in source:
  sock=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
  sock.bind(('127.0.0.1',0))
  reserved.append(sock)
  mapping[port]=str(sock.getsockname()[1])
 pattern=r'(?<!\d)(?:'+'|'.join(re.escape(x) for x in source)+r')(?!\d)'
 path.write_text(re.sub(pattern,lambda m:mapping[m.group()],content))
finally:
 for sock in reserved:sock.close()
print('Disposable restore ports allocated:',len(mapping))
PORTS
(cd "$tmp/restore" && supabase start)
target_db="supabase_db_chesscoachpal_restore"
target_storage="supabase_storage_chesscoachpal_restore"
docker inspect "$target_db" "$target_storage" >/dev/null

# No live clients in this disposable target while replacing its fresh schema.
for name in auth rest storage; do
  docker stop "supabase_${name}_chesscoachpal_restore" >/dev/null || true
done
echo "==> restore into empty target using the guarded operator script"
docker run --rm --network "container:$target_db" \
  -v "$tmp/target-files:/var/lib/storage" \
  -e DB_HOST=127.0.0.1 -e POSTGRES_PASSWORD=postgres \
  -e RESTORE_DATE="$RESTORE_DATE" \
  -e RESTORE_CONFIRM=RESTORE_TO_NEW_EMPTY_INSTALLATION \
  -v "$root/docker/supabase/restore.sh:/restore.sh:ro" \
  -v "$tmp/backups:/backups:ro" --entrypoint /bin/bash \
  supabase/postgres:17.6.1.136 /restore.sh

echo "==> compare synthetic row counts and actual uploaded bytes"
for table in auth.users public.teachers public.workplaces public.students public.class_groups \
  public.group_enrollments public.teaching_sessions public.session_participants \
  public.session_attendance public.contacts public.student_contacts \
  public.billing_accounts public.portal_access_grants \
  public.events public.event_students public.portal_event_invitations storage.objects; do
  a="$(docker exec "$source_db" psql -U postgres -d postgres -tAc "SELECT count(*) FROM $table")"
  b="$(docker exec "$target_db" psql -U postgres -d postgres -tAc "SELECT count(*) FROM $table")"
  [[ "$a" == "$b" ]] || { echo "Count mismatch: $table" >&2; exit 1; }
done
docker exec "$target_db" psql -U postgres -d postgres -tAc \
  "SELECT count(*) FROM public.session_attendance a JOIN public.teaching_sessions s ON s.id=a.session_id WHERE s.title='Restore smoke lesson' AND a.status='present'" | grep -qx 1
docker exec "$target_db" psql -U postgres -d postgres -tAc \
  "SELECT count(*) FROM public.portal_event_invitations WHERE status='yes' AND party_size=2" | grep -qx 1
docker exec "$target_db" psql -U postgres -d postgres -tAc \
  "SELECT count(*) FROM public.portal_access_grants WHERE token_digest=encode(extensions.digest('test-only-private-demo-key','sha256'),'hex')" | grep -qx 1
diff -qr "$tmp/source-files" "$tmp/target-files"
echo "==> compare populated library rows and replay after independent restore"
library_snapshot "$target_db" > "$tmp/library-target.json"
cmp "$tmp/library-source.json" "$tmp/library-target.json"
docker exec -i "$target_db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 -v archive_proof="$archive_proof" <<'SQL'
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub"='00000000-0000-0000-0000-000000000001';
SET LOCAL "request.jwt.claim.role"='authenticated';
SET LOCAL "request.jwt.claims"='{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
SET LOCAL "ccp.test.library_archive_proof"=:'archive_proof';
DO $library$
DECLARE receipt jsonb; child uuid;
BEGIN
 receipt:=public.ccp_material_library_collection_create('f9100000-0000-4000-8000-000000000002',0,NULL,
  'Synthetic restore root');
 IF receipt->>'replayed'<>'true' OR receipt->>'libraryRevision'<>'1' OR
    (SELECT revision FROM public.material_library_state)<>5 OR
    (SELECT count(*) FROM public.material_library_collections)<>2 OR
    (SELECT count(*) FROM public.material_library_memberships)<>2 OR
    NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE archived_batch_id='f9100000-0000-4000-8000-000000000006')
 THEN RAISE EXCEPTION 'RESTORED_LIBRARY_REPLAY_MISMATCH'; END IF;
 SELECT id INTO STRICT child FROM public.material_library_collections WHERE archived_batch_id='f9100000-0000-4000-8000-000000000006';
 receipt:=public.ccp_material_library_collection_archive_commit('f9100000-0000-4000-8000-000000000006',4,child,
  current_setting('ccp.test.library_archive_proof'),true,false);
 IF receipt->>'replayed'<>'true' OR receipt->>'libraryRevision'<>'5' THEN RAISE EXCEPTION 'RESTORED_SIGNED_REPLAY_MISMATCH'; END IF;
END
$library$;
COMMIT;
SQL
library_snapshot "$target_db" > "$tmp/library-replayed.json"
cmp "$tmp/library-source.json" "$tmp/library-replayed.json"
echo "MATERIAL_LIBRARY_POPULATED_RESTORE_OK: exact rows and immutable authenticated replay"

echo "==> assert the destructive restore guard rejects a second run on populated target"
if docker run --rm --network "container:$target_db" \
  -v "$tmp/target-files:/var/lib/storage" \
  -e DB_HOST=127.0.0.1 -e POSTGRES_PASSWORD=postgres \
  -e RESTORE_DATE="$RESTORE_DATE" \
  -e RESTORE_CONFIRM=RESTORE_TO_NEW_EMPTY_INSTALLATION \
  -v "$root/docker/supabase/restore.sh:/restore.sh:ro" \
  -v "$tmp/backups:/backups:ro" --entrypoint /bin/bash \
  supabase/postgres:17.6.1.136 /restore.sh; then
  echo "Restore must never overwrite a populated installation" >&2
  exit 1
fi
echo "Synthetic second-DB restore, protected repeat refusal, Storage API input, and mounted-file byte parity passed."
