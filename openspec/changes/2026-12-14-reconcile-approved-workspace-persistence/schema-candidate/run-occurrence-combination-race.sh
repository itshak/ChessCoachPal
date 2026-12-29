#!/usr/bin/env bash
# Genuine two-connection owner lock and same-key replay, only disposable DB.
set -euo pipefail
[[ "$PGHOST" == */ccp-lichess-sql-test.occurrence.*/socket && "$PGPORT" == 55437 && "$PGDATABASE" == postgres && "$PGUSER" == postgres && -d "$PGHOST" ]]
sql(){ "${CCP_TEST_PG_BIN:-/usr/lib/postgresql/17/bin}/psql" -XqAt -v ON_ERROR_STOP=1 "$@"; }
root=$(mktemp -d /tmp/ccp-combine-race.XXXXXX)
teacher=; first_pid=; second_pid=
cleanup(){
 exec 9>&- || true
 [[ -z "$first_pid" ]] || wait "$first_pid" 2>/dev/null || true
 [[ -z "$second_pid" ]] || wait "$second_pid" 2>/dev/null || true
 # Entire database is disposable and unique; retain logs for review on failure.
}
trap cleanup EXIT
teacher=$(sql -c 'SELECT gen_random_uuid()'); [[ "$teacher" =~ ^[0-9a-f-]{36}$ ]]
student1=$(sql -c 'SELECT gen_random_uuid()');student2=$(sql -c 'SELECT gen_random_uuid()');req=$(sql -c 'SELECT gen_random_uuid()')
sql <<SQL
INSERT INTO auth.users(id,email) VALUES('$teacher','$teacher@synthetic.invalid');
INSERT INTO public.teachers(id,email,display_name) VALUES('$teacher','$teacher@synthetic.invalid','Synthetic combination race');
INSERT INTO public.students(id,teacher_id,name) VALUES('$student1','$teacher','Synthetic race A'),('$student2','$teacher','Synthetic race B');
INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
 SELECT s.teacher_id,w.id,s.id,'2020-01-01','manual' FROM public.students s JOIN public.workplaces w ON w.teacher_id=s.teacher_id AND w.kind='personal' WHERE s.teacher_id='$teacher';
SQL
# Setup and confirmed commands use the same authenticated owner context; receipt payload is synthetic JSON.
read -r wp < <(sql -c "SELECT id FROM public.workplaces WHERE teacher_id='$teacher' AND kind='personal'")
auth="SET LOCAL ROLE authenticated; SET LOCAL \"request.jwt.claim.sub\"='$teacher'; SET LOCAL \"request.jwt.claim.role\"='authenticated';"
json=$(sql <<SQL
BEGIN;
$auth
WITH a AS (SELECT public.ccp_coaching_create_session('$wp','$student1',NULL,NULL,'2040-06-01 10:00+00','Race source A',NULL,'specified',60,gen_random_uuid(),true)->'session' AS s),
 b AS (SELECT public.ccp_coaching_create_session('$wp','$student2',NULL,NULL,'2040-06-01 12:00+00','Race source B',NULL,'specified',60,gen_random_uuid(),true)->'session' AS s)
 SELECT jsonb_build_object('anchor',a.s->>'id','bookings',jsonb_build_array(jsonb_build_object('sessionId',a.s->>'id','expectedUpdatedAt',a.s->>'updated_at'),jsonb_build_object('sessionId',b.s->>'id','expectedUpdatedAt',b.s->>'updated_at'))) FROM a,b;
COMMIT;
SQL
)
anchor=$(python3 -c 'import json,sys;print(json.load(sys.stdin)["anchor"])' <<< "$json");bookings=$(python3 -c 'import json,sys;print(json.dumps(json.load(sys.stdin)["bookings"],separators=(",",":")))' <<< "$json")
hash=$(sql <<SQL
BEGIN;
$auth
SELECT public.ccp_coaching_preview_combination('$bookings'::jsonb,'$anchor','Race combined')->>'previewHash';
COMMIT;
SQL
)
[[ "$hash" =~ ^[0-9a-f]{64}$ ]]
command="SELECT public.ccp_coaching_commit_combination('$bookings'::jsonb,'$anchor','Race combined','$hash','Synthetic concurrent approved combination','$req',true);"
mkfifo "$root/first.in"
sql < "$root/first.in" > "$root/first.log" 2>&1 & first_pid=$!
exec 9>"$root/first.in"
cat >&9 <<SQL
SET application_name='ccp-combination-first-$teacher'; BEGIN; $auth
$command
\echo FIRST_HAS_LOCK
SQL
for i in {1..100};do grep -qx FIRST_HAS_LOCK "$root/first.log"&&break;kill -0 "$first_pid" 2>/dev/null||{ cat "$root/first.log";exit 1; };sleep .05;done
grep -qx FIRST_HAS_LOCK "$root/first.log"
sql > "$root/second.log" 2>&1 <<SQL &
SET application_name='ccp-combination-second-$teacher'; BEGIN; $auth
$command
COMMIT;
SQL
second_pid=$!
waiting=0
for i in {1..100};do
 if [[ $(sql -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='ccp-combination-second-$teacher' AND wait_event_type='Lock'") == 1 ]];then waiting=1;break;fi
 kill -0 "$second_pid" 2>/dev/null||{ cat "$root/second.log";exit 1; };sleep .05
done
[[ "$waiting" == 1 ]]
printf 'COMMIT;\n' >&9;exec 9>&-;wait "$first_pid";first_pid=;wait "$second_pid";second_pid=
python3 - "$root/first.log" "$root/second.log" <<'PY'
import json,sys
rows=[]
for p in sys.argv[1:]:
 rows.append(next(json.loads(line) for line in open(p) if line.startswith('{')))
a,b=rows
assert a['session']['id']==b['session']['id'] and a['replayed'] is False and b['replayed'] is True
assert len(a['supersededSourceIds'])==2 and sorted(a['supersededSourceIds'])==sorted(b['supersededSourceIds'])
PY
[[ $(sql -c "SELECT count(*) FROM public.teaching_sessions WHERE teacher_id='$teacher' AND status='scheduled'") == 1 ]]
[[ $(sql -c "SELECT count(*) FROM public.teaching_sessions WHERE teacher_id='$teacher' AND status='superseded'") == 2 ]]
[[ $(sql -c "SELECT count(*) FROM public.session_attendance WHERE teacher_id='$teacher'") == 0 ]]
echo "OCCURRENCE_COMBINATION_RACE_OK: real lock wait, exactly one target, replayed same request, two original sources, no attendance"
