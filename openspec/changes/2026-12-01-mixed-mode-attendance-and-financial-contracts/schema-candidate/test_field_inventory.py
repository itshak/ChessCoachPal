"""Source-inventory regression tests; no database or production access."""
import unittest

from field_inventory import BASE, DRAFT, compare, physical_tables


class FieldInventoryTest(unittest.TestCase):
    def test_inline_constraint_and_temporal_columns(self):
        tables = physical_tables("""
            CREATE TABLE public.membership(
              id uuid PRIMARY KEY,
              state text NOT NULL DEFAULT 'new' CHECK (state IN ('new','old'))
            );
            ALTER TABLE public.membership DROP CONSTRAINT membership_state_check;
            ALTER TABLE public.membership
              ADD CONSTRAINT membership_state_check CHECK (state IN ('new','old','closed')),
              ADD COLUMN starts_on date;
            ALTER TABLE public.membership ALTER COLUMN starts_on SET NOT NULL;
            ALTER TABLE public.membership ENABLE ROW LEVEL SECURITY;
        """)
        table = tables["membership"]
        self.assertTrue(table["columns"]["id"]["explicit_not_null"])
        self.assertTrue(table["columns"]["starts_on"]["altered_not_null"])
        self.assertFalse(any(x.startswith("CHECK ") for x in table["columns"]["state"]["column_constraints"]))
        self.assertIn("'closed'", table["constraints"]["membership_state_check"])
        self.assertTrue(table["row_security_enabled"])

    def test_unhandled_alter_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "Unhandled public table ALTER"):
            physical_tables("""
              CREATE TABLE public.membership(id uuid);
              ALTER TABLE public.membership ALTER COLUMN id DROP NOT NULL;
            """)

    def test_temporal_group_and_material_revision_shapes(self):
        tables = physical_tables(DRAFT.read_text())
        for table, fields in {
            "group_enrollments": ("starts_on", "ends_on", "workplace_enrollment_id", "revision"),
            "group_membership_events": ("membership_id", "revision", "after_state"),
            "session_participants": ("group_membership_id", "group_membership_revision"),
            "learning_materials": ("current_content_revision",),
            "material_content_revisions": ("revision", "payload_hash", "source_provenance"),
            "material_links": ("material_content_revision", "content_revision_origin"),
            "material_teaching_evidence": ("material_content_revision", "content_revision_origin"),
            "training_assignments": ("material_content_revision", "content_revision_origin"),
        }.items():
            self.assertTrue(tables[table]["row_security_enabled"], table)
            for field in fields:
                self.assertIn(field, tables[table]["columns"], table)

    def test_actual_source_delta_and_explicit_gaps(self):
        before, after = physical_tables(BASE.read_text()), physical_tables(DRAFT.read_text())
        report = compare(before, after)
        self.assertEqual(len(before), 112)
        self.assertEqual(report["tables"]["payments"]["action"], "drop")
        self.assertEqual(report["tables"]["students"]["fields"]["default_rate_cents"]["action"], "drop")
        self.assertEqual(report["tables"]["teaching_sessions"]["fields"]["actual_starts_at"]["action"], "add")
        self.assertEqual(sum(report["field_counts"].values()),
                         sum(len(set(before.get(t, {}).get("columns", {})) |
                                 set(after.get(t, {}).get("columns", {})))
                             for t in before.keys() | after.keys()))
        # These are diagnostic observations, not assertions that the missing
        # fields should remain absent in the completed successor.
        self.assertIn("group_enrollments", after)


if __name__ == "__main__":
    unittest.main()
