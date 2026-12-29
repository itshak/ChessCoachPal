#!/usr/bin/env python3
"""Prepare exact proposed source in an external scratch output only, never activate it."""
import argparse, hashlib, json, pathlib, re
ROOT=pathlib.Path(__file__).resolve().parent.parent
BASELINE="supabase/migrations/20261107000000_chesscoachpal_baseline.sql"
MANIFEST="scripts/schema-transition-manifest.json"
EXPECTED_INPUTS={'baseline': '9347ef4316e63bba04a33c18126405e40de69b3e14bd0b4325275357c60b9957', 'inputs': [{'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/lichess-study-import.sql', 'sha256': '58756d1042e1acb6ad99478248610fd1b74863f82eabcb4f4d118c901fd50bdc'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/lesson-handover.sql', 'sha256': '66b7d3cc345dbce37fe9bb1a81da98c2a285ea5d2d7f7b8519292efbb3188bbe'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/lesson-recording-draft.sql', 'sha256': 'b6d90eb8c6370a8a0e3ebd94c6ca6903108442e2765e47c522a1f6d574d056d0'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/lesson-multiple-materials.sql', 'sha256': 'ef6bac502a60bd42a9f9f208758aa84d8e35c8ff44f1ccb05f0da6d792078c81'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/student-journal.sql', 'sha256': '70214f266baa4b6295839de8e4b1b7e0acd119ef5b77c57937b75b65f566d4c9'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/skill-scale.sql', 'sha256': '3a08592963a53f56b69c6b3601435508477dec792a5a86d722b174630dc1555f'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/student-strength.sql', 'sha256': 'f7446a50aae8fd09621cbd7963e52de14204a6d5c3e59beaa7f2c94b4618d1cc'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/student-custom-ratings.sql', 'sha256': '1d87c964f528354ccbf4b8ef3d451274220a9b1fd7b0764ce5776a7259b4565b'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/occurrence-rosters.sql', 'sha256': '2a9760a90134a7228e937280df5f49ad2798357203f6dfbaddc0c33e01de631f'}, {'file': 'openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/occurrence-combination.sql', 'sha256': '9a4c4bd34078b4224b583825e03a68a3b286203a60a32de9148bd6b11769654a'}], 'proposed_baseline': 'a3ef2ad98f45d7873e177fcb3bc180c1ba727ad9530541d54a9b5b7f6d9f96a8'}
ADDED_REQUIRED_OBJECTS=['ccp_coaching_commit_combination', 'ccp_coaching_correct_roster_mixed', 'ccp_coaching_create_group_mixed', 'ccp_coaching_create_schedule_session_with_id', 'ccp_coaching_daily_complete_with_materials', 'ccp_coaching_group_roster_preview', 'ccp_coaching_materialize_group_mixed', 'ccp_coaching_preview_combination', 'ccp_coaching_review_guest_compensation', 'ccp_coaching_superseded_evidence_guard', 'ccp_coaching_superseded_graph_guard', 'ccp_coaching_superseded_session_guard', 'ccp_custom_rating_record', 'ccp_custom_rating_source_create', 'ccp_lesson_draft_completed', 'ccp_lesson_draft_matches', 'ccp_lesson_draft_read', 'ccp_lesson_draft_shape', 'ccp_lesson_draft_write', 'ccp_lesson_handover_ack', 'ccp_lesson_handover_immutable', 'ccp_lesson_handover_matches', 'ccp_lesson_handover_read', 'ccp_lesson_handover_save', 'ccp_lesson_handover_summary', 'ccp_lesson_handover_target', 'ccp_lichess_import_commit', 'ccp_lichess_import_stage', 'ccp_lichess_preserve_snapshot_digest', 'ccp_lichess_preserve_snapshot_identity', 'ccp_lichess_snapshot_guard', 'ccp_lichess_snapshot_read', 'ccp_student_journal_immutable', 'ccp_student_journal_read', 'ccp_student_journal_revision_count', 'ccp_student_journal_write', 'ccp_student_strength_summary', 'lesson_handover_acknowledgments', 'lesson_handover_revisions', 'lesson_recording_drafts', 'lichess_chapter_snapshots', 'lichess_import_reviews', 'lichess_study_collections', 'student_custom_rating_observations', 'student_custom_rating_sources', 'student_journal_revisions']
EXPECTED_MANIFEST_SHA256="10badd45fb228e82c7458ea1d704527f26a3e3dd88b34a3fa18ffbc25ba35dd7"
def digest(data): return hashlib.sha256(data).hexdigest()
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True,type=pathlib.Path)
    out=parser.parse_args().out.resolve()
    if out==ROOT or ROOT in out.parents: raise SystemExit("Use an external disposable output directory")
    out.mkdir(parents=True,exist_ok=True)
    raw=(ROOT/BASELINE).read_bytes()
    if digest(raw)!=EXPECTED_INPUTS["baseline"]: raise SystemExit("Unexpected prior baseline")
    old=(ROOT/MANIFEST).read_bytes()
    if digest(old)!="004055eb1fe0c845250a84a03b3936a7f88a1c39abbc3ab3538264d42efc2486": raise SystemExit("Unexpected prior manifest")
    parts=[raw]
    for item in EXPECTED_INPUTS["inputs"]:
        source=ROOT/item["file"]
        data=source.read_bytes()
        if digest(data)!=item["sha256"]: raise SystemExit("Input digest changed: "+str(source))
        if "synthetic" in source.name: raise SystemExit("Synthetic fixture cannot enter baseline")
        text=data.decode("utf8")
        # These digest-pinned inputs have only a standalone outer BEGIN/COMMIT.
        # Flatten their wrappers for one atomic install; preserve function bodies.
        if re.search(r"^BEGIN;\s*$",text,re.M):
            if len(re.findall(r"^BEGIN;\s*$",text,re.M))!=1 or len(re.findall(r"^COMMIT;\s*$",text,re.M))!=1: raise SystemExit("Unexpected transaction wrapper")
            text=re.sub(r"^BEGIN;\n","",text,flags=re.M)
            text=re.sub(r"^COMMIT;\n?","",text,flags=re.M)
        parts.extend([f"\n-- Composed canonical successor input: {source.stem}\nRESET ALL;\n".encode(),text.encode()])
    proposed=b"".join(parts)
    if digest(proposed)!=EXPECTED_INPUTS["proposed_baseline"]: raise SystemExit("Proposed baseline mismatch")
    manifest=json.loads(old)
    manifest["baselineSha256"]=digest(proposed)
    manifest["baselineRequiredObjects"]=sorted(set(manifest["baselineRequiredObjects"])|set(ADDED_REQUIRED_OBJECTS))
    manifest_bytes=(json.dumps(manifest,indent=2)+"\n").encode()
    if digest(manifest_bytes)!=EXPECTED_MANIFEST_SHA256: raise SystemExit("Proposed manifest mismatch")
    (out/"proposed-baseline.sql").write_bytes(proposed)
    (out/"proposed-manifest.json").write_bytes(manifest_bytes)
    (out/"inputs.json").write_text(json.dumps(EXPECTED_INPUTS,indent=2)+"\n")
    print(f"Proposed baseline {digest(proposed)}, manifest {digest(manifest_bytes)}; no lock/permit written")
if __name__=="__main__": main()
