
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "account_usage_events": {
                  Row: {
                    "amount": number,"capability_key": string,"created_at": string,"id": string,"period_id": string,"request_id": string,"source": string,"teacher_id": string,"unit": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"capability_key": string,"created_at"?: string,"id"?: string,"period_id": string,"request_id": string,"source": string,"teacher_id": string,"unit": string
                  }
                  Update: {
                    "amount"?: number,"capability_key"?: string,"created_at"?: string,"id"?: string,"period_id"?: string,"request_id"?: string,"source"?: string,"teacher_id"?: string,"unit"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_usage_events_capability_key_fkey"
      columns: ["capability_key"]
isOneToOne: false
      referencedRelation: "capability_definitions"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "account_usage_events_period_id_teacher_id_capability_key_fkey"
      columns: ["period_id","teacher_id","capability_key"]
isOneToOne: false
      referencedRelation: "account_usage_periods"
      referencedColumns: ["id","teacher_id","capability_key"]
    },{
      foreignKeyName: "account_usage_events_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"account_usage_periods": {
                  Row: {
                    "capability_key": string,"created_at": string,"id": string,"period_end": string,"period_start": string,"reserved_count": number,"teacher_id": string,"used_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "capability_key": string,"created_at"?: string,"id"?: string,"period_end": string,"period_start": string,"reserved_count"?: number,"teacher_id": string,"used_count"?: number
                  }
                  Update: {
                    "capability_key"?: string,"created_at"?: string,"id"?: string,"period_end"?: string,"period_start"?: string,"reserved_count"?: number,"teacher_id"?: string,"used_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_usage_periods_capability_key_fkey"
      columns: ["capability_key"]
isOneToOne: false
      referencedRelation: "capability_definitions"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "account_usage_periods_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"agent_oauth_clients": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"redirect_uris": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"name": string,"redirect_uris": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"redirect_uris"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"agent_oauth_codes": {
                  Row: {
                    "challenge": string,"client_id": string,"code_hash": string,"consumed_at": string | null,"encrypted_session": string,"expires_at": string,"redirect_uri": string,"resource": string,"scopes": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "challenge": string,"client_id": string,"code_hash": string,"consumed_at"?: string | null,"encrypted_session": string,"expires_at": string,"redirect_uri": string,"resource": string,"scopes": string,"teacher_id": string
                  }
                  Update: {
                    "challenge"?: string,"client_id"?: string,"code_hash"?: string,"consumed_at"?: string | null,"encrypted_session"?: string,"expires_at"?: string,"redirect_uri"?: string,"resource"?: string,"scopes"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_oauth_codes_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "agent_oauth_clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_oauth_codes_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"agent_oauth_grants": {
                  Row: {
                    "access_expires_at": string,"access_hash": string,"client_id": string,"created_at": string,"encrypted_session": string,"id": string,"refresh_expires_at": string,"refresh_hash": string,"resource": string,"revoked_at": string | null,"scopes": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_expires_at": string,"access_hash": string,"client_id": string,"created_at"?: string,"encrypted_session": string,"id"?: string,"refresh_expires_at": string,"refresh_hash": string,"resource": string,"revoked_at"?: string | null,"scopes": string,"teacher_id": string
                  }
                  Update: {
                    "access_expires_at"?: string,"access_hash"?: string,"client_id"?: string,"created_at"?: string,"encrypted_session"?: string,"id"?: string,"refresh_expires_at"?: string,"refresh_hash"?: string,"resource"?: string,"revoked_at"?: string | null,"scopes"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_oauth_grants_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "agent_oauth_clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_oauth_grants_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"agent_tool_receipts": {
                  Row: {
                    "created_at": string,"idempotency_key": string,"operation": string,"receipt": NonNullable<Json>,"request_hash": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"idempotency_key": string,"operation": string,"receipt": NonNullable<Json>,"request_hash": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"idempotency_key"?: string,"operation"?: string,"receipt"?: NonNullable<Json>,"request_hash"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_tool_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"assignment_attempts": {
                  Row: {
                    "assignment_id": string,"id": string,"note": string,"outcome": string,"recorded_at": string,"request_hash": string,"request_id": string,"source": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignment_id": string,"id"?: string,"note"?: string,"outcome": string,"recorded_at"?: string,"request_hash": string,"request_id": string,"source"?: string,"teacher_id": string
                  }
                  Update: {
                    "assignment_id"?: string,"id"?: string,"note"?: string,"outcome"?: string,"recorded_at"?: string,"request_hash"?: string,"request_id"?: string,"source"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assignment_attempts_teacher_id_assignment_id_fkey"
      columns: ["teacher_id","assignment_id"]
isOneToOne: false
      referencedRelation: "training_assignments"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"assignment_reviews": {
                  Row: {
                    "assignment_id": string,"attempt_id": string | null,"feedback": string,"id": string,"request_hash": string,"request_id": string,"reviewed_at": string,"teacher_id": string,"verdict": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignment_id": string,"attempt_id"?: string | null,"feedback"?: string,"id"?: string,"request_hash": string,"request_id": string,"reviewed_at"?: string,"teacher_id": string,"verdict": string
                  }
                  Update: {
                    "assignment_id"?: string,"attempt_id"?: string | null,"feedback"?: string,"id"?: string,"request_hash"?: string,"request_id"?: string,"reviewed_at"?: string,"teacher_id"?: string,"verdict"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assignment_reviews_teacher_id_assignment_id_fkey"
      columns: ["teacher_id","assignment_id"]
isOneToOne: false
      referencedRelation: "training_assignments"
      referencedColumns: ["teacher_id","id"]
    },{
      foreignKeyName: "assignment_reviews_teacher_id_attempt_id_fkey"
      columns: ["teacher_id","attempt_id"]
isOneToOne: false
      referencedRelation: "assignment_attempts"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"billing_accounts": {
                  Row: {
                    "account_kind": string,"contact_id": string | null,"created_at": string,"display_name": string,"id": string,"last_request_hash": string | null,"last_request_id": string | null,"revision": number,"status": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_kind"?: string,"contact_id"?: string | null,"created_at"?: string,"display_name": string,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"revision"?: number,"status"?: string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "account_kind"?: string,"contact_id"?: string | null,"created_at"?: string,"display_name"?: string,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"revision"?: number,"status"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_accounts_contact_id_teacher_id_fkey"
      columns: ["contact_id","teacher_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "billing_accounts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"capability_definitions": {
                  Row: {
                    "active": boolean,"created_at": string,"definition_version": number,"key": string,"kind": string,"security_class": string,"unit": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"definition_version"?: number,"key": string,"kind": string,"security_class"?: string,"unit"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"definition_version"?: number,"key"?: string,"kind"?: string,"security_class"?: string,"unit"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"ccp_credit_redemption_return_receipts": {
                  Row: {
                    "created_at": string,"redemption_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"redemption_id": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"redemption_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_credit_redemption_return_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"ccp_delivery_outbox": {
                  Row: {
                    "attempts": number,"claim_token": string | null,"claimed_at": string | null,"created_at": string,"event_key": string,"failure_code": string | null,"id": string,"kind": string,"next_attempt_at": string,"payload": NonNullable<Json>,"provider_receipt": string | null,"sent_at": string | null,"session_id": string,"state": string,"student_id": string | null,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"claim_token"?: string | null,"claimed_at"?: string | null,"created_at"?: string,"event_key": string,"failure_code"?: string | null,"id"?: string,"kind": string,"next_attempt_at"?: string,"payload": NonNullable<Json>,"provider_receipt"?: string | null,"sent_at"?: string | null,"session_id": string,"state"?: string,"student_id"?: string | null,"teacher_id": string
                  }
                  Update: {
                    "attempts"?: number,"claim_token"?: string | null,"claimed_at"?: string | null,"created_at"?: string,"event_key"?: string,"failure_code"?: string | null,"id"?: string,"kind"?: string,"next_attempt_at"?: string,"payload"?: NonNullable<Json>,"provider_receipt"?: string | null,"sent_at"?: string | null,"session_id"?: string,"state"?: string,"student_id"?: string | null,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_delivery_outbox_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ccp_delivery_outbox_session_id_student_id_fkey"
      columns: ["session_id","student_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id"]
    },{
      foreignKeyName: "ccp_delivery_outbox_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"ccp_event_request_receipts": {
                  Row: {
                    "created_at": string,"mutation_hash": string,"request_id": string,"response": NonNullable<Json>,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"mutation_hash": string,"request_id": string,"response": NonNullable<Json>,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"mutation_hash"?: string,"request_id"?: string,"response"?: NonNullable<Json>,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_event_request_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"ccp_historical_attendance_evidence": {
                  Row: {
                    "attendance_status": string,"attended_on": string | null,"batch_id": string,"created_at": string,"id": string,"lesson_count": number,"mode": string,"period_end": string | null,"period_start": string | null,"school_year_end": string,"school_year_start": string,"source_label": string,"source_row": number,"source_sha256": string,"source_timezone": string,"student_id": string,"teacher_id": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attendance_status": string,"attended_on"?: string | null,"batch_id": string,"created_at"?: string,"id"?: string,"lesson_count": number,"mode": string,"period_end"?: string | null,"period_start"?: string | null,"school_year_end": string,"school_year_start": string,"source_label"?: string,"source_row": number,"source_sha256": string,"source_timezone": string,"student_id": string,"teacher_id": string,"workplace_id": string
                  }
                  Update: {
                    "attendance_status"?: string,"attended_on"?: string | null,"batch_id"?: string,"created_at"?: string,"id"?: string,"lesson_count"?: number,"mode"?: string,"period_end"?: string | null,"period_start"?: string | null,"school_year_end"?: string,"school_year_start"?: string,"source_label"?: string,"source_row"?: number,"source_sha256"?: string,"source_timezone"?: string,"student_id"?: string,"teacher_id"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_historical_attendance_evidence_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ccp_historical_teacher_student"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "ccp_historical_teacher_workplace"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"ccp_historical_import_stages": {
                  Row: {
                    "bytes": number,"created_at": string,"expires_at": string,"filename": string,"id": string,"sha256": string,"storage_path": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bytes": number,"created_at"?: string,"expires_at"?: string,"filename": string,"id"?: string,"sha256": string,"storage_path": string,"teacher_id": string
                  }
                  Update: {
                    "bytes"?: number,"created_at"?: string,"expires_at"?: string,"filename"?: string,"id"?: string,"sha256"?: string,"storage_path"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_historical_import_stages_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"ccp_session_attendance_audit": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_role": string,"after_value": Json | null,"before_value": Json | null,"id": string,"recorded_at": string,"session_id": string,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_role": string,"after_value"?: Json | null,"before_value"?: Json | null,"id"?: string,"recorded_at"?: string,"session_id": string,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_role"?: string,"after_value"?: Json | null,"before_value"?: Json | null,"id"?: string,"recorded_at"?: string,"session_id"?: string,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_session_attendance_audit_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ccp_session_attendance_audit_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"ccp_session_note_audit": {
                  Row: {
                    "after_value": NonNullable<Json>,"before_value": Json | null,"id": string,"note_id": string,"request_id": string,"session_id": string,"student_id": string | null,"teacher_id": string,"written_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "after_value": NonNullable<Json>,"before_value"?: Json | null,"id"?: string,"note_id": string,"request_id": string,"session_id": string,"student_id"?: string | null,"teacher_id": string,"written_at"?: string
                  }
                  Update: {
                    "after_value"?: NonNullable<Json>,"before_value"?: Json | null,"id"?: string,"note_id"?: string,"request_id"?: string,"session_id"?: string,"student_id"?: string | null,"teacher_id"?: string,"written_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_session_note_audit_note_id_fkey"
      columns: ["note_id"]
isOneToOne: false
      referencedRelation: "session_notes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ccp_session_note_audit_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ccp_session_note_audit_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"ccp_student_create_receipts": {
                  Row: {
                    "created_at": string,"created_contact_id": string | null,"mutation_hash": string,"request_id": string,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_contact_id"?: string | null,"mutation_hash": string,"request_id": string,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_contact_id"?: string | null,"mutation_hash"?: string,"request_id"?: string,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_student_create_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"ccp_successor_backup_restore_receipts": {
                  Row: {
                    "created_at": string,"digest": string,"result": NonNullable<Json>,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"digest": string,"result": NonNullable<Json>,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"digest"?: string,"result"?: NonNullable<Json>,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_successor_backup_restore_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"ccp_successor_recovery_contexts": {
                  Row: {
                    "operation": string,"teacher_id": string,"transaction_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operation": string,"teacher_id": string,"transaction_id": string
                  }
                  Update: {
                    "operation"?: string,"teacher_id"?: string,"transaction_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ccp_teacher_account_erasure_receipts": {
                  Row: {
                    "completed_at": string,"owner_binding": string,"request_id": string,"result": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string,"owner_binding": string,"request_id": string,"result": NonNullable<Json>
                  }
                  Update: {
                    "completed_at"?: string,"owner_binding"?: string,"request_id"?: string,"result"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"ccp_teacher_account_erasure_requests": {
                  Row: {
                    "request_id": string,"requested_at": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "request_id": string,"requested_at"?: string,"teacher_id": string
                  }
                  Update: {
                    "request_id"?: string,"requested_at"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_teacher_account_erasure_requests_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"chess_drills": {
                  Row: {
                    "instructions": string,"material_id": string,"mode": string,"repetitions": number | null,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "instructions": string,"material_id": string,"mode"?: string,"repetitions"?: number | null,"teacher_id": string
                  }
                  Update: {
                    "instructions"?: string,"material_id"?: string,"mode"?: string,"repetitions"?: number | null,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chess_drills_teacher_id_material_id_fkey"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"chess_games": {
                  Row: {
                    "black_player": string,"material_id": string,"pgn": string,"result": string,"teacher_id": string,"white_player": string
                  }
                  ComputedFields: never
                  Insert: {
                    "black_player"?: string,"material_id": string,"pgn": string,"result"?: string,"teacher_id": string,"white_player"?: string
                  }
                  Update: {
                    "black_player"?: string,"material_id"?: string,"pgn"?: string,"result"?: string,"teacher_id"?: string,"white_player"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chess_games_teacher_id_material_id_fkey"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"chess_material_default_history": {
                  Row: {
                    "action": string,"after_value": NonNullable<Json>,"before_value": Json | null,"created_at": string,"default_id": string,"id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"after_value": NonNullable<Json>,"before_value"?: Json | null,"created_at"?: string,"default_id": string,"id"?: string,"teacher_id": string
                  }
                  Update: {
                    "action"?: string,"after_value"?: NonNullable<Json>,"before_value"?: Json | null,"created_at"?: string,"default_id"?: string,"id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chess_material_default_history_default_id_fkey"
      columns: ["default_id"]
isOneToOne: false
      referencedRelation: "chess_material_defaults"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chess_material_default_history_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"chess_material_defaults": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"group_id": string | null,"id": string,"label": string,"notes": string,"request_id": string,"teacher_id": string,"updated_at": string,"url": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"group_id"?: string | null,"id"?: string,"label": string,"notes"?: string,"request_id": string,"teacher_id": string,"updated_at"?: string,"url": string,"workplace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"group_id"?: string | null,"id"?: string,"label"?: string,"notes"?: string,"request_id"?: string,"teacher_id"?: string,"updated_at"?: string,"url"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chess_material_defaults_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chess_material_defaults_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chess_material_defaults_workplace_id_fkey"
      columns: ["workplace_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id"]
    }
                  ]
                },"chess_observations": {
                  Row: {
                    "category_id": string,"created_at": string,"id": string,"learning_stage": string | null,"observation": string,"observed_at": string,"request_id": string | null,"session_id": string | null,"source": string,"student_id": string,"teacher_id": string,"updated_at": string,"verified_at": string | null,"verified_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"created_at"?: string,"id"?: string,"learning_stage"?: string | null,"observation": string,"observed_at"?: string,"request_id"?: string | null,"session_id"?: string | null,"source": string,"student_id": string,"teacher_id": string,"updated_at"?: string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Update: {
                    "category_id"?: string,"created_at"?: string,"id"?: string,"learning_stage"?: string | null,"observation"?: string,"observed_at"?: string,"request_id"?: string | null,"session_id"?: string | null,"source"?: string,"student_id"?: string,"teacher_id"?: string,"updated_at"?: string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "chess_observations_category_id_teacher_id_fkey"
      columns: ["category_id","teacher_id"]
isOneToOne: false
      referencedRelation: "chess_skill_categories"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "chess_observations_session_id_student_id_fkey"
      columns: ["session_id","student_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id"]
    },{
      foreignKeyName: "chess_observations_session_id_teacher_id_fkey"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "chess_observations_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "chess_observations_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"chess_puzzles": {
                  Row: {
                    "fen": string,"material_id": string,"solution": string | null,"teacher_id": string,"themes": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "fen": string,"material_id": string,"solution"?: string | null,"teacher_id": string,"themes"?: (string)[]
                  }
                  Update: {
                    "fen"?: string,"material_id"?: string,"solution"?: string | null,"teacher_id"?: string,"themes"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "chess_puzzles_teacher_id_material_id_fkey"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"chess_skill_categories": {
                  Row: {
                    "created_at": string,"description": string,"id": string,"name": string,"sort_order": number,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"id"?: string,"name": string,"sort_order"?: number,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chess_skill_categories_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"chess_study_chapters": {
                  Row: {
                    "chapter_id": string | null,"material_id": string,"provider": string,"study_id": string | null,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_id"?: string | null,"material_id": string,"provider"?: string,"study_id"?: string | null,"teacher_id": string
                  }
                  Update: {
                    "chapter_id"?: string | null,"material_id"?: string,"provider"?: string,"study_id"?: string | null,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chess_study_chapters_teacher_id_material_id_fkey"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"class_groups": {
                  Row: {
                    "coaching_defaults_revision": number,"created_at": string,"default_duration_minutes": number | null,"default_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"default_location": Database["public"]['CompositeTypes']["coaching_location"] | null,"id": string,"name": string,"teacher_id": string,"updated_at": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "coaching_defaults_revision"?: number,"created_at"?: string,"default_duration_minutes"?: number | null,"default_duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"id"?: string,"name": string,"teacher_id": string,"updated_at"?: string,"workplace_id": string
                  }
                  Update: {
                    "coaching_defaults_revision"?: number,"created_at"?: string,"default_duration_minutes"?: number | null,"default_duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"id"?: string,"name"?: string,"teacher_id"?: string,"updated_at"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_groups_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_groups_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"compensation_agreement_components": {
                  Row: {
                    "amount_minor": number | null,"component_key": string,"component_role": Database["public"]['Enums']["coaching_component_role"],"eligibility": Database["public"]['Enums']["coaching_component_eligibility"],"extra_all_qualifying_confirmed": boolean,"hourly_basis": Database["public"]['Enums']["coaching_hourly_basis"] | null,"id": string,"kind": Database["public"]['Enums']["coaching_component_kind"],"ordinal": number,"period_cadence": Database["public"]['Enums']["coaching_period_cadence"] | null,"previous_component_id": string | null,"rate_basis_points": number | null,"revenue_basis": Database["public"]['Enums']["coaching_revenue_basis"] | null,"teacher_id": string,"threshold_quantity": number | null,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor"?: number | null,"component_key"?: string,"component_role": Database["public"]['Enums']["coaching_component_role"],"eligibility"?: Database["public"]['Enums']["coaching_component_eligibility"],"extra_all_qualifying_confirmed"?: boolean,"hourly_basis"?: Database["public"]['Enums']["coaching_hourly_basis"] | null,"id"?: string,"kind": Database["public"]['Enums']["coaching_component_kind"],"ordinal": number,"period_cadence"?: Database["public"]['Enums']["coaching_period_cadence"] | null,"previous_component_id"?: string | null,"rate_basis_points"?: number | null,"revenue_basis"?: Database["public"]['Enums']["coaching_revenue_basis"] | null,"teacher_id": string,"threshold_quantity"?: number | null,"version_id": string
                  }
                  Update: {
                    "amount_minor"?: number | null,"component_key"?: string,"component_role"?: Database["public"]['Enums']["coaching_component_role"],"eligibility"?: Database["public"]['Enums']["coaching_component_eligibility"],"extra_all_qualifying_confirmed"?: boolean,"hourly_basis"?: Database["public"]['Enums']["coaching_hourly_basis"] | null,"id"?: string,"kind"?: Database["public"]['Enums']["coaching_component_kind"],"ordinal"?: number,"period_cadence"?: Database["public"]['Enums']["coaching_period_cadence"] | null,"previous_component_id"?: string | null,"rate_basis_points"?: number | null,"revenue_basis"?: Database["public"]['Enums']["coaching_revenue_basis"] | null,"teacher_id"?: string,"threshold_quantity"?: number | null,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "compensation_agreement_compon_previous_component_id_teache_fkey"
      columns: ["previous_component_id","teacher_id"]
isOneToOne: false
      referencedRelation: "compensation_agreement_components"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "compensation_agreement_components_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "compensation_agreement_components_version_id_teacher_id_fkey"
      columns: ["version_id","teacher_id"]
isOneToOne: false
      referencedRelation: "compensation_agreement_versions"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"compensation_agreement_versions": {
                  Row: {
                    "agreement_id": string,"agreement_role": Database["public"]['Enums']["coaching_agreement_role"],"approval_request_id": string,"bill_attended": boolean,"bill_instructor_availability": boolean,"bill_instructor_work": boolean,"bill_late_student_cancel": boolean,"bill_makeup": boolean,"bill_no_show": boolean,"bill_teacher_cancel": boolean,"bill_timely_student_cancel": boolean,"billing_account_id": string | null,"created_at": string,"credit_selection_policy": string | null,"currency": string,"currency_exponent": number,"effective_from": string,"effective_to": string | null,"id": string,"model": Database["public"]['Enums']["coaching_agreement_model"],"payer_mode": Database["public"]['Enums']["coaching_payer_mode"],"period_end": string | null,"period_start": string | null,"request_hash": string,"revision": number,"teacher_id": string,"terms_note": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreement_id": string,"agreement_role": Database["public"]['Enums']["coaching_agreement_role"],"approval_request_id": string,"bill_attended"?: boolean,"bill_instructor_availability"?: boolean,"bill_instructor_work"?: boolean,"bill_late_student_cancel"?: boolean,"bill_makeup"?: boolean,"bill_no_show"?: boolean,"bill_teacher_cancel"?: boolean,"bill_timely_student_cancel"?: boolean,"billing_account_id"?: string | null,"created_at"?: string,"credit_selection_policy"?: string | null,"currency": string,"currency_exponent"?: never,"effective_from": string,"effective_to"?: string | null,"id"?: string,"model": Database["public"]['Enums']["coaching_agreement_model"],"payer_mode": Database["public"]['Enums']["coaching_payer_mode"],"period_end"?: string | null,"period_start"?: string | null,"request_hash": string,"revision": number,"teacher_id": string,"terms_note"?: string,"workplace_id": string
                  }
                  Update: {
                    "agreement_id"?: string,"agreement_role"?: Database["public"]['Enums']["coaching_agreement_role"],"approval_request_id"?: string,"bill_attended"?: boolean,"bill_instructor_availability"?: boolean,"bill_instructor_work"?: boolean,"bill_late_student_cancel"?: boolean,"bill_makeup"?: boolean,"bill_no_show"?: boolean,"bill_teacher_cancel"?: boolean,"bill_timely_student_cancel"?: boolean,"billing_account_id"?: string | null,"created_at"?: string,"credit_selection_policy"?: string | null,"currency"?: string,"currency_exponent"?: never,"effective_from"?: string,"effective_to"?: string | null,"id"?: string,"model"?: Database["public"]['Enums']["coaching_agreement_model"],"payer_mode"?: Database["public"]['Enums']["coaching_payer_mode"],"period_end"?: string | null,"period_start"?: string | null,"request_hash"?: string,"revision"?: number,"teacher_id"?: string,"terms_note"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "compensation_agreement_versio_agreement_id_teacher_id_work_fkey"
      columns: ["agreement_id","teacher_id","workplace_id","agreement_role"]
isOneToOne: false
      referencedRelation: "compensation_agreements"
      referencedColumns: ["id","teacher_id","workplace_id","agreement_role"]
    },{
      foreignKeyName: "compensation_agreement_versio_billing_account_id_teacher_i_fkey"
      columns: ["billing_account_id","teacher_id"]
isOneToOne: false
      referencedRelation: "billing_accounts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "compensation_agreement_versions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"compensation_agreements": {
                  Row: {
                    "agreement_role": Database["public"]['Enums']["coaching_agreement_role"],"created_at": string,"exact_session_id": string | null,"group_id": string | null,"id": string,"revision": number,"series_id": string | null,"status": string,"student_id": string | null,"teacher_id": string,"updated_at": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreement_role": Database["public"]['Enums']["coaching_agreement_role"],"created_at"?: string,"exact_session_id"?: string | null,"group_id"?: string | null,"id"?: string,"revision"?: number,"series_id"?: string | null,"status"?: string,"student_id"?: string | null,"teacher_id": string,"updated_at"?: string,"workplace_id": string
                  }
                  Update: {
                    "agreement_role"?: Database["public"]['Enums']["coaching_agreement_role"],"created_at"?: string,"exact_session_id"?: string | null,"group_id"?: string | null,"id"?: string,"revision"?: number,"series_id"?: string | null,"status"?: string,"student_id"?: string | null,"teacher_id"?: string,"updated_at"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "compensation_agreements_exact_session_id_student_id_teache_fkey"
      columns: ["exact_session_id","student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id","teacher_id"]
    },{
      foreignKeyName: "compensation_agreements_exact_session_id_teacher_id_workpl_fkey"
      columns: ["exact_session_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "compensation_agreements_group_id_teacher_id_workplace_id_fkey"
      columns: ["group_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "compensation_agreements_series_id_teacher_id_workplace_id_fkey"
      columns: ["series_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "lesson_slots"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "compensation_agreements_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "compensation_agreements_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "compensation_agreements_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"compensation_revenue_evidence": {
                  Row: {
                    "allocation_id": string | null,"basis": Database["public"]['Enums']["coaching_revenue_basis"],"component_id": string,"created_at": string,"currency": string,"external_reference": string | null,"id": string,"period_end": string,"period_start": string,"request_id": string,"teacher_id": string,"verification_note": string,"verified_amount_minor": number
                  }
                  ComputedFields: never
                  Insert: {
                    "allocation_id"?: string | null,"basis": Database["public"]['Enums']["coaching_revenue_basis"],"component_id": string,"created_at"?: string,"currency": string,"external_reference"?: string | null,"id"?: string,"period_end": string,"period_start": string,"request_id": string,"teacher_id": string,"verification_note": string,"verified_amount_minor": number
                  }
                  Update: {
                    "allocation_id"?: string | null,"basis"?: Database["public"]['Enums']["coaching_revenue_basis"],"component_id"?: string,"created_at"?: string,"currency"?: string,"external_reference"?: string | null,"id"?: string,"period_end"?: string,"period_start"?: string,"request_id"?: string,"teacher_id"?: string,"verification_note"?: string,"verified_amount_minor"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "compensation_revenue_evidence_allocation_id_teacher_id_fkey"
      columns: ["allocation_id","teacher_id"]
isOneToOne: false
      referencedRelation: "payment_allocations"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "compensation_revenue_evidence_component_id_teacher_id_fkey"
      columns: ["component_id","teacher_id"]
isOneToOne: false
      referencedRelation: "compensation_agreement_components"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "compensation_revenue_evidence_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"compensation_version_closures": {
                  Row: {
                    "created_at": string,"ends_on": string,"reason": string,"request_id": string,"teacher_id": string,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_on": string,"reason": string,"request_id": string,"teacher_id": string,"version_id": string
                  }
                  Update: {
                    "created_at"?: string,"ends_on"?: string,"reason"?: string,"request_id"?: string,"teacher_id"?: string,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "compensation_version_closures_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "compensation_version_closures_version_id_teacher_id_fkey"
      columns: ["version_id","teacher_id"]
isOneToOne: false
      referencedRelation: "compensation_agreement_versions"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"contacts": {
                  Row: {
                    "created_at": string,"display_name": string,"email": string | null,"id": string,"kind": string,"last_request_hash": string | null,"last_request_id": string | null,"phone": string | null,"preferred_locale": string | null,"revision": number,"status": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"email"?: string | null,"id"?: string,"kind"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"phone"?: string | null,"preferred_locale"?: string | null,"revision"?: number,"status"?: string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"email"?: string | null,"id"?: string,"kind"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"phone"?: string | null,"preferred_locale"?: string | null,"revision"?: number,"status"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contacts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"credit_adjustment_events": {
                  Row: {
                    "approval_reason": string,"approved_request_id": string,"currency": string,"evidence": NonNullable<Json>,"funding_allocation_id": string | null,"id": string,"kind": string,"new_expires_on": string | null,"package_id": string,"purchase_obligation_id": string | null,"quantity_delta": number,"recorded_at": string,"refund_reversal_id": string | null,"refund_reversal_kind": string | null,"source_payment_id": string | null,"student_id": string,"teacher_id": string,"transfer_id": string | null,"unit_kind": Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_reason": string,"approved_request_id": string,"currency": string,"evidence": NonNullable<Json>,"funding_allocation_id"?: string | null,"id"?: string,"kind": string,"new_expires_on"?: string | null,"package_id": string,"purchase_obligation_id"?: string | null,"quantity_delta": number,"recorded_at"?: string,"refund_reversal_id"?: string | null,"refund_reversal_kind"?: never,"source_payment_id"?: string | null,"student_id": string,"teacher_id": string,"transfer_id"?: string | null,"unit_kind": Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  Update: {
                    "approval_reason"?: string,"approved_request_id"?: string,"currency"?: string,"evidence"?: NonNullable<Json>,"funding_allocation_id"?: string | null,"id"?: string,"kind"?: string,"new_expires_on"?: string | null,"package_id"?: string,"purchase_obligation_id"?: string | null,"quantity_delta"?: number,"recorded_at"?: string,"refund_reversal_id"?: string | null,"refund_reversal_kind"?: never,"source_payment_id"?: string | null,"student_id"?: string,"teacher_id"?: string,"transfer_id"?: string | null,"unit_kind"?: Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_adjustment_events_funding_allocation_id_teacher_id__fkey"
      columns: ["funding_allocation_id","teacher_id","source_payment_id","purchase_obligation_id"]
isOneToOne: false
      referencedRelation: "payment_allocations"
      referencedColumns: ["id","teacher_id","received_payment_id","obligation_id"]
    },{
      foreignKeyName: "credit_adjustment_events_package_id_teacher_id_purchase_ob_fkey"
      columns: ["package_id","teacher_id","purchase_obligation_id"]
isOneToOne: false
      referencedRelation: "credit_packages"
      referencedColumns: ["id","teacher_id","purchase_obligation_id"]
    },{
      foreignKeyName: "credit_adjustment_events_package_id_teacher_id_student_id__fkey"
      columns: ["package_id","teacher_id","student_id","unit_kind","currency"]
isOneToOne: false
      referencedRelation: "credit_packages"
      referencedColumns: ["id","teacher_id","student_id","unit_kind","currency"]
    },{
      foreignKeyName: "credit_adjustment_events_refund_reversal_id_teacher_id_sou_fkey"
      columns: ["refund_reversal_id","teacher_id","source_payment_id","refund_reversal_kind"]
isOneToOne: false
      referencedRelation: "financial_reversals"
      referencedColumns: ["id","teacher_id","received_payment_id","kind"]
    },{
      foreignKeyName: "credit_adjustment_events_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"credit_entitlement_lot_debits": {
                  Row: {
                    "adjustment_event_id": string | null,"created_at": string,"id": string,"lot_id": string,"package_id": string,"quantity": number,"redemption_id": string | null,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "adjustment_event_id"?: string | null,"created_at"?: string,"id"?: string,"lot_id": string,"package_id": string,"quantity": number,"redemption_id"?: string | null,"teacher_id": string
                  }
                  Update: {
                    "adjustment_event_id"?: string | null,"created_at"?: string,"id"?: string,"lot_id"?: string,"package_id"?: string,"quantity"?: number,"redemption_id"?: string | null,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_entitlement_lot_debits_adjustment_event_id_teacher__fkey"
      columns: ["adjustment_event_id","teacher_id","package_id"]
isOneToOne: false
      referencedRelation: "credit_adjustment_events"
      referencedColumns: ["id","teacher_id","package_id"]
    },{
      foreignKeyName: "credit_entitlement_lot_debits_lot_id_teacher_id_package_id_fkey"
      columns: ["lot_id","teacher_id","package_id"]
isOneToOne: false
      referencedRelation: "credit_entitlement_lots"
      referencedColumns: ["id","teacher_id","package_id"]
    },{
      foreignKeyName: "credit_entitlement_lot_debits_redemption_id_teacher_id_pac_fkey"
      columns: ["redemption_id","teacher_id","package_id"]
isOneToOne: false
      referencedRelation: "credit_redemptions"
      referencedColumns: ["id","teacher_id","package_id"]
    },{
      foreignKeyName: "credit_entitlement_lot_debits_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"credit_entitlement_lots": {
                  Row: {
                    "created_at": string,"created_by_adjustment_id": string | null,"currency": string,"id": string,"kind": string,"origin_lot_id": string | null,"origin_package_id": string,"origin_purchase_obligation_id": string | null,"package_id": string,"quantity": number,"source_lot_id": string | null,"teacher_id": string,"unit_kind": Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by_adjustment_id"?: string | null,"currency": string,"id"?: string,"kind": string,"origin_lot_id"?: string | null,"origin_package_id": string,"origin_purchase_obligation_id"?: string | null,"package_id": string,"quantity": number,"source_lot_id"?: string | null,"teacher_id": string,"unit_kind": Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  Update: {
                    "created_at"?: string,"created_by_adjustment_id"?: string | null,"currency"?: string,"id"?: string,"kind"?: string,"origin_lot_id"?: string | null,"origin_package_id"?: string,"origin_purchase_obligation_id"?: string | null,"package_id"?: string,"quantity"?: number,"source_lot_id"?: string | null,"teacher_id"?: string,"unit_kind"?: Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_entitlement_lots_created_by_adjustment_id_teacher_i_fkey"
      columns: ["created_by_adjustment_id","teacher_id","package_id"]
isOneToOne: false
      referencedRelation: "credit_adjustment_events"
      referencedColumns: ["id","teacher_id","package_id"]
    },{
      foreignKeyName: "credit_entitlement_lots_origin_lot_id_teacher_id_unit_kind_fkey"
      columns: ["origin_lot_id","teacher_id","unit_kind","currency"]
isOneToOne: false
      referencedRelation: "credit_entitlement_lots"
      referencedColumns: ["id","teacher_id","unit_kind","currency"]
    },{
      foreignKeyName: "credit_entitlement_lots_origin_package_id_teacher_id_origi_fkey"
      columns: ["origin_package_id","teacher_id","origin_purchase_obligation_id"]
isOneToOne: false
      referencedRelation: "credit_packages"
      referencedColumns: ["id","teacher_id","purchase_obligation_id"]
    },{
      foreignKeyName: "credit_entitlement_lots_origin_package_id_teacher_id_unit__fkey"
      columns: ["origin_package_id","teacher_id","unit_kind","currency"]
isOneToOne: false
      referencedRelation: "credit_packages"
      referencedColumns: ["id","teacher_id","unit_kind","currency"]
    },{
      foreignKeyName: "credit_entitlement_lots_package_id_teacher_id_unit_kind_cu_fkey"
      columns: ["package_id","teacher_id","unit_kind","currency"]
isOneToOne: false
      referencedRelation: "credit_packages"
      referencedColumns: ["id","teacher_id","unit_kind","currency"]
    },{
      foreignKeyName: "credit_entitlement_lots_source_lot_id_teacher_id_unit_kind_fkey"
      columns: ["source_lot_id","teacher_id","unit_kind","currency"]
isOneToOne: false
      referencedRelation: "credit_entitlement_lots"
      referencedColumns: ["id","teacher_id","unit_kind","currency"]
    },{
      foreignKeyName: "credit_entitlement_lots_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"credit_packages": {
                  Row: {
                    "billing_account_id": string,"block_minutes": number | null,"block_rounding": Database["public"]['Enums']["coaching_credit_rounding"] | null,"cancellation_deduction_quantity": number | null,"consume_late_cancel": boolean,"consume_makeup": boolean,"consume_no_show": boolean,"consume_teacher_cancel": boolean,"consume_timely_cancel": boolean,"created_at": string,"currency": string,"currency_exponent": number,"deduction_quantity": number | null,"duration_basis": Database["public"]['Enums']["coaching_credit_duration_basis"] | null,"expires_on": string | null,"funding_policy": string,"group_id": string | null,"id": string,"lesson_scope": Database["public"]['Enums']["coaching_credit_scope"],"purchase_obligation_id": string | null,"quantity": number,"request_hash": string,"request_id": string,"required_duration_minutes": number | null,"starts_on": string,"student_id": string,"teacher_id": string,"unit_kind": Database["public"]['Enums']["coaching_credit_unit"],"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_account_id": string,"block_minutes"?: number | null,"block_rounding"?: Database["public"]['Enums']["coaching_credit_rounding"] | null,"cancellation_deduction_quantity"?: number | null,"consume_late_cancel"?: boolean,"consume_makeup"?: boolean,"consume_no_show"?: boolean,"consume_teacher_cancel"?: boolean,"consume_timely_cancel"?: boolean,"created_at"?: string,"currency": string,"currency_exponent"?: never,"deduction_quantity"?: number | null,"duration_basis"?: Database["public"]['Enums']["coaching_credit_duration_basis"] | null,"expires_on"?: string | null,"funding_policy": string,"group_id"?: string | null,"id"?: string,"lesson_scope"?: Database["public"]['Enums']["coaching_credit_scope"],"purchase_obligation_id"?: string | null,"quantity": number,"request_hash": string,"request_id": string,"required_duration_minutes"?: number | null,"starts_on": string,"student_id": string,"teacher_id": string,"unit_kind": Database["public"]['Enums']["coaching_credit_unit"],"workplace_id": string
                  }
                  Update: {
                    "billing_account_id"?: string,"block_minutes"?: number | null,"block_rounding"?: Database["public"]['Enums']["coaching_credit_rounding"] | null,"cancellation_deduction_quantity"?: number | null,"consume_late_cancel"?: boolean,"consume_makeup"?: boolean,"consume_no_show"?: boolean,"consume_teacher_cancel"?: boolean,"consume_timely_cancel"?: boolean,"created_at"?: string,"currency"?: string,"currency_exponent"?: never,"deduction_quantity"?: number | null,"duration_basis"?: Database["public"]['Enums']["coaching_credit_duration_basis"] | null,"expires_on"?: string | null,"funding_policy"?: string,"group_id"?: string | null,"id"?: string,"lesson_scope"?: Database["public"]['Enums']["coaching_credit_scope"],"purchase_obligation_id"?: string | null,"quantity"?: number,"request_hash"?: string,"request_id"?: string,"required_duration_minutes"?: number | null,"starts_on"?: string,"student_id"?: string,"teacher_id"?: string,"unit_kind"?: Database["public"]['Enums']["coaching_credit_unit"],"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_packages_billing_account_id_teacher_id_fkey"
      columns: ["billing_account_id","teacher_id"]
isOneToOne: false
      referencedRelation: "billing_accounts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "credit_packages_group_id_teacher_id_workplace_id_fkey"
      columns: ["group_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "credit_packages_purchase_obligation_id_teacher_id_billing__fkey"
      columns: ["purchase_obligation_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "financial_obligations"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "credit_packages_purchase_obligation_id_teacher_id_id_fkey"
      columns: ["purchase_obligation_id","teacher_id","id"]
isOneToOne: false
      referencedRelation: "financial_obligations"
      referencedColumns: ["id","teacher_id","source_package_id"]
    },{
      foreignKeyName: "credit_packages_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "credit_packages_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credit_packages_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"credit_redemption_returns": {
                  Row: {
                    "created_at": string,"reason": string,"redemption_id": string,"request_hash": string,"request_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"reason": string,"redemption_id": string,"request_hash": string,"request_id": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"reason"?: string,"redemption_id"?: string,"request_hash"?: string,"request_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_redemption_returns_redemption_id_teacher_id_fkey"
      columns: ["redemption_id","teacher_id"]
isOneToOne: false
      referencedRelation: "credit_redemptions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "credit_redemption_returns_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"credit_redemptions": {
                  Row: {
                    "applied_rule_snapshot": NonNullable<Json>,"covered_amount_minor": number | null,"created_at": string,"currency": string,"decision_id": string,"id": string,"package_id": string,"quantity": number,"request_hash": string,"request_id": string,"session_id": string,"student_id": string,"teacher_id": string,"unit_kind": Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_rule_snapshot": NonNullable<Json>,"covered_amount_minor"?: number | null,"created_at"?: string,"currency": string,"decision_id": string,"id"?: string,"package_id": string,"quantity": number,"request_hash": string,"request_id": string,"session_id": string,"student_id": string,"teacher_id": string,"unit_kind": Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  Update: {
                    "applied_rule_snapshot"?: NonNullable<Json>,"covered_amount_minor"?: number | null,"created_at"?: string,"currency"?: string,"decision_id"?: string,"id"?: string,"package_id"?: string,"quantity"?: number,"request_hash"?: string,"request_id"?: string,"session_id"?: string,"student_id"?: string,"teacher_id"?: string,"unit_kind"?: Database["public"]['Enums']["coaching_credit_unit"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_redemptions_decision_id_teacher_id_session_id_stude_fkey"
      columns: ["decision_id","teacher_id","session_id","student_id"]
isOneToOne: false
      referencedRelation: "participant_financial_decisions"
      referencedColumns: ["id","teacher_id","session_id","student_id"]
    },{
      foreignKeyName: "credit_redemptions_package_id_teacher_id_student_id_unit_k_fkey"
      columns: ["package_id","teacher_id","student_id","unit_kind","currency"]
isOneToOne: false
      referencedRelation: "credit_packages"
      referencedColumns: ["id","teacher_id","student_id","unit_kind","currency"]
    },{
      foreignKeyName: "credit_redemptions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"entitlement_audit_events": {
                  Row: {
                    "action": string,"actor_id": string | null,"id": string,"occurred_at": string,"reason": string,"request_id": string,"revision_after": number | null,"revision_before": number | null,"source": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"id"?: string,"occurred_at"?: string,"reason": string,"request_id": string,"revision_after"?: number | null,"revision_before"?: number | null,"source": string,"teacher_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"id"?: string,"occurred_at"?: string,"reason"?: string,"request_id"?: string,"revision_after"?: number | null,"revision_before"?: number | null,"source"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "entitlement_audit_events_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"event_email_deliveries": {
                  Row: {
                    "content_hash": string,"created_at": string,"event_id": string,"id": string,"mode": string,"portal_event_invitation_id": string,"sent_at": string | null,"status": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content_hash": string,"created_at"?: string,"event_id": string,"id"?: string,"mode": string,"portal_event_invitation_id": string,"sent_at"?: string | null,"status"?: string,"teacher_id": string
                  }
                  Update: {
                    "content_hash"?: string,"created_at"?: string,"event_id"?: string,"id"?: string,"mode"?: string,"portal_event_invitation_id"?: string,"sent_at"?: string | null,"status"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_email_deliveries_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_email_deliveries_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_email_invitation_owner_fk"
      columns: ["portal_event_invitation_id","teacher_id"]
isOneToOne: false
      referencedRelation: "portal_event_invitations"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"event_students": {
                  Row: {
                    "event_id": string,"id": string,"repertoire": string,"sort_order": number,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"id"?: string,"repertoire"?: string,"sort_order"?: number,"student_id": string
                  }
                  Update: {
                    "event_id"?: string,"id"?: string,"repertoire"?: string,"sort_order"?: number,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_students_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_students_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "created_at": string,"description": string,"ends_at": string | null,"id": string,"location": string,"reminder_sent_at": string | null,"send_reminder": boolean,"starts_at": string,"teacher_id": string,"title": string,"updated_at": string,"workplace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"ends_at"?: string | null,"id"?: string,"location"?: string,"reminder_sent_at"?: string | null,"send_reminder"?: boolean,"starts_at": string,"teacher_id": string,"title": string,"updated_at"?: string,"workplace_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"ends_at"?: string | null,"id"?: string,"location"?: string,"reminder_sent_at"?: string | null,"send_reminder"?: boolean,"starts_at"?: string,"teacher_id"?: string,"title"?: string,"updated_at"?: string,"workplace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_owned_workplace_fk"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "events_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"financial_obligations": {
                  Row: {
                    "adjusts_obligation_id": string | null,"agreement_version_id": string | null,"amount_cents": number,"approval_request_id": string,"billing_account_id": string,"calculation_snapshot": NonNullable<Json>,"created_at": string,"currency": string,"currency_exponent": number,"group_id": string | null,"id": string,"kind": Database["public"]['Enums']["coaching_obligation_kind"],"liability_decision_id": string | null,"period_assessment_id": string | null,"period_end": string,"period_start": string,"session_id": string | null,"source_hash": string,"source_key": string,"source_package_id": string | null,"student_id": string | null,"teacher_id": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "adjusts_obligation_id"?: string | null,"agreement_version_id"?: string | null,"amount_cents": number,"approval_request_id": string,"billing_account_id": string,"calculation_snapshot": NonNullable<Json>,"created_at"?: string,"currency": string,"currency_exponent"?: never,"group_id"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["coaching_obligation_kind"],"liability_decision_id"?: string | null,"period_assessment_id"?: string | null,"period_end": string,"period_start": string,"session_id"?: string | null,"source_hash": string,"source_key": string,"source_package_id"?: string | null,"student_id"?: string | null,"teacher_id": string,"workplace_id": string
                  }
                  Update: {
                    "adjusts_obligation_id"?: string | null,"agreement_version_id"?: string | null,"amount_cents"?: number,"approval_request_id"?: string,"billing_account_id"?: string,"calculation_snapshot"?: NonNullable<Json>,"created_at"?: string,"currency"?: string,"currency_exponent"?: never,"group_id"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["coaching_obligation_kind"],"liability_decision_id"?: string | null,"period_assessment_id"?: string | null,"period_end"?: string,"period_start"?: string,"session_id"?: string | null,"source_hash"?: string,"source_key"?: string,"source_package_id"?: string | null,"student_id"?: string | null,"teacher_id"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_obligation_exact_package_fk"
      columns: ["source_package_id","teacher_id"]
isOneToOne: false
      referencedRelation: "credit_packages"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "financial_obligations_adjusts_obligation_id_teacher_id_bil_fkey"
      columns: ["adjusts_obligation_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "financial_obligations"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "financial_obligations_agreement_version_id_teacher_id_work_fkey"
      columns: ["agreement_version_id","teacher_id","workplace_id","currency"]
isOneToOne: false
      referencedRelation: "compensation_agreement_versions"
      referencedColumns: ["id","teacher_id","workplace_id","currency"]
    },{
      foreignKeyName: "financial_obligations_billing_account_id_teacher_id_fkey"
      columns: ["billing_account_id","teacher_id"]
isOneToOne: false
      referencedRelation: "billing_accounts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "financial_obligations_group_id_teacher_id_workplace_id_fkey"
      columns: ["group_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "financial_obligations_liability_decision_fk"
      columns: ["liability_decision_id","teacher_id","session_id","student_id"]
isOneToOne: false
      referencedRelation: "participant_financial_decisions"
      referencedColumns: ["id","teacher_id","session_id","student_id"]
    },{
      foreignKeyName: "financial_obligations_period_assessment_id_teacher_id_fkey"
      columns: ["period_assessment_id","teacher_id"]
isOneToOne: false
      referencedRelation: "period_liability_assessments"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "financial_obligations_session_id_student_id_teacher_id_fkey"
      columns: ["session_id","student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id","teacher_id"]
    },{
      foreignKeyName: "financial_obligations_session_id_teacher_id_workplace_id_fkey"
      columns: ["session_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "financial_obligations_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "financial_obligations_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_obligations_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"financial_reversals": {
                  Row: {
                    "allocation_id": string | null,"amount_cents": number,"created_at": string,"effective_at": string,"id": string,"kind": string,"obligation_id": string | null,"operation_request_id": string,"provider_refund_account": string | null,"provider_refund_id": string | null,"provider_refunded_at": string | null,"reason": string,"received_payment_id": string | null,"request_hash": string,"request_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allocation_id"?: string | null,"amount_cents": number,"created_at"?: string,"effective_at": string,"id"?: string,"kind": string,"obligation_id"?: string | null,"operation_request_id": string,"provider_refund_account"?: string | null,"provider_refund_id"?: string | null,"provider_refunded_at"?: string | null,"reason": string,"received_payment_id"?: string | null,"request_hash": string,"request_id": string,"teacher_id": string
                  }
                  Update: {
                    "allocation_id"?: string | null,"amount_cents"?: number,"created_at"?: string,"effective_at"?: string,"id"?: string,"kind"?: string,"obligation_id"?: string | null,"operation_request_id"?: string,"provider_refund_account"?: string | null,"provider_refund_id"?: string | null,"provider_refunded_at"?: string | null,"reason"?: string,"received_payment_id"?: string | null,"request_hash"?: string,"request_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_reversals_allocation_id_teacher_id_fkey"
      columns: ["allocation_id","teacher_id"]
isOneToOne: false
      referencedRelation: "payment_allocations"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "financial_reversals_obligation_id_teacher_id_fkey"
      columns: ["obligation_id","teacher_id"]
isOneToOne: false
      referencedRelation: "financial_obligations"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "financial_reversals_received_payment_id_teacher_id_fkey"
      columns: ["received_payment_id","teacher_id"]
isOneToOne: false
      referencedRelation: "received_payments"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "financial_reversals_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"group_enrollments": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"created_at": string,"end_reason": string | null,"ends_on": string | null,"group_id": string,"id": string,"revision": number,"source": string,"start_date_unknown": boolean,"starts_on": string | null,"student_id": string,"teacher_id": string,"updated_at": string,"workplace_enrollment_id": string | null,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"end_reason"?: string | null,"ends_on"?: string | null,"group_id": string,"id"?: string,"revision"?: number,"source"?: string,"start_date_unknown"?: boolean,"starts_on"?: string | null,"student_id": string,"teacher_id": string,"updated_at"?: string,"workplace_enrollment_id"?: string | null,"workplace_id": string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"end_reason"?: string | null,"ends_on"?: string | null,"group_id"?: string,"id"?: string,"revision"?: number,"source"?: string,"start_date_unknown"?: boolean,"starts_on"?: string | null,"student_id"?: string,"teacher_id"?: string,"updated_at"?: string,"workplace_enrollment_id"?: string | null,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_group_membership_parent_fk"
      columns: ["workplace_enrollment_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplace_enrollments"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "group_enrollments_group_id_teacher_id_workplace_id_fkey"
      columns: ["group_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "group_enrollments_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "group_enrollments_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"group_membership_events": {
                  Row: {
                    "action": string,"actor_id": string,"after_state": NonNullable<Json>,"before_state": Json | null,"id": string,"membership_id": string,"recorded_at": string,"revision": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id": string,"after_state": NonNullable<Json>,"before_state"?: Json | null,"id"?: string,"membership_id": string,"recorded_at"?: string,"revision": number,"teacher_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string,"after_state"?: NonNullable<Json>,"before_state"?: Json | null,"id"?: string,"membership_id"?: string,"recorded_at"?: string,"revision"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_membership_events_membership_id_teacher_id_fkey"
      columns: ["membership_id","teacher_id"]
isOneToOne: false
      referencedRelation: "group_enrollments"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"invoice_checkout_attempts": {
                  Row: {
                    "billing_account_id": string,"checkout_session_id": string,"checkout_url": string,"created_at": string,"currency": string,"expected_amount_minor": number,"id": string,"invoice_id": string,"invoice_revision": number,"provider_account": string,"received_payment_id": string | null,"resolved_at": string | null,"state": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_account_id": string,"checkout_session_id": string,"checkout_url": string,"created_at"?: string,"currency": string,"expected_amount_minor": number,"id"?: string,"invoice_id": string,"invoice_revision": number,"provider_account": string,"received_payment_id"?: string | null,"resolved_at"?: string | null,"state"?: string,"teacher_id": string
                  }
                  Update: {
                    "billing_account_id"?: string,"checkout_session_id"?: string,"checkout_url"?: string,"created_at"?: string,"currency"?: string,"expected_amount_minor"?: number,"id"?: string,"invoice_id"?: string,"invoice_revision"?: number,"provider_account"?: string,"received_payment_id"?: string | null,"resolved_at"?: string | null,"state"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_checkout_attempts_invoice_id_teacher_id_billing_ac_fkey"
      columns: ["invoice_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "invoice_checkout_attempts_received_payment_id_teacher_id_b_fkey"
      columns: ["received_payment_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "received_payments"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "invoice_checkout_attempts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_delivery_claims": {
                  Row: {
                    "attempt_id": string | null,"claimed_at": string | null,"created_at": string,"document_hash": string,"document_revision": number,"id": string,"invoice_id": string,"pdf_base64": string | null,"pdf_sha256": string | null,"recipient_contact_id": string,"recipient_hash": string,"recipient_revision": number,"request_id": string,"resolved_at": string | null,"state": string,"teacher_id": string,"transport_reference": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_id"?: string | null,"claimed_at"?: string | null,"created_at"?: string,"document_hash": string,"document_revision": number,"id"?: string,"invoice_id": string,"pdf_base64"?: string | null,"pdf_sha256"?: string | null,"recipient_contact_id": string,"recipient_hash": string,"recipient_revision": number,"request_id": string,"resolved_at"?: string | null,"state"?: string,"teacher_id": string,"transport_reference"?: string | null
                  }
                  Update: {
                    "attempt_id"?: string | null,"claimed_at"?: string | null,"created_at"?: string,"document_hash"?: string,"document_revision"?: number,"id"?: string,"invoice_id"?: string,"pdf_base64"?: string | null,"pdf_sha256"?: string | null,"recipient_contact_id"?: string,"recipient_hash"?: string,"recipient_revision"?: number,"request_id"?: string,"resolved_at"?: string | null,"state"?: string,"teacher_id"?: string,"transport_reference"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_delivery_claims_invoice_id_document_revision_teach_fkey"
      columns: ["invoice_id","document_revision","teacher_id","document_hash"]
isOneToOne: false
      referencedRelation: "invoice_document_revisions"
      referencedColumns: ["invoice_id","revision","teacher_id","snapshot_hash"]
    },{
      foreignKeyName: "invoice_delivery_claims_invoice_id_teacher_id_fkey"
      columns: ["invoice_id","teacher_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "invoice_delivery_claims_recipient_contact_id_teacher_id_fkey"
      columns: ["recipient_contact_id","teacher_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "invoice_delivery_claims_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_document_revisions": {
                  Row: {
                    "created_at": string,"document_status": string,"id": string,"invoice_id": string,"render_payload": NonNullable<Json>,"request_id": string,"revision": number,"snapshot": NonNullable<Json>,"snapshot_hash": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"document_status": string,"id"?: string,"invoice_id": string,"render_payload": NonNullable<Json>,"request_id": string,"revision": number,"snapshot": NonNullable<Json>,"snapshot_hash": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"document_status"?: string,"id"?: string,"invoice_id"?: string,"render_payload"?: NonNullable<Json>,"request_id"?: string,"revision"?: number,"snapshot"?: NonNullable<Json>,"snapshot_hash"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_document_revisions_invoice_id_teacher_id_fkey"
      columns: ["invoice_id","teacher_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "invoice_document_revisions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_draft_sources": {
                  Row: {
                    "billing_account_id": string,"calculation": NonNullable<Json>,"created_at": string,"currency": string,"display_amount_minor": number,"id": string,"invoice_id": string,"promoted_line_id": string | null,"recipe": NonNullable<Json>,"released_at": string | null,"sort_order": number,"source_hash": string,"source_key": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_account_id": string,"calculation": NonNullable<Json>,"created_at"?: string,"currency": string,"display_amount_minor": number,"id"?: string,"invoice_id": string,"promoted_line_id"?: string | null,"recipe": NonNullable<Json>,"released_at"?: string | null,"sort_order": number,"source_hash": string,"source_key": string,"teacher_id": string
                  }
                  Update: {
                    "billing_account_id"?: string,"calculation"?: NonNullable<Json>,"created_at"?: string,"currency"?: string,"display_amount_minor"?: number,"id"?: string,"invoice_id"?: string,"promoted_line_id"?: string | null,"recipe"?: NonNullable<Json>,"released_at"?: string | null,"sort_order"?: number,"source_hash"?: string,"source_key"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_draft_sources_invoice_id_teacher_id_billing_accoun_fkey"
      columns: ["invoice_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "invoice_draft_sources_promoted_line_id_teacher_id_fkey"
      columns: ["promoted_line_id","teacher_id"]
isOneToOne: false
      referencedRelation: "invoice_items"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "invoice_draft_sources_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_items": {
                  Row: {
                    "billing_account_id": string,"created_at": string,"currency": string,"description": string,"display_amount_minor": number,"id": string,"invoice_id": string,"obligation_id": string,"released_at": string | null,"sort_order": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_account_id": string,"created_at"?: string,"currency": string,"description": string,"display_amount_minor": number,"id"?: string,"invoice_id": string,"obligation_id": string,"released_at"?: string | null,"sort_order"?: number,"teacher_id": string
                  }
                  Update: {
                    "billing_account_id"?: string,"created_at"?: string,"currency"?: string,"description"?: string,"display_amount_minor"?: number,"id"?: string,"invoice_id"?: string,"obligation_id"?: string,"released_at"?: string | null,"sort_order"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_items_invoice_id_teacher_id_billing_account_id_cur_fkey"
      columns: ["invoice_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "invoice_items_obligation_id_teacher_id_billing_account_id__fkey"
      columns: ["obligation_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "financial_obligations"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "invoice_items_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "billing_account_id": string,"created_at": string,"currency": string,"currency_exponent": number,"document_status": string,"id": string,"notes": string,"period_end": string,"period_start": string,"revision": number,"sent_at": string | null,"teacher_id": string,"updated_at": string,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_account_id": string,"created_at"?: string,"currency": string,"currency_exponent"?: never,"document_status"?: string,"id"?: string,"notes"?: string,"period_end": string,"period_start": string,"revision"?: number,"sent_at"?: string | null,"teacher_id": string,"updated_at"?: string,"voided_at"?: string | null
                  }
                  Update: {
                    "billing_account_id"?: string,"created_at"?: string,"currency"?: string,"currency_exponent"?: never,"document_status"?: string,"id"?: string,"notes"?: string,"period_end"?: string,"period_start"?: string,"revision"?: number,"sent_at"?: string | null,"teacher_id"?: string,"updated_at"?: string,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_billing_account_id_teacher_id_fkey"
      columns: ["billing_account_id","teacher_id"]
isOneToOne: false
      referencedRelation: "billing_accounts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "invoices_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"learning_material_edit_receipts": {
                  Row: {
                    "created_at": string,"material_id": string,"request_hash": string,"request_id": string,"resulting_content_revision": number,"resulting_revision": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"material_id": string,"request_hash": string,"request_id": string,"resulting_content_revision": number,"resulting_revision": number,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"material_id"?: string,"request_hash"?: string,"request_id"?: string,"resulting_content_revision"?: number,"resulting_revision"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_edit_content_fk"
      columns: ["teacher_id","material_id","resulting_content_revision"]
isOneToOne: false
      referencedRelation: "material_content_revisions"
      referencedColumns: ["teacher_id","material_id","revision"]
    },{
      foreignKeyName: "learning_material_edit_receipts_teacher_id_material_id_fkey"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"learning_material_lifecycle_receipts": {
                  Row: {
                    "action": string,"created_at": string,"material_id": string,"request_hash": string,"request_id": string,"resulting_revision": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"material_id": string,"request_hash": string,"request_id": string,"resulting_revision": number,"teacher_id": string
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"material_id"?: string,"request_hash"?: string,"request_id"?: string,"resulting_revision"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"learning_material_relation_receipts": {
                  Row: {
                    "action": string,"created_at": string,"from_material_id": string,"relation_type": string,"request_hash": string,"request_id": string,"resulting_revision": number,"teacher_id": string,"to_material_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"from_material_id": string,"relation_type": string,"request_hash": string,"request_id": string,"resulting_revision": number,"teacher_id": string,"to_material_id": string
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"from_material_id"?: string,"relation_type"?: string,"request_hash"?: string,"request_id"?: string,"resulting_revision"?: number,"teacher_id"?: string,"to_material_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"learning_material_relations": {
                  Row: {
                    "created_at": string,"from_material_id": string,"relation_type": string,"teacher_id": string,"to_material_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_material_id": string,"relation_type": string,"teacher_id": string,"to_material_id": string
                  }
                  Update: {
                    "created_at"?: string,"from_material_id"?: string,"relation_type"?: string,"teacher_id"?: string,"to_material_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "learning_material_relations_teacher_id_from_material_id_fkey"
      columns: ["teacher_id","from_material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    },{
      foreignKeyName: "learning_material_relations_teacher_id_to_material_id_fkey"
      columns: ["teacher_id","to_material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"learning_materials": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"current_content_revision": number,"description": string,"external_content_digest": string | null,"external_content_version": string | null,"id": string,"kind": string,"request_hash": string,"request_id": string,"revision": number,"source_url": string | null,"teacher_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"current_content_revision"?: number,"description"?: string,"external_content_digest"?: string | null,"external_content_version"?: string | null,"id"?: string,"kind": string,"request_hash": string,"request_id": string,"revision"?: number,"source_url"?: string | null,"teacher_id": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"current_content_revision"?: number,"description"?: string,"external_content_digest"?: string | null,"external_content_version"?: string | null,"id"?: string,"kind"?: string,"request_hash"?: string,"request_id"?: string,"revision"?: number,"source_url"?: string | null,"teacher_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_material_current_content_fk"
      columns: ["teacher_id","id","current_content_revision"]
isOneToOne: false
      referencedRelation: "material_content_revisions"
      referencedColumns: ["teacher_id","material_id","revision"]
    }
                  ]
                },"lesson_handover_acknowledgments": {
                  Row: {
                    "acknowledged_at": string,"revision": number,"scope_key": string,"source_session_id": string,"target_session_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "acknowledged_at"?: string,"revision": number,"scope_key": string,"source_session_id": string,"target_session_id": string,"teacher_id": string
                  }
                  Update: {
                    "acknowledged_at"?: string,"revision"?: number,"scope_key"?: string,"source_session_id"?: string,"target_session_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lesson_handover_acknowledgmen_target_session_id_teacher_id_fkey"
      columns: ["target_session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "lesson_handover_acknowledgmen_teacher_id_source_session_id_fkey"
      columns: ["teacher_id","source_session_id","scope_key","revision"]
isOneToOne: false
      referencedRelation: "lesson_handover_revisions"
      referencedColumns: ["teacher_id","source_session_id","scope_key","revision"]
    }
                  ]
                },"lesson_handover_revisions": {
                  Row: {
                    "created_at": string,"group_id": string | null,"learner_id": string | null,"private_body": string,"revision": number,"scope_key": string,"scope_kind": string,"source_session_id": string,"teacher_id": string,"workplace_id": string,"ccp_lesson_handover_target": {
              "acknowledged": boolean,"target_id": string
            } | null
                  }
                  ComputedFields: "ccp_lesson_handover_target"
                  Insert: {
                    "created_at"?: string,"group_id"?: string | null,"learner_id"?: string | null,"private_body": string,"revision": number,"scope_key": string,"scope_kind": string,"source_session_id": string,"teacher_id": string,"workplace_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string | null,"learner_id"?: string | null,"private_body"?: string,"revision"?: number,"scope_key"?: string,"scope_kind"?: string,"source_session_id"?: string,"teacher_id"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lesson_handover_revisions_group_id_teacher_id_workplace_id_fkey"
      columns: ["group_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "lesson_handover_revisions_learner_id_teacher_id_fkey"
      columns: ["learner_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "lesson_handover_revisions_source_session_id_teacher_id_fkey"
      columns: ["source_session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "lesson_handover_revisions_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"lesson_recording_drafts": {
                  Row: {
                    "private_payload": Json | null,"revision": number,"session_id": string,"source_updated_at": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "private_payload"?: Json | null,"revision": number,"session_id": string,"source_updated_at": string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "private_payload"?: Json | null,"revision"?: number,"session_id"?: string,"source_updated_at"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lesson_recording_drafts_session_id_teacher_id_fkey"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"lesson_slots": {
                  Row: {
                    "active": boolean,"coaching_defaults_revision": number,"created_at": string,"day_of_week": number,"default_location": Database["public"]['CompositeTypes']["coaching_location"] | null,"duration_minutes": number | null,"duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"end_date": string | null,"group_id": string | null,"id": string,"scope_id": string | null,"scope_kind": string | null,"series_id": string,"start_date": string,"start_time": string,"student_id": string | null,"teacher_id": string,"updated_at": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"coaching_defaults_revision"?: number,"created_at"?: string,"day_of_week": number,"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"duration_minutes"?: number | null,"duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"end_date"?: string | null,"group_id"?: string | null,"id"?: string,"scope_id"?: never,"scope_kind"?: never,"series_id": string,"start_date": string,"start_time": string,"student_id"?: string | null,"teacher_id": string,"updated_at"?: string,"workplace_id": string
                  }
                  Update: {
                    "active"?: boolean,"coaching_defaults_revision"?: number,"created_at"?: string,"day_of_week"?: number,"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"duration_minutes"?: number | null,"duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"end_date"?: string | null,"group_id"?: string | null,"id"?: string,"scope_id"?: never,"scope_kind"?: never,"series_id"?: string,"start_date"?: string,"start_time"?: string,"student_id"?: string | null,"teacher_id"?: string,"updated_at"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lesson_slots_group_id_teacher_id_workplace_id_fkey"
      columns: ["group_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "lesson_slots_series_id_teacher_id_workplace_id_scope_kind__fkey"
      columns: ["series_id","teacher_id","workplace_id","scope_kind","scope_id"]
isOneToOne: false
      referencedRelation: "lesson_slots"
      referencedColumns: ["id","teacher_id","workplace_id","scope_kind","scope_id"]
    },{
      foreignKeyName: "lesson_slots_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "lesson_slots_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lesson_slots_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"lichess_chapter_snapshots": {
                  Row: {
                    "chapter_id": string,"content_revision": number,"digest": string,"fetched_at": string,"material_id": string,"private_pgn": string,"study_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_id": string,"content_revision": number,"digest": string,"fetched_at": string,"material_id": string,"private_pgn": string,"study_id": string,"teacher_id": string
                  }
                  Update: {
                    "chapter_id"?: string,"content_revision"?: number,"digest"?: string,"fetched_at"?: string,"material_id"?: string,"private_pgn"?: string,"study_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lichess_chapter_snapshots_teacher_id_material_id_content_r_fkey"
      columns: ["teacher_id","material_id","content_revision"]
isOneToOne: false
      referencedRelation: "material_content_revisions"
      referencedColumns: ["teacher_id","material_id","revision"]
    }
                  ]
                },"lichess_import_reviews": {
                  Row: {
                    "connection_digest": string,"destination_id": string | null,"expected_library_revision": number,"expires_at": string,"fetched_at": string,"id": string,"new_folder_name": string | null,"payload": Json | null,"receipt": Json | null,"study_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connection_digest": string,"destination_id"?: string | null,"expected_library_revision": number,"expires_at"?: string,"fetched_at"?: string,"id"?: string,"new_folder_name"?: string | null,"payload"?: Json | null,"receipt"?: Json | null,"study_id": string,"teacher_id": string
                  }
                  Update: {
                    "connection_digest"?: string,"destination_id"?: string | null,"expected_library_revision"?: number,"expires_at"?: string,"fetched_at"?: string,"id"?: string,"new_folder_name"?: string | null,"payload"?: Json | null,"receipt"?: Json | null,"study_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"lichess_puzzle_publications": {
                  Row: {
                    "chapter_name": string,"content_hash": string,"created_at": string,"id": string,"provider_chapter_id": string | null,"published_at": string | null,"request_id": string,"status": string,"study_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_name": string,"content_hash": string,"created_at"?: string,"id"?: string,"provider_chapter_id"?: string | null,"published_at"?: string | null,"request_id": string,"status"?: string,"study_id": string,"teacher_id": string
                  }
                  Update: {
                    "chapter_name"?: string,"content_hash"?: string,"created_at"?: string,"id"?: string,"provider_chapter_id"?: string | null,"published_at"?: string | null,"request_id"?: string,"status"?: string,"study_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lichess_puzzle_publications_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"lichess_puzzle_series": {
                  Row: {
                    "confirmed_at": string | null,"created_at": string,"name": string,"request_id": string,"state": string,"study_id": string | null,"suffix": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at"?: string | null,"created_at"?: string,"name": string,"request_id": string,"state": string,"study_id"?: string | null,"suffix": number,"teacher_id": string
                  }
                  Update: {
                    "confirmed_at"?: string | null,"created_at"?: string,"name"?: string,"request_id"?: string,"state"?: string,"study_id"?: string | null,"suffix"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lichess_puzzle_series_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"lichess_study_collections": {
                  Row: {
                    "collection_id": string,"created_at": string,"study_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"created_at"?: string,"study_id": string,"teacher_id": string
                  }
                  Update: {
                    "collection_id"?: string,"created_at"?: string,"study_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lichess_study_collections_teacher_id_collection_id_fkey"
      columns: ["teacher_id","collection_id"]
isOneToOne: false
      referencedRelation: "material_library_collections"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"material_content_revisions": {
                  Row: {
                    "kind": string,"material_id": string,"payload": NonNullable<Json>,"payload_hash": string,"recorded_at": string,"representation": string,"request_id": string,"revision": number,"source_digest": string | null,"source_provenance": string,"source_version": string | null,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "kind": string,"material_id": string,"payload": NonNullable<Json>,"payload_hash": string,"recorded_at"?: string,"representation": string,"request_id": string,"revision": number,"source_digest"?: string | null,"source_provenance": string,"source_version"?: string | null,"teacher_id": string
                  }
                  Update: {
                    "kind"?: string,"material_id"?: string,"payload"?: NonNullable<Json>,"payload_hash"?: string,"recorded_at"?: string,"representation"?: string,"request_id"?: string,"revision"?: number,"source_digest"?: string | null,"source_provenance"?: string,"source_version"?: string | null,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_content_revisions_teacher_id_material_id_fkey"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"material_library_collections": {
                  Row: {
                    "archived_at": string | null,"archived_batch_id": string | null,"created_at": string,"description": string,"id": string,"name": string,"name_key": string,"parent_id": string | null,"revision": number,"sort_order": number,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"archived_batch_id"?: string | null,"created_at"?: string,"description"?: string,"id"?: string,"name": string,"name_key": string,"parent_id"?: string | null,"revision"?: number,"sort_order"?: number,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"archived_batch_id"?: string | null,"created_at"?: string,"description"?: string,"id"?: string,"name"?: string,"name_key"?: string,"parent_id"?: string | null,"revision"?: number,"sort_order"?: number,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_library_collections_teacher_id_parent_id_fkey"
      columns: ["teacher_id","parent_id"]
isOneToOne: false
      referencedRelation: "material_library_collections"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"material_library_memberships": {
                  Row: {
                    "collection_id": string,"created_at": string,"material_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"created_at"?: string,"material_id": string,"teacher_id": string
                  }
                  Update: {
                    "collection_id"?: string,"created_at"?: string,"material_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_library_memberships_teacher_id_collection_id_fkey"
      columns: ["teacher_id","collection_id"]
isOneToOne: false
      referencedRelation: "material_library_collections"
      referencedColumns: ["teacher_id","id"]
    },{
      foreignKeyName: "material_library_memberships_teacher_id_material_id_fkey"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"material_library_receipts": {
                  Row: {
                    "created_at": string,"operation": string,"request_hash": string,"request_id": string,"response": NonNullable<Json>,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"operation": string,"request_hash": string,"request_id": string,"response": NonNullable<Json>,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"operation"?: string,"request_hash"?: string,"request_id"?: string,"response"?: NonNullable<Json>,"teacher_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"material_library_state": {
                  Row: {
                    "revision": number,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "revision"?: number,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "revision"?: number,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"material_links": {
                  Row: {
                    "content_revision_origin": string,"created_at": string,"id": string,"material_content_revision": number | null,"material_id": string,"request_id": string,"revision": number,"session_id": string | null,"student_id": string | null,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content_revision_origin"?: string,"created_at"?: string,"id"?: string,"material_content_revision"?: number | null,"material_id": string,"request_id": string,"revision"?: number,"session_id"?: string | null,"student_id"?: string | null,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "content_revision_origin"?: string,"created_at"?: string,"id"?: string,"material_content_revision"?: number | null,"material_id"?: string,"request_id"?: string,"revision"?: number,"session_id"?: string | null,"student_id"?: string | null,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_link_content_fk"
      columns: ["teacher_id","material_id","material_content_revision"]
isOneToOne: false
      referencedRelation: "material_content_revisions"
      referencedColumns: ["teacher_id","material_id","revision"]
    },{
      foreignKeyName: "material_links_material_owner"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    },{
      foreignKeyName: "material_links_session_owner"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "material_links_session_student_member"
      columns: ["session_id","student_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id"]
    },{
      foreignKeyName: "material_links_student_owner"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "material_links_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"material_teaching_evidence": {
                  Row: {
                    "content_revision_origin": string,"created_at": string,"id": string,"learning_stage": string | null,"material_content_revision": number | null,"material_id": string,"note": string,"occurred_on": string,"request_id": string,"session_id": string | null,"stage": string,"stage_verified_at": string | null,"stage_verified_by": string | null,"student_id": string,"teacher_id": string,"updated_at": string,"void_reason": string | null,"voided_at": string | null,"workplace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "content_revision_origin"?: string,"created_at"?: string,"id"?: string,"learning_stage"?: string | null,"material_content_revision"?: number | null,"material_id": string,"note"?: string,"occurred_on": string,"request_id": string,"session_id"?: string | null,"stage": string,"stage_verified_at"?: string | null,"stage_verified_by"?: string | null,"student_id": string,"teacher_id": string,"updated_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"workplace_id"?: string | null
                  }
                  Update: {
                    "content_revision_origin"?: string,"created_at"?: string,"id"?: string,"learning_stage"?: string | null,"material_content_revision"?: number | null,"material_id"?: string,"note"?: string,"occurred_on"?: string,"request_id"?: string,"session_id"?: string | null,"stage"?: string,"stage_verified_at"?: string | null,"stage_verified_by"?: string | null,"student_id"?: string,"teacher_id"?: string,"updated_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"workplace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_evidence_content_fk"
      columns: ["teacher_id","material_id","material_content_revision"]
isOneToOne: false
      referencedRelation: "material_content_revisions"
      referencedColumns: ["teacher_id","material_id","revision"]
    },{
      foreignKeyName: "material_evidence_material_owner_fk"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    },{
      foreignKeyName: "material_teaching_evidence_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "material_teaching_evidence_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "material_teaching_evidence_workplace_id_fkey"
      columns: ["workplace_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string,"created_at": string,"href": string | null,"id": string,"read_at": string | null,"teacher_id": string,"title": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"href"?: string | null,"id"?: string,"read_at"?: string | null,"teacher_id": string,"title": string,"type": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"href"?: string | null,"id"?: string,"read_at"?: string | null,"teacher_id"?: string,"title"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"online_rating_provider_budget": {
                  Row: {
                    "blocked_until": string | null,"daily_bucket": string | null,"daily_limit": number,"daily_used": number,"enabled": boolean,"lease_until": string | null,"monthly_bucket": string | null,"monthly_limit": number,"monthly_used": number,"operator_hold": boolean,"provider": string,"request_token": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_until"?: string | null,"daily_bucket"?: string | null,"daily_limit"?: number,"daily_used"?: number,"enabled"?: boolean,"lease_until"?: string | null,"monthly_bucket"?: string | null,"monthly_limit"?: number,"monthly_used"?: number,"operator_hold"?: boolean,"provider": string,"request_token"?: string | null
                  }
                  Update: {
                    "blocked_until"?: string | null,"daily_bucket"?: string | null,"daily_limit"?: number,"daily_used"?: number,"enabled"?: boolean,"lease_until"?: string | null,"monthly_bucket"?: string | null,"monthly_limit"?: number,"monthly_used"?: number,"operator_hold"?: boolean,"provider"?: string,"request_token"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"participant_financial_decision_reversals": {
                  Row: {
                    "created_at": string,"decision_id": string,"reason": string,"request_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decision_id": string,"reason": string,"request_id": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"decision_id"?: string,"reason"?: string,"request_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "participant_financial_decision_reve_decision_id_teacher_id_fkey"
      columns: ["decision_id","teacher_id"]
isOneToOne: false
      referencedRelation: "participant_financial_decisions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "participant_financial_decision_reversals_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"participant_financial_decisions": {
                  Row: {
                    "agreement_version_id": string,"calculation_snapshot": NonNullable<Json>,"created_at": string,"id": string,"included_period_obligation_id": string | null,"kind": Database["public"]['Enums']["coaching_settlement_kind"],"obligation_id": string | null,"request_hash": string,"request_id": string,"service_amount_minor": number | null,"session_id": string,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreement_version_id": string,"calculation_snapshot": NonNullable<Json>,"created_at"?: string,"id"?: string,"included_period_obligation_id"?: string | null,"kind": Database["public"]['Enums']["coaching_settlement_kind"],"obligation_id"?: string | null,"request_hash": string,"request_id": string,"service_amount_minor"?: number | null,"session_id": string,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "agreement_version_id"?: string,"calculation_snapshot"?: NonNullable<Json>,"created_at"?: string,"id"?: string,"included_period_obligation_id"?: string | null,"kind"?: Database["public"]['Enums']["coaching_settlement_kind"],"obligation_id"?: string | null,"request_hash"?: string,"request_id"?: string,"service_amount_minor"?: number | null,"session_id"?: string,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "participant_financial_decisio_agreement_version_id_teacher_fkey"
      columns: ["agreement_version_id","teacher_id"]
isOneToOne: false
      referencedRelation: "compensation_agreement_versions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "participant_financial_decisio_included_period_obligation_i_fkey"
      columns: ["included_period_obligation_id","teacher_id"]
isOneToOne: false
      referencedRelation: "financial_obligations"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "participant_financial_decisio_session_id_student_id_teache_fkey"
      columns: ["session_id","student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id","teacher_id"]
    },{
      foreignKeyName: "participant_financial_decisions_obligation_id_teacher_id_fkey"
      columns: ["obligation_id","teacher_id"]
isOneToOne: false
      referencedRelation: "financial_obligations"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "participant_financial_decisions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_allocations": {
                  Row: {
                    "amount_cents": number,"billing_account_id": string,"created_at": string,"currency": string,"id": string,"obligation_id": string,"received_payment_id": string,"request_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"billing_account_id": string,"created_at"?: string,"currency": string,"id"?: string,"obligation_id": string,"received_payment_id": string,"request_id": string,"teacher_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"billing_account_id"?: string,"created_at"?: string,"currency"?: string,"id"?: string,"obligation_id"?: string,"received_payment_id"?: string,"request_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_allocations_obligation_id_teacher_id_billing_accou_fkey"
      columns: ["obligation_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "financial_obligations"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "payment_allocations_received_payment_id_teacher_id_billing_fkey"
      columns: ["received_payment_id","teacher_id","billing_account_id","currency"]
isOneToOne: false
      referencedRelation: "received_payments"
      referencedColumns: ["id","teacher_id","billing_account_id","currency"]
    },{
      foreignKeyName: "payment_allocations_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"period_liability_assessments": {
                  Row: {
                    "agreement_version_id": string,"amount_minor": number,"calculation_snapshot": NonNullable<Json>,"created_at": string,"currency": string,"group_id": string | null,"id": string,"period_end": string,"period_start": string,"request_id": string,"source_hash": string,"source_key": string,"student_id": string | null,"teacher_id": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreement_version_id": string,"amount_minor": number,"calculation_snapshot": NonNullable<Json>,"created_at"?: string,"currency": string,"group_id"?: string | null,"id"?: string,"period_end": string,"period_start": string,"request_id": string,"source_hash": string,"source_key": string,"student_id"?: string | null,"teacher_id": string,"workplace_id": string
                  }
                  Update: {
                    "agreement_version_id"?: string,"amount_minor"?: number,"calculation_snapshot"?: NonNullable<Json>,"created_at"?: string,"currency"?: string,"group_id"?: string | null,"id"?: string,"period_end"?: string,"period_start"?: string,"request_id"?: string,"source_hash"?: string,"source_key"?: string,"student_id"?: string | null,"teacher_id"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "period_liability_assessments_agreement_version_id_teacher__fkey"
      columns: ["agreement_version_id","teacher_id","workplace_id","currency"]
isOneToOne: false
      referencedRelation: "compensation_agreement_versions"
      referencedColumns: ["id","teacher_id","workplace_id","currency"]
    },{
      foreignKeyName: "period_liability_assessments_group_id_teacher_id_workplace_fkey"
      columns: ["group_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "period_liability_assessments_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "period_liability_assessments_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"plan_capabilities": {
                  Row: {
                    "boolean_value": boolean | null,"capability_key": string,"capability_kind": string,"integer_value": number | null,"plan_version_id": string,"unlimited": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "boolean_value"?: boolean | null,"capability_key": string,"capability_kind": string,"integer_value"?: number | null,"plan_version_id": string,"unlimited"?: boolean
                  }
                  Update: {
                    "boolean_value"?: boolean | null,"capability_key"?: string,"capability_kind"?: string,"integer_value"?: number | null,"plan_version_id"?: string,"unlimited"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_capabilities_capability_key_capability_kind_fkey"
      columns: ["capability_key","capability_kind"]
isOneToOne: false
      referencedRelation: "capability_definitions"
      referencedColumns: ["key","kind"]
    },{
      foreignKeyName: "plan_capabilities_plan_version_id_fkey"
      columns: ["plan_version_id"]
isOneToOne: false
      referencedRelation: "plan_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"plan_versions": {
                  Row: {
                    "code": string,"created_at": string,"effective_at": string | null,"id": string,"lifecycle": string,"priority": number,"retired_at": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"effective_at"?: string | null,"id"?: string,"lifecycle"?: string,"priority"?: number,"retired_at"?: string | null,"version": number
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"effective_at"?: string | null,"id"?: string,"lifecycle"?: string,"priority"?: number,"retired_at"?: string | null,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"platform_billing_customers": {
                  Row: {
                    "created_at": string,"disabled_at": string | null,"external_customer_id": string,"id": string,"merchant_scope": string,"provider": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"disabled_at"?: string | null,"external_customer_id": string,"id"?: string,"merchant_scope": string,"provider": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"disabled_at"?: string | null,"external_customer_id"?: string,"id"?: string,"merchant_scope"?: string,"provider"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_billing_customers_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_billing_events": {
                  Row: {
                    "applied_at": string | null,"attempt_count": number,"error_code": string | null,"event_type": string,"external_created_at": string | null,"external_event_id": string,"external_subscription_id": string | null,"id": string,"merchant_scope": string,"payload_sha256": string,"processing_state": string,"provider": string,"received_at": string,"signature_verified_at": string,"teacher_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_at"?: string | null,"attempt_count"?: number,"error_code"?: string | null,"event_type": string,"external_created_at"?: string | null,"external_event_id": string,"external_subscription_id"?: string | null,"id"?: string,"merchant_scope": string,"payload_sha256": string,"processing_state"?: string,"provider": string,"received_at"?: string,"signature_verified_at": string,"teacher_id"?: string | null
                  }
                  Update: {
                    "applied_at"?: string | null,"attempt_count"?: number,"error_code"?: string | null,"event_type"?: string,"external_created_at"?: string | null,"external_event_id"?: string,"external_subscription_id"?: string | null,"id"?: string,"merchant_scope"?: string,"payload_sha256"?: string,"processing_state"?: string,"provider"?: string,"received_at"?: string,"signature_verified_at"?: string,"teacher_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_billing_events_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_subscription_offers": {
                  Row: {
                    "billing_interval": string,"created_at": string,"currency": string,"effective_from": string,"effective_to": string | null,"external_price_id": string,"id": string,"merchant_scope": string,"plan_version_id": string,"provider": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_interval": string,"created_at"?: string,"currency": string,"effective_from": string,"effective_to"?: string | null,"external_price_id": string,"id"?: string,"merchant_scope": string,"plan_version_id": string,"provider": string
                  }
                  Update: {
                    "billing_interval"?: string,"created_at"?: string,"currency"?: string,"effective_from"?: string,"effective_to"?: string | null,"external_price_id"?: string,"id"?: string,"merchant_scope"?: string,"plan_version_id"?: string,"provider"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_subscription_offers_plan_version_id_fkey"
      columns: ["plan_version_id"]
isOneToOne: false
      referencedRelation: "plan_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_subscriptions": {
                  Row: {
                    "cancel_at": string | null,"created_at": string,"current_period_end": string | null,"customer_id": string,"external_subscription_id": string,"grace_until": string | null,"id": string,"latest_event_time": string | null,"latest_event_version": string | null,"merchant_scope": string,"offer_id": string,"paid_through": string | null,"provider": string,"revision": number,"state": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"customer_id": string,"external_subscription_id": string,"grace_until"?: string | null,"id"?: string,"latest_event_time"?: string | null,"latest_event_version"?: string | null,"merchant_scope": string,"offer_id": string,"paid_through"?: string | null,"provider": string,"revision"?: number,"state": string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "cancel_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"customer_id"?: string,"external_subscription_id"?: string,"grace_until"?: string | null,"id"?: string,"latest_event_time"?: string | null,"latest_event_version"?: string | null,"merchant_scope"?: string,"offer_id"?: string,"paid_through"?: string | null,"provider"?: string,"revision"?: number,"state"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_subscriptions_customer_id_teacher_id_provider_mer_fkey"
      columns: ["customer_id","teacher_id","provider","merchant_scope"]
isOneToOne: false
      referencedRelation: "platform_billing_customers"
      referencedColumns: ["id","teacher_id","provider","merchant_scope"]
    },{
      foreignKeyName: "platform_subscriptions_offer_id_provider_merchant_scope_fkey"
      columns: ["offer_id","provider","merchant_scope"]
isOneToOne: false
      referencedRelation: "platform_subscription_offers"
      referencedColumns: ["id","provider","merchant_scope"]
    },{
      foreignKeyName: "platform_subscriptions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"portal_access_grants": {
                  Row: {
                    "billing_account_id": string | null,"contact_id": string,"created_at": string,"expires_at": string,"id": string,"issued_at": string | null,"last_request_hash": string | null,"last_request_id": string | null,"permissions": (string)[],"revision": number,"revoked_at": string | null,"student_id": string,"teacher_id": string,"token_digest": string | null,"updated_at": string,"workplace_id": string,"ccp_report_grant_binding": string | null
                  }
                  ComputedFields: "ccp_report_grant_binding"
                  Insert: {
                    "billing_account_id"?: string | null,"contact_id": string,"created_at"?: string,"expires_at": string,"id"?: string,"issued_at"?: string | null,"last_request_hash"?: string | null,"last_request_id"?: string | null,"permissions": (string)[],"revision"?: number,"revoked_at"?: string | null,"student_id": string,"teacher_id": string,"token_digest"?: string | null,"updated_at"?: string,"workplace_id": string
                  }
                  Update: {
                    "billing_account_id"?: string | null,"contact_id"?: string,"created_at"?: string,"expires_at"?: string,"id"?: string,"issued_at"?: string | null,"last_request_hash"?: string | null,"last_request_id"?: string | null,"permissions"?: (string)[],"revision"?: number,"revoked_at"?: string | null,"student_id"?: string,"teacher_id"?: string,"token_digest"?: string | null,"updated_at"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "portal_access_grants_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "portal_account_owner_fk"
      columns: ["billing_account_id","teacher_id"]
isOneToOne: false
      referencedRelation: "billing_accounts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "portal_contact_owner_fk"
      columns: ["contact_id","teacher_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "portal_student_owner_fk"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "portal_workplace_owner_fk"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"portal_event_invitations": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"last_request_hash": string | null,"last_request_id": string | null,"note": string,"party_size": number | null,"portal_grant_id": string,"responded_at": string | null,"revision": number,"revoked_at": string | null,"status": Database["public"]['Enums']["rsvp_status"],"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"note"?: string,"party_size"?: number | null,"portal_grant_id": string,"responded_at"?: string | null,"revision"?: number,"revoked_at"?: string | null,"status"?: Database["public"]['Enums']["rsvp_status"],"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"note"?: string,"party_size"?: number | null,"portal_grant_id"?: string,"responded_at"?: string | null,"revision"?: number,"revoked_at"?: string | null,"status"?: Database["public"]['Enums']["rsvp_status"],"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "portal_event_invitations_event_id_teacher_id_fkey"
      columns: ["event_id","teacher_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "portal_event_invitations_portal_grant_id_teacher_id_fkey"
      columns: ["portal_grant_id","teacher_id"]
isOneToOne: false
      referencedRelation: "portal_access_grants"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "portal_event_invitations_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"last_seen_at": string,"p256dh": string,"teacher_id": string,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"last_seen_at"?: string,"p256dh": string,"teacher_id": string,"user_agent"?: string | null
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"last_seen_at"?: string,"p256dh"?: string,"teacher_id"?: string,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"rating_categories": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"display_name": string,"provider_code": string,"registry_revision": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"display_name": string,"provider_code": string,"registry_revision"?: number
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"display_name"?: string,"provider_code"?: string,"registry_revision"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "rating_categories_provider_code_fkey"
      columns: ["provider_code"]
isOneToOne: false
      referencedRelation: "rating_providers"
      referencedColumns: ["code"]
    }
                  ]
                },"rating_providers": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"display_name": string,"provider_kind": string,"registry_revision": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"display_name": string,"provider_kind": string,"registry_revision"?: number
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"display_name"?: string,"provider_kind"?: string,"registry_revision"?: number
                  }
                  Relationships: [
                    
                  ]
                },"rating_snapshot_request_claims": {
                  Row: {
                    "cohort_digest": string,"request_id": string,"sealed": boolean,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cohort_digest": string,"request_id": string,"sealed"?: boolean,"teacher_id": string
                  }
                  Update: {
                    "cohort_digest"?: string,"request_id"?: string,"sealed"?: boolean,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rating_snapshot_request_claims_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"received_payments": {
                  Row: {
                    "amount_cents": number,"billing_account_id": string,"created_at": string,"currency": string,"currency_exponent": number,"external_reference": string | null,"id": string,"method": Database["public"]['Enums']["coaching_payment_method"],"method_label": string | null,"note": string,"provenance": string,"provider": string | null,"provider_account": string | null,"received_at": string,"request_hash": string,"request_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"billing_account_id": string,"created_at"?: string,"currency": string,"currency_exponent"?: never,"external_reference"?: string | null,"id"?: string,"method": Database["public"]['Enums']["coaching_payment_method"],"method_label"?: string | null,"note"?: string,"provenance": string,"provider"?: string | null,"provider_account"?: string | null,"received_at": string,"request_hash": string,"request_id": string,"teacher_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"billing_account_id"?: string,"created_at"?: string,"currency"?: string,"currency_exponent"?: never,"external_reference"?: string | null,"id"?: string,"method"?: Database["public"]['Enums']["coaching_payment_method"],"method_label"?: string | null,"note"?: string,"provenance"?: string,"provider"?: string | null,"provider_account"?: string | null,"received_at"?: string,"request_hash"?: string,"request_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "received_payments_billing_account_id_teacher_id_fkey"
      columns: ["billing_account_id","teacher_id"]
isOneToOne: false
      referencedRelation: "billing_accounts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "received_payments_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"report_publication_audiences": {
                  Row: {
                    "approval_review_digest": string | null,"approved_at": string,"approved_by": string,"approved_grant_binding": string | null,"portal_grant_id": string,"publication_id": string,"request_id": string,"revoked_at": string | null,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_review_digest"?: string | null,"approved_at"?: string,"approved_by": string,"approved_grant_binding"?: string | null,"portal_grant_id": string,"publication_id": string,"request_id": string,"revoked_at"?: string | null,"teacher_id": string
                  }
                  Update: {
                    "approval_review_digest"?: string | null,"approved_at"?: string,"approved_by"?: string,"approved_grant_binding"?: string | null,"portal_grant_id"?: string,"publication_id"?: string,"request_id"?: string,"revoked_at"?: string | null,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_publication_audiences_portal_grant_id_teacher_id_fkey"
      columns: ["portal_grant_id","teacher_id"]
isOneToOne: false
      referencedRelation: "portal_access_grants"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "report_publication_audiences_publication_id_teacher_id_fkey"
      columns: ["publication_id","teacher_id"]
isOneToOne: false
      referencedRelation: "report_publications"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "report_publication_audiences_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"report_publication_snapshots": {
                  Row: {
                    "candidate": NonNullable<Json>,"evidence": NonNullable<Json>,"publication_id": string,"review_digest": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate": NonNullable<Json>,"evidence": NonNullable<Json>,"publication_id": string,"review_digest": string,"teacher_id": string
                  }
                  Update: {
                    "candidate"?: NonNullable<Json>,"evidence"?: NonNullable<Json>,"publication_id"?: string,"review_digest"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_publication_snapshots_publication_id_teacher_id_fkey"
      columns: ["publication_id","teacher_id"]
isOneToOne: false
      referencedRelation: "report_publications"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"report_publications": {
                  Row: {
                    "approved_at": string,"approved_by": string,"created_at": string,"id": string,"output_locale": string,"request_id": string,"revision": number,"revoked_at": string | null,"snapshot_digest": string,"snapshot_storage_ref": string,"student_id": string | null,"superseded_by": string | null,"teacher_id": string,"workplace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at": string,"approved_by": string,"created_at"?: string,"id"?: string,"output_locale": string,"request_id": string,"revision"?: number,"revoked_at"?: string | null,"snapshot_digest": string,"snapshot_storage_ref": string,"student_id"?: string | null,"superseded_by"?: string | null,"teacher_id": string,"workplace_id"?: string | null
                  }
                  Update: {
                    "approved_at"?: string,"approved_by"?: string,"created_at"?: string,"id"?: string,"output_locale"?: string,"request_id"?: string,"revision"?: number,"revoked_at"?: string | null,"snapshot_digest"?: string,"snapshot_storage_ref"?: string,"student_id"?: string | null,"superseded_by"?: string | null,"teacher_id"?: string,"workplace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_report_superseded_same_tenant"
      columns: ["superseded_by","teacher_id"]
isOneToOne: false
      referencedRelation: "report_publications"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "report_publications_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "report_publications_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "report_publications_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"session_amendment_events": {
                  Row: {
                    "actor_id": string | null,"changed_at": string,"id": string,"next_state": NonNullable<Json>,"previous_state": NonNullable<Json>,"session_id": string,"source": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"changed_at"?: string,"id"?: string,"next_state": NonNullable<Json>,"previous_state": NonNullable<Json>,"session_id": string,"source": string,"teacher_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"changed_at"?: string,"id"?: string,"next_state"?: NonNullable<Json>,"previous_state"?: NonNullable<Json>,"session_id"?: string,"source"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_amendment_events_session_id_teacher_id_fkey"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "session_amendment_events_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"session_attendance": {
                  Row: {
                    "actual_attended_minutes": number | null,"actual_delivery_mode": Database["public"]['Enums']["coaching_participation_mode"] | null,"cancel_reason": string,"cancellation_late_earns_makeup_snapshot": boolean | null,"cancellation_policy_snapshot_origin": string | null,"cancellation_session_starts_at_snapshot": string | null,"cancellation_timely_earns_makeup_snapshot": boolean | null,"cancellation_was_timely_snapshot": boolean | null,"cancellation_window_hours_snapshot": number | null,"cancelled_by": string | null,"delivery_origin": Database["public"]['Enums']["coaching_observation_origin"],"delivery_provider": string | null,"duration_origin": Database["public"]['Enums']["coaching_observation_origin"],"id": string,"left_early": boolean | null,"makeup_eligible_snapshot": boolean | null,"makeup_expires_at_snapshot": string | null,"makeup_policy_snapshot_origin": string | null,"marked_at": string | null,"marked_by": string | null,"note": string,"notice_at": string | null,"private_location_note": string | null,"reported_contact_id": string | null,"reported_grant_id": string | null,"session_id": string,"status": string,"status_origin": Database["public"]['Enums']["coaching_observation_origin"],"student_id": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_attended_minutes"?: number | null,"actual_delivery_mode"?: Database["public"]['Enums']["coaching_participation_mode"] | null,"cancel_reason"?: string,"cancellation_late_earns_makeup_snapshot"?: boolean | null,"cancellation_policy_snapshot_origin"?: string | null,"cancellation_session_starts_at_snapshot"?: string | null,"cancellation_timely_earns_makeup_snapshot"?: boolean | null,"cancellation_was_timely_snapshot"?: never,"cancellation_window_hours_snapshot"?: number | null,"cancelled_by"?: string | null,"delivery_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"delivery_provider"?: string | null,"duration_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"id"?: string,"left_early"?: boolean | null,"makeup_eligible_snapshot"?: boolean | null,"makeup_expires_at_snapshot"?: string | null,"makeup_policy_snapshot_origin"?: string | null,"marked_at"?: string | null,"marked_by"?: string | null,"note"?: string,"notice_at"?: string | null,"private_location_note"?: string | null,"reported_contact_id"?: string | null,"reported_grant_id"?: string | null,"session_id": string,"status": string,"status_origin": Database["public"]['Enums']["coaching_observation_origin"],"student_id": string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "actual_attended_minutes"?: number | null,"actual_delivery_mode"?: Database["public"]['Enums']["coaching_participation_mode"] | null,"cancel_reason"?: string,"cancellation_late_earns_makeup_snapshot"?: boolean | null,"cancellation_policy_snapshot_origin"?: string | null,"cancellation_session_starts_at_snapshot"?: string | null,"cancellation_timely_earns_makeup_snapshot"?: boolean | null,"cancellation_was_timely_snapshot"?: never,"cancellation_window_hours_snapshot"?: number | null,"cancelled_by"?: string | null,"delivery_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"delivery_provider"?: string | null,"duration_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"id"?: string,"left_early"?: boolean | null,"makeup_eligible_snapshot"?: boolean | null,"makeup_expires_at_snapshot"?: string | null,"makeup_policy_snapshot_origin"?: string | null,"marked_at"?: string | null,"marked_by"?: string | null,"note"?: string,"notice_at"?: string | null,"private_location_note"?: string | null,"reported_contact_id"?: string | null,"reported_grant_id"?: string | null,"session_id"?: string,"status"?: string,"status_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"student_id"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_attendance_contact_owner_fk"
      columns: ["reported_contact_id","teacher_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "coaching_attendance_grant_owner_fk"
      columns: ["reported_grant_id","teacher_id"]
isOneToOne: false
      referencedRelation: "portal_access_grants"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "session_attendance_session_id_student_id_teacher_id_fkey"
      columns: ["session_id","student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id","teacher_id"]
    },{
      foreignKeyName: "session_attendance_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"session_financial_terms_snapshots": {
                  Row: {
                    "billing_account_id": string | null,"created_at": string,"id": string,"reason": string,"request_id": string,"review_revision": number,"role": Database["public"]['Enums']["coaching_agreement_role"],"service_on": string,"session_id": string,"student_id": string | null,"teacher_id": string,"version_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_account_id"?: string | null,"created_at"?: string,"id"?: string,"reason": string,"request_id": string,"review_revision": number,"role": Database["public"]['Enums']["coaching_agreement_role"],"service_on": string,"session_id": string,"student_id"?: string | null,"teacher_id": string,"version_id"?: string | null
                  }
                  Update: {
                    "billing_account_id"?: string | null,"created_at"?: string,"id"?: string,"reason"?: string,"request_id"?: string,"review_revision"?: number,"role"?: Database["public"]['Enums']["coaching_agreement_role"],"service_on"?: string,"session_id"?: string,"student_id"?: string | null,"teacher_id"?: string,"version_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_financial_terms_snaps_billing_account_id_teacher_i_fkey"
      columns: ["billing_account_id","teacher_id"]
isOneToOne: false
      referencedRelation: "billing_accounts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "session_financial_terms_snapshots_session_id_teacher_id_fkey"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "session_financial_terms_snapshots_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "session_financial_terms_snapshots_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_financial_terms_snapshots_version_id_teacher_id_fkey"
      columns: ["version_id","teacher_id"]
isOneToOne: false
      referencedRelation: "compensation_agreement_versions"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"session_notes": {
                  Row: {
                    "body": string,"created_at": string,"emailed_at": string | null,"id": string,"private_body": string,"session_id": string,"shared_with_contacts": boolean,"student_id": string | null,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"emailed_at"?: string | null,"id"?: string,"private_body"?: string,"session_id": string,"shared_with_contacts"?: boolean,"student_id"?: string | null,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"emailed_at"?: string | null,"id"?: string,"private_body"?: string,"session_id"?: string,"shared_with_contacts"?: boolean,"student_id"?: string | null,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_notes_participant_fkey"
      columns: ["session_id","student_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id"]
    },{
      foreignKeyName: "session_notes_session_teacher_fkey"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"session_participants": {
                  Row: {
                    "current_financial_decision_id": string | null,"group_membership_id": string | null,"group_membership_revision": number | null,"is_group_guest": boolean,"session_id": string,"sponsor_billing_review_required": boolean,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "current_financial_decision_id"?: string | null,"group_membership_id"?: string | null,"group_membership_revision"?: number | null,"is_group_guest"?: boolean,"session_id": string,"sponsor_billing_review_required"?: boolean,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "current_financial_decision_id"?: string | null,"group_membership_id"?: string | null,"group_membership_revision"?: number | null,"is_group_guest"?: boolean,"session_id"?: string,"sponsor_billing_review_required"?: boolean,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_participant_group_event_fk"
      columns: ["teacher_id","group_membership_id","group_membership_revision"]
isOneToOne: false
      referencedRelation: "group_membership_events"
      referencedColumns: ["teacher_id","membership_id","revision"]
    },{
      foreignKeyName: "coaching_participant_group_membership_fk"
      columns: ["group_membership_id","teacher_id","student_id"]
isOneToOne: false
      referencedRelation: "group_enrollments"
      referencedColumns: ["id","teacher_id","student_id"]
    },{
      foreignKeyName: "session_participants_current_financial_decision_fk"
      columns: ["current_financial_decision_id","teacher_id","session_id","student_id"]
isOneToOne: false
      referencedRelation: "participant_financial_decisions"
      referencedColumns: ["id","teacher_id","session_id","student_id"]
    },{
      foreignKeyName: "session_participants_session_id_teacher_id_fkey"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "session_participants_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "session_participants_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"session_roster_corrections": {
                  Row: {
                    "corrected_students": NonNullable<Json>,"created_at": string,"id": string,"previous_students": NonNullable<Json>,"reason": string,"removed_attendance": NonNullable<Json>,"removed_participants": NonNullable<Json>,"request_id": string,"session_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "corrected_students": NonNullable<Json>,"created_at"?: string,"id"?: string,"previous_students": NonNullable<Json>,"reason": string,"removed_attendance"?: NonNullable<Json>,"removed_participants"?: NonNullable<Json>,"request_id": string,"session_id": string,"teacher_id": string
                  }
                  Update: {
                    "corrected_students"?: NonNullable<Json>,"created_at"?: string,"id"?: string,"previous_students"?: NonNullable<Json>,"reason"?: string,"removed_attendance"?: NonNullable<Json>,"removed_participants"?: NonNullable<Json>,"request_id"?: string,"session_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_roster_corrections_session_id_teacher_id_fkey"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "session_roster_corrections_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"skill_assessment_write_receipts": {
                  Row: {
                    "created_at": string,"idempotency_key": string,"payload": NonNullable<Json>,"result": NonNullable<Json>,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"idempotency_key": string,"payload": NonNullable<Json>,"result": NonNullable<Json>,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"idempotency_key"?: string,"payload"?: NonNullable<Json>,"result"?: NonNullable<Json>,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "skill_assessment_receipt_student_owner_fk"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "skill_assessment_write_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"skill_assessments": {
                  Row: {
                    "assessed_on": string,"created_at": string,"dimension_id": string,"id": string,"note": string | null,"original_rating": number | null,"rating": number,"recorded_scale": number,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assessed_on": string,"created_at"?: string,"dimension_id": string,"id"?: string,"note"?: string | null,"original_rating"?: number | null,"rating": number,"recorded_scale"?: number,"student_id": string
                  }
                  Update: {
                    "assessed_on"?: string,"created_at"?: string,"dimension_id"?: string,"id"?: string,"note"?: string | null,"original_rating"?: number | null,"rating"?: number,"recorded_scale"?: number,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "skill_assessments_dimension_id_fkey"
      columns: ["dimension_id"]
isOneToOne: false
      referencedRelation: "skill_dimensions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "skill_assessments_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"skill_dimension_create_receipts": {
                  Row: {
                    "created_at": string,"payload": NonNullable<Json>,"request_id": string,"result": NonNullable<Json>,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"payload": NonNullable<Json>,"request_id": string,"result": NonNullable<Json>,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"payload"?: NonNullable<Json>,"request_id"?: string,"result"?: NonNullable<Json>,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "skill_dimension_create_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"skill_dimensions": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"sort_order": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"sort_order"?: number,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "skill_dimensions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"slot_occurrence_exceptions": {
                  Row: {
                    "action": string,"approved_at": string,"approved_by": string,"created_at": string,"id": string,"original_occurrence_on": string,"reason": string,"request_id": string,"revised_duration_minutes": number | null,"revised_location": Database["public"]['CompositeTypes']["coaching_location"] | null,"revised_starts_at": string | null,"revised_timezone": string | null,"revision": number,"revocation_request_id": string | null,"revoked_at": string | null,"revoked_by": string | null,"series_id": string,"session_id": string | null,"slot_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"approved_at"?: string,"approved_by": string,"created_at"?: string,"id"?: string,"original_occurrence_on": string,"reason": string,"request_id": string,"revised_duration_minutes"?: number | null,"revised_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"revised_starts_at"?: string | null,"revised_timezone"?: string | null,"revision"?: number,"revocation_request_id"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"series_id": string,"session_id"?: string | null,"slot_id": string,"teacher_id": string
                  }
                  Update: {
                    "action"?: string,"approved_at"?: string,"approved_by"?: string,"created_at"?: string,"id"?: string,"original_occurrence_on"?: string,"reason"?: string,"request_id"?: string,"revised_duration_minutes"?: number | null,"revised_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"revised_starts_at"?: string | null,"revised_timezone"?: string | null,"revision"?: number,"revocation_request_id"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"series_id"?: string,"session_id"?: string | null,"slot_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_exception_root_fk"
      columns: ["series_id","teacher_id"]
isOneToOne: false
      referencedRelation: "lesson_slots"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "slot_occurrence_exceptions_session_id_teacher_id_fkey"
      columns: ["session_id","teacher_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "slot_occurrence_exceptions_slot_id_teacher_id_fkey"
      columns: ["slot_id","teacher_id"]
isOneToOne: false
      referencedRelation: "lesson_slots"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "slot_occurrence_exceptions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_billing_assignments": {
                  Row: {
                    "billing_account_id": string,"created_at": string,"effective_from": string,"effective_to": string | null,"id": string,"last_request_hash": string | null,"last_request_id": string | null,"revision": number,"student_id": string,"teacher_id": string,"updated_at": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_account_id": string,"created_at"?: string,"effective_from": string,"effective_to"?: string | null,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"revision"?: number,"student_id": string,"teacher_id": string,"updated_at"?: string,"workplace_id": string
                  }
                  Update: {
                    "billing_account_id"?: string,"created_at"?: string,"effective_from"?: string,"effective_to"?: string | null,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"revision"?: number,"student_id"?: string,"teacher_id"?: string,"updated_at"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_billing_assignments_billing_account_id_teacher_id_fkey"
      columns: ["billing_account_id","teacher_id"]
isOneToOne: false
      referencedRelation: "billing_accounts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_billing_assignments_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_billing_assignments_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_billing_assignments_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"student_chess_profile_history": {
                  Row: {
                    "created_at": string,"field_name": string,"id": string,"next_value": Json | null,"previous_value": Json | null,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"field_name": string,"id"?: string,"next_value"?: Json | null,"previous_value"?: Json | null,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"field_name"?: string,"id"?: string,"next_value"?: Json | null,"previous_value"?: Json | null,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_chess_profile_history_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_chess_profile_history_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_contacts": {
                  Row: {
                    "active_from": string | null,"active_to": string | null,"contact_id": string,"created_at": string,"emergency_priority": number | null,"id": string,"is_legal_guardian": boolean,"last_request_hash": string | null,"last_request_id": string | null,"may_receive_messages": boolean,"relationship_label": string,"revision": number,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_from"?: string | null,"active_to"?: string | null,"contact_id": string,"created_at"?: string,"emergency_priority"?: number | null,"id"?: string,"is_legal_guardian"?: boolean,"last_request_hash"?: string | null,"last_request_id"?: string | null,"may_receive_messages"?: boolean,"relationship_label": string,"revision"?: number,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "active_from"?: string | null,"active_to"?: string | null,"contact_id"?: string,"created_at"?: string,"emergency_priority"?: number | null,"id"?: string,"is_legal_guardian"?: boolean,"last_request_hash"?: string | null,"last_request_id"?: string | null,"may_receive_messages"?: boolean,"relationship_label"?: string,"revision"?: number,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_contacts_contact_id_teacher_id_fkey"
      columns: ["contact_id","teacher_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_contacts_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_contacts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_custom_rating_observations": {
                  Row: {
                    "created_at": string,"id": string,"observed_on": string,"rating": number,"source_id": string,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"observed_on": string,"rating": number,"source_id": string,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"observed_on"?: string,"rating"?: number,"source_id"?: string,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_custom_rating_observa_source_id_teacher_id_student_fkey"
      columns: ["source_id","teacher_id","student_id"]
isOneToOne: false
      referencedRelation: "student_custom_rating_sources"
      referencedColumns: ["id","teacher_id","student_id"]
    },{
      foreignKeyName: "student_custom_rating_observations_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_custom_rating_sources": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"student_id": string,"teacher_id": string,"unit": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"name": string,"student_id": string,"teacher_id": string,"unit"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"student_id"?: string,"teacher_id"?: string,"unit"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_custom_rating_sources_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_custom_rating_sources_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_federation_memberships": {
                  Row: {
                    "created_at": string,"federation_code": string,"id": string,"last_request_hash": string | null,"last_request_id": string | null,"membership_status": string,"player_id": string,"revision": number,"source_url": string | null,"student_id": string,"teacher_id": string,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"federation_code": string,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"membership_status"?: string,"player_id": string,"revision"?: number,"source_url"?: string | null,"student_id": string,"teacher_id": string,"verified_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"federation_code"?: string,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"membership_status"?: string,"player_id"?: string,"revision"?: number,"source_url"?: string | null,"student_id"?: string,"teacher_id"?: string,"verified_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_federation_memberships_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_federation_memberships_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_journal_revisions": {
                  Row: {
                    "note_id": string,"private_body": string | null,"recorded_at": string,"revised_at": string,"revision": number,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "note_id": string,"private_body"?: string | null,"recorded_at": string,"revised_at"?: string,"revision": number,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "note_id"?: string,"private_body"?: string | null,"recorded_at"?: string,"revised_at"?: string,"revision"?: number,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_journal_revisions_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"student_rating_refresh_jobs": {
                  Row: {
                    "attempt_count": number,"consent_id": string,"created_at": string,"finished_at": string | null,"handle_revision": number,"id": string,"idempotency_key": string,"input_digest": string,"last_error_code": string | null,"lease_token": string | null,"lease_until": string | null,"provider": string,"run_after": string,"source_username": string,"status": string,"student_id": string,"teacher_id": string,"trigger_kind": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_count"?: number,"consent_id": string,"created_at"?: string,"finished_at"?: string | null,"handle_revision": number,"id"?: string,"idempotency_key": string,"input_digest": string,"last_error_code"?: string | null,"lease_token"?: string | null,"lease_until"?: string | null,"provider": string,"run_after"?: string,"source_username": string,"status"?: string,"student_id": string,"teacher_id": string,"trigger_kind": string,"updated_at"?: string
                  }
                  Update: {
                    "attempt_count"?: number,"consent_id"?: string,"created_at"?: string,"finished_at"?: string | null,"handle_revision"?: number,"id"?: string,"idempotency_key"?: string,"input_digest"?: string,"last_error_code"?: string | null,"lease_token"?: string | null,"lease_until"?: string | null,"provider"?: string,"run_after"?: string,"source_username"?: string,"status"?: string,"student_id"?: string,"teacher_id"?: string,"trigger_kind"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_rating_refresh_jobs_consent_id_teacher_id_student__fkey"
      columns: ["consent_id","teacher_id","student_id","provider"]
isOneToOne: false
      referencedRelation: "student_rating_sync_consents"
      referencedColumns: ["id","teacher_id","student_id","provider"]
    },{
      foreignKeyName: "student_rating_refresh_jobs_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_rating_refresh_jobs_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_rating_refresh_receipts": {
                  Row: {
                    "attempt_number": number,"error_code": string | null,"evidence_digest": string | null,"fetched_at": string | null,"id": string,"input_digest": string,"job_id": string,"observed_at": string | null,"outcome": string,"recorded_at": string,"snapshots_written": number,"source_username": string,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_number": number,"error_code"?: string | null,"evidence_digest"?: string | null,"fetched_at"?: string | null,"id"?: string,"input_digest": string,"job_id": string,"observed_at"?: string | null,"outcome": string,"recorded_at"?: string,"snapshots_written"?: number,"source_username": string,"student_id": string,"teacher_id": string
                  }
                  Update: {
                    "attempt_number"?: number,"error_code"?: string | null,"evidence_digest"?: string | null,"fetched_at"?: string | null,"id"?: string,"input_digest"?: string,"job_id"?: string,"observed_at"?: string | null,"outcome"?: string,"recorded_at"?: string,"snapshots_written"?: number,"source_username"?: string,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_rating_refresh_receip_job_id_teacher_id_student_id_fkey"
      columns: ["job_id","teacher_id","student_id"]
isOneToOne: false
      referencedRelation: "student_rating_refresh_jobs"
      referencedColumns: ["id","teacher_id","student_id"]
    },{
      foreignKeyName: "student_rating_refresh_receipts_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_rating_refresh_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_rating_snapshots": {
                  Row: {
                    "created_at": string,"effective_at": string | null,"external_player_id": string | null,"fetched_at": string | null,"games": number | null,"id": string,"observed_at": string,"preview_digest": string | null,"provider": string,"provider_list_version": string | null,"provisional": boolean | null,"rating": number,"rating_deviation": number | null,"request_id": string,"source": string,"source_digest": string | null,"source_handle_revision": number | null,"source_url": string | null,"source_username": string | null,"student_id": string,"teacher_id": string,"time_control": string,"verification_state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"effective_at"?: string | null,"external_player_id"?: string | null,"fetched_at"?: string | null,"games"?: number | null,"id"?: string,"observed_at": string,"preview_digest"?: string | null,"provider": string,"provider_list_version"?: string | null,"provisional"?: boolean | null,"rating": number,"rating_deviation"?: number | null,"request_id": string,"source": string,"source_digest"?: string | null,"source_handle_revision"?: number | null,"source_url"?: string | null,"source_username"?: string | null,"student_id": string,"teacher_id": string,"time_control": string,"verification_state"?: string
                  }
                  Update: {
                    "created_at"?: string,"effective_at"?: string | null,"external_player_id"?: string | null,"fetched_at"?: string | null,"games"?: number | null,"id"?: string,"observed_at"?: string,"preview_digest"?: string | null,"provider"?: string,"provider_list_version"?: string | null,"provisional"?: boolean | null,"rating"?: number,"rating_deviation"?: number | null,"request_id"?: string,"source"?: string,"source_digest"?: string | null,"source_handle_revision"?: number | null,"source_url"?: string | null,"source_username"?: string | null,"student_id"?: string,"teacher_id"?: string,"time_control"?: string,"verification_state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ccp_rating_snapshot_registered_category"
      columns: ["provider","time_control"]
isOneToOne: false
      referencedRelation: "rating_categories"
      referencedColumns: ["provider_code","code"]
    },{
      foreignKeyName: "ccp_snapshot_student_owner"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_rating_snapshots_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_rating_sync_consents": {
                  Row: {
                    "consented_at": string | null,"created_at": string,"enabled": boolean,"handle_revision": number,"id": string,"last_request_hash": string | null,"last_request_id": string | null,"provider": string,"revision": number,"revoked_at": string | null,"source_username": string,"student_id": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "consented_at"?: string | null,"created_at"?: string,"enabled"?: boolean,"handle_revision"?: number,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"provider": string,"revision"?: number,"revoked_at"?: string | null,"source_username": string,"student_id": string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "consented_at"?: string | null,"created_at"?: string,"enabled"?: boolean,"handle_revision"?: number,"id"?: string,"last_request_hash"?: string | null,"last_request_id"?: string | null,"provider"?: string,"revision"?: number,"revoked_at"?: string | null,"source_username"?: string,"student_id"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_rating_sync_consents_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "student_rating_sync_consents_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"student_training_plan_receipts": {
                  Row: {
                    "created_at": string,"plan_id": string,"request_hash": string,"request_id": string,"revision": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"plan_id": string,"request_hash": string,"request_id": string,"revision": number,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"plan_id"?: string,"request_hash"?: string,"request_id"?: string,"revision"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_training_plan_receipts_teacher_id_plan_id_fkey"
      columns: ["teacher_id","plan_id"]
isOneToOne: false
      referencedRelation: "student_training_plans"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"student_training_plan_revisions": {
                  Row: {
                    "changed_at": string,"plan_id": string,"revision": number,"snapshot": NonNullable<Json>,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"plan_id": string,"revision": number,"snapshot": NonNullable<Json>,"teacher_id": string
                  }
                  Update: {
                    "changed_at"?: string,"plan_id"?: string,"revision"?: number,"snapshot"?: NonNullable<Json>,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_training_plan_revisions_teacher_id_plan_id_fkey"
      columns: ["teacher_id","plan_id"]
isOneToOne: false
      referencedRelation: "student_training_plans"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"student_training_plans": {
                  Row: {
                    "created_at": string,"goals": NonNullable<Json>,"id": string,"revision": number,"status": string,"student_id": string,"summary": string,"teacher_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"goals"?: NonNullable<Json>,"id"?: string,"revision"?: number,"status": string,"student_id": string,"summary"?: string,"teacher_id": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"goals"?: NonNullable<Json>,"id"?: string,"revision"?: number,"status"?: string,"student_id"?: string,"summary"?: string,"teacher_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_training_plans_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"students": {
                  Row: {
                    "archived_at": string | null,"birthdate": string | null,"chess_goals": string,"chess_ratings": NonNullable<Json>,"chesscom_rating": number | null,"chesscom_username": string | null,"coaching_defaults_revision": number,"created_at": string,"default_duration_minutes": number | null,"default_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"default_location": Database["public"]['CompositeTypes']["coaching_location"] | null,"fide_federation_code": string | null,"fide_id": string | null,"id": string,"level": string | null,"lichess_rating": number | null,"lichess_username": string | null,"name": string,"name_aliases": (string)[],"name_search": string,"national_federation_preference": string | null,"online_rating_binding_epoch": number,"parent_contact": string | null,"practice_start_date": string | null,"strength": number | null,"strength_mode": string,"teacher_id": string,"teacher_notes": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"birthdate"?: string | null,"chess_goals"?: string,"chess_ratings"?: NonNullable<Json>,"chesscom_rating"?: number | null,"chesscom_username"?: string | null,"coaching_defaults_revision"?: number,"created_at"?: string,"default_duration_minutes"?: number | null,"default_duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"fide_federation_code"?: string | null,"fide_id"?: string | null,"id"?: string,"level"?: string | null,"lichess_rating"?: number | null,"lichess_username"?: string | null,"name": string,"name_aliases"?: (string)[],"name_search"?: string,"national_federation_preference"?: string | null,"online_rating_binding_epoch": number,"parent_contact"?: string | null,"practice_start_date"?: string | null,"strength"?: number | null,"strength_mode"?: string,"teacher_id": string,"teacher_notes"?: string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"birthdate"?: string | null,"chess_goals"?: string,"chess_ratings"?: NonNullable<Json>,"chesscom_rating"?: number | null,"chesscom_username"?: string | null,"coaching_defaults_revision"?: number,"created_at"?: string,"default_duration_minutes"?: number | null,"default_duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"fide_federation_code"?: string | null,"fide_id"?: string | null,"id"?: string,"level"?: string | null,"lichess_rating"?: number | null,"lichess_username"?: string | null,"name"?: string,"name_aliases"?: (string)[],"name_search"?: string,"national_federation_preference"?: string | null,"online_rating_binding_epoch"?: number,"parent_contact"?: string | null,"practice_start_date"?: string | null,"strength"?: number | null,"strength_mode"?: string,"teacher_id"?: string,"teacher_notes"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "students_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_backup_import_receipts": {
                  Row: {
                    "created_at": string,"digest": string,"result": NonNullable<Json>,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"digest": string,"result": NonNullable<Json>,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"digest"?: string,"result"?: NonNullable<Json>,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_backup_import_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_entitlement_grants": {
                  Row: {
                    "boolean_value": boolean | null,"capability_key": string | null,"capability_kind": string | null,"created_at": string,"expires_at": string | null,"id": string,"integer_value": number | null,"issued_by": string | null,"kind": string,"plan_version_id": string | null,"reason": string,"request_id": string,"revoked_at": string | null,"teacher_id": string,"unlimited": boolean,"valid_from": string
                  }
                  ComputedFields: never
                  Insert: {
                    "boolean_value"?: boolean | null,"capability_key"?: string | null,"capability_kind"?: string | null,"created_at"?: string,"expires_at"?: string | null,"id"?: string,"integer_value"?: number | null,"issued_by"?: string | null,"kind": string,"plan_version_id"?: string | null,"reason": string,"request_id": string,"revoked_at"?: string | null,"teacher_id": string,"unlimited"?: boolean,"valid_from"?: string
                  }
                  Update: {
                    "boolean_value"?: boolean | null,"capability_key"?: string | null,"capability_kind"?: string | null,"created_at"?: string,"expires_at"?: string | null,"id"?: string,"integer_value"?: number | null,"issued_by"?: string | null,"kind"?: string,"plan_version_id"?: string | null,"reason"?: string,"request_id"?: string,"revoked_at"?: string | null,"teacher_id"?: string,"unlimited"?: boolean,"valid_from"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_entitlement_grants_capability_key_capability_kind_fkey"
      columns: ["capability_key","capability_kind"]
isOneToOne: false
      referencedRelation: "capability_definitions"
      referencedColumns: ["key","kind"]
    },{
      foreignKeyName: "teacher_entitlement_grants_plan_version_id_fkey"
      columns: ["plan_version_id"]
isOneToOne: false
      referencedRelation: "plan_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teacher_entitlement_grants_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_entitlement_state": {
                  Row: {
                    "active_professional_workplace_count": number,"active_student_count": number,"baseline_plan_version_id": string | null,"created_at": string,"evaluated_at": string | null,"revision": number,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_professional_workplace_count"?: number,"active_student_count"?: number,"baseline_plan_version_id"?: string | null,"created_at"?: string,"evaluated_at"?: string | null,"revision"?: number,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "active_professional_workplace_count"?: number,"active_student_count"?: number,"baseline_plan_version_id"?: string | null,"created_at"?: string,"evaluated_at"?: string | null,"revision"?: number,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_entitlement_state_baseline_plan_version_id_fkey"
      columns: ["baseline_plan_version_id"]
isOneToOne: false
      referencedRelation: "plan_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teacher_entitlement_state_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: true
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_lichess_connection_events": {
                  Row: {
                    "action": string,"created_at": string,"id": string,"lichess_username": string | null,"provider_revoked": boolean | null,"scopes": (string)[],"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"id"?: string,"lichess_username"?: string | null,"provider_revoked"?: boolean | null,"scopes"?: (string)[],"teacher_id": string
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"id"?: string,"lichess_username"?: string | null,"provider_revoked"?: boolean | null,"scopes"?: (string)[],"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_lichess_connection_events_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_lichess_connections": {
                  Row: {
                    "connected_at": string,"lichess_username": string,"previous_revoke_failed": boolean,"scopes": (string)[],"teacher_id": string,"token_ciphertext": string,"token_sha256": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connected_at"?: string,"lichess_username": string,"previous_revoke_failed"?: boolean,"scopes": (string)[],"teacher_id": string,"token_ciphertext": string,"token_sha256": string,"updated_at"?: string
                  }
                  Update: {
                    "connected_at"?: string,"lichess_username"?: string,"previous_revoke_failed"?: boolean,"scopes"?: (string)[],"teacher_id"?: string,"token_ciphertext"?: string,"token_sha256"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_lichess_connections_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: true
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_settings": {
                  Row: {
                    "ai_api_key": string | null,"ai_provider": string,"bcc_contact_emails": boolean,"bcc_email": string | null,"business_contact": string,"business_info": string,"business_name": string,"business_website": string,"cancellation_window_hours": number,"currency": string,"invoice_cadence": string,"late_cancel_earns_makeup": boolean,"lesson_duration_options": (number)[],"lesson_label": string,"makeup_credit_expiry_days": number | null,"no_show_earns_makeup": boolean,"notify_email_invoice_paid": boolean,"notify_email_portal_cancel": boolean,"notify_in_app": boolean,"payment_instructions": string,"payment_provider": string,"payment_qr_code": string | null,"policies_updated_at": string | null,"stripe_publishable_key": string | null,"stripe_secret_key": string | null,"stripe_webhook_secret": string | null,"teacher_cancel_earns_makeup": boolean,"teacher_id": string,"timely_cancel_earns_makeup": boolean,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_api_key"?: string | null,"ai_provider"?: string,"bcc_contact_emails"?: boolean,"bcc_email"?: string | null,"business_contact"?: string,"business_info"?: string,"business_name"?: string,"business_website"?: string,"cancellation_window_hours"?: number,"currency"?: string,"invoice_cadence"?: string,"late_cancel_earns_makeup"?: boolean,"lesson_duration_options"?: (number)[],"lesson_label"?: string,"makeup_credit_expiry_days"?: number | null,"no_show_earns_makeup"?: boolean,"notify_email_invoice_paid"?: boolean,"notify_email_portal_cancel"?: boolean,"notify_in_app"?: boolean,"payment_instructions"?: string,"payment_provider"?: string,"payment_qr_code"?: string | null,"policies_updated_at"?: string | null,"stripe_publishable_key"?: string | null,"stripe_secret_key"?: string | null,"stripe_webhook_secret"?: string | null,"teacher_cancel_earns_makeup"?: boolean,"teacher_id": string,"timely_cancel_earns_makeup"?: boolean,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "ai_api_key"?: string | null,"ai_provider"?: string,"bcc_contact_emails"?: boolean,"bcc_email"?: string | null,"business_contact"?: string,"business_info"?: string,"business_name"?: string,"business_website"?: string,"cancellation_window_hours"?: number,"currency"?: string,"invoice_cadence"?: string,"late_cancel_earns_makeup"?: boolean,"lesson_duration_options"?: (number)[],"lesson_label"?: string,"makeup_credit_expiry_days"?: number | null,"no_show_earns_makeup"?: boolean,"notify_email_invoice_paid"?: boolean,"notify_email_portal_cancel"?: boolean,"notify_in_app"?: boolean,"payment_instructions"?: string,"payment_provider"?: string,"payment_qr_code"?: string | null,"policies_updated_at"?: string | null,"stripe_publishable_key"?: string | null,"stripe_secret_key"?: string | null,"stripe_webhook_secret"?: string | null,"teacher_cancel_earns_makeup"?: boolean,"teacher_id"?: string,"timely_cancel_earns_makeup"?: boolean,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_settings_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: true
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_spreadsheet_import_receipts": {
                  Row: {
                    "created_at": string,"idempotency_key": string,"receipt": NonNullable<Json>,"request_hash": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"idempotency_key": string,"receipt": NonNullable<Json>,"request_hash": string,"teacher_id": string
                  }
                  Update: {
                    "created_at"?: string,"idempotency_key"?: string,"receipt"?: NonNullable<Json>,"request_hash"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_spreadsheet_import_receipts_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_study_chapter_index": {
                  Row: {
                    "black_player": string | null,"chapter_id": string,"chapter_name": string,"chapter_number": number,"eco": string | null,"event_name": string | null,"fen": string | null,"game_date": string | null,"opening": string | null,"study_id": string,"study_name": string,"teacher_id": string,"verified_at": string,"white_player": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "black_player"?: string | null,"chapter_id": string,"chapter_name": string,"chapter_number": number,"eco"?: string | null,"event_name"?: string | null,"fen"?: string | null,"game_date"?: string | null,"opening"?: string | null,"study_id": string,"study_name": string,"teacher_id": string,"verified_at"?: string,"white_player"?: string | null
                  }
                  Update: {
                    "black_player"?: string | null,"chapter_id"?: string,"chapter_name"?: string,"chapter_number"?: number,"eco"?: string | null,"event_name"?: string | null,"fen"?: string | null,"game_date"?: string | null,"opening"?: string | null,"study_id"?: string,"study_name"?: string,"teacher_id"?: string,"verified_at"?: string,"white_player"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_study_chapter_index_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_study_preferences": {
                  Row: {
                    "created_at": string,"purpose": string,"revision": number,"scope": string,"scope_id": string,"study_id": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"purpose": string,"revision"?: number,"scope": string,"scope_id": string,"study_id": string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"purpose"?: string,"revision"?: number,"scope"?: string,"scope_id"?: string,"study_id"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teacher_study_preferences_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                },"teachers": {
                  Row: {
                    "avatar_url": string | null,"calendar_token": string,"created_at": string,"default_national_federation_code": string | null,"display_name": string,"email": string,"id": string,"onboarding_tour_completed_at": string | null,"preferred_locale": string,"selected_workplace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"calendar_token"?: string,"created_at"?: string,"default_national_federation_code"?: string | null,"display_name"?: string,"email": string,"id": string,"onboarding_tour_completed_at"?: string | null,"preferred_locale"?: string,"selected_workplace_id"?: string | null
                  }
                  Update: {
                    "avatar_url"?: string | null,"calendar_token"?: string,"created_at"?: string,"default_national_federation_code"?: string | null,"display_name"?: string,"email"?: string,"id"?: string,"onboarding_tour_completed_at"?: string | null,"preferred_locale"?: string,"selected_workplace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "teachers_selected_workplace_owner_fk"
      columns: ["selected_workplace_id","id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"teaching_sessions": {
                  Row: {
                    "actual_duration_minutes": number | null,"actual_duration_origin": Database["public"]['Enums']["coaching_observation_origin"],"actual_location": Database["public"]['CompositeTypes']["coaching_location"] | null,"actual_location_origin": Database["public"]['Enums']["coaching_observation_origin"],"actual_start_origin": Database["public"]['Enums']["coaching_observation_origin"],"actual_starts_at": string | null,"created_at": string,"duration_minutes": number,"financial_service_date_basis": string | null,"group_id": string | null,"guest_coach_per_student_policy": string | null,"guest_coach_per_student_reason": string | null,"id": string,"instructor_outcome": string,"instructor_outcome_note": string,"instructor_outcome_origin": string,"instructor_outcome_recorded_at": string | null,"instructor_outcome_recorded_by": string | null,"lesson_note": string,"local_timezone": string,"makeup_for_session_id": string | null,"makeup_for_student_id": string | null,"planned_duration_source": Database["public"]['Enums']["coaching_context_source"],"planned_duration_source_id": string | null,"planned_duration_source_revision": number | null,"planned_location": Database["public"]['CompositeTypes']["coaching_location"],"planned_location_source": Database["public"]['Enums']["coaching_context_source"],"planned_location_source_id": string | null,"planned_location_source_revision": number | null,"request_id": string | null,"rescheduled_from_date": string | null,"roster_mode": string,"slot_id": string | null,"slot_occurrence_date": string | null,"source_series_id": string | null,"starts_at": string,"status": string,"student_id": string | null,"superseded_at": string | null,"superseded_by_session_id": string | null,"superseded_reason": string | null,"teacher_id": string,"title": string,"updated_at": string,"workplace_id": string,"ccp_coaching_service_date": string | null,"ccp_coaching_threshold_history_fenced": boolean | null
                  }
                  ComputedFields: "ccp_coaching_service_date" | "ccp_coaching_threshold_history_fenced"
                  Insert: {
                    "actual_duration_minutes"?: number | null,"actual_duration_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"actual_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"actual_location_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"actual_start_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"actual_starts_at"?: string | null,"created_at"?: string,"duration_minutes": number,"financial_service_date_basis"?: string | null,"group_id"?: string | null,"guest_coach_per_student_policy"?: string | null,"guest_coach_per_student_reason"?: string | null,"id"?: string,"instructor_outcome"?: string,"instructor_outcome_note"?: string,"instructor_outcome_origin"?: string,"instructor_outcome_recorded_at"?: string | null,"instructor_outcome_recorded_by"?: string | null,"lesson_note"?: string,"local_timezone": string,"makeup_for_session_id"?: string | null,"makeup_for_student_id"?: string | null,"planned_duration_source": Database["public"]['Enums']["coaching_context_source"],"planned_duration_source_id"?: string | null,"planned_duration_source_revision"?: number | null,"planned_location": Database["public"]['CompositeTypes']["coaching_location"],"planned_location_source": Database["public"]['Enums']["coaching_context_source"],"planned_location_source_id"?: string | null,"planned_location_source_revision"?: number | null,"request_id"?: string | null,"rescheduled_from_date"?: string | null,"roster_mode"?: string,"slot_id"?: string | null,"slot_occurrence_date"?: string | null,"source_series_id"?: string | null,"starts_at": string,"status"?: string,"student_id"?: string | null,"superseded_at"?: string | null,"superseded_by_session_id"?: string | null,"superseded_reason"?: string | null,"teacher_id": string,"title": string,"updated_at"?: string,"workplace_id": string
                  }
                  Update: {
                    "actual_duration_minutes"?: number | null,"actual_duration_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"actual_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"actual_location_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"actual_start_origin"?: Database["public"]['Enums']["coaching_observation_origin"],"actual_starts_at"?: string | null,"created_at"?: string,"duration_minutes"?: number,"financial_service_date_basis"?: string | null,"group_id"?: string | null,"guest_coach_per_student_policy"?: string | null,"guest_coach_per_student_reason"?: string | null,"id"?: string,"instructor_outcome"?: string,"instructor_outcome_note"?: string,"instructor_outcome_origin"?: string,"instructor_outcome_recorded_at"?: string | null,"instructor_outcome_recorded_by"?: string | null,"lesson_note"?: string,"local_timezone"?: string,"makeup_for_session_id"?: string | null,"makeup_for_student_id"?: string | null,"planned_duration_source"?: Database["public"]['Enums']["coaching_context_source"],"planned_duration_source_id"?: string | null,"planned_duration_source_revision"?: number | null,"planned_location"?: Database["public"]['CompositeTypes']["coaching_location"],"planned_location_source"?: Database["public"]['Enums']["coaching_context_source"],"planned_location_source_id"?: string | null,"planned_location_source_revision"?: number | null,"request_id"?: string | null,"rescheduled_from_date"?: string | null,"roster_mode"?: string,"slot_id"?: string | null,"slot_occurrence_date"?: string | null,"source_series_id"?: string | null,"starts_at"?: string,"status"?: string,"student_id"?: string | null,"superseded_at"?: string | null,"superseded_by_session_id"?: string | null,"superseded_reason"?: string | null,"teacher_id"?: string,"title"?: string,"updated_at"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_superseded_same_owner_workplace"
      columns: ["superseded_by_session_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "teaching_sessions"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "teaching_sessions_group_id_teacher_id_workplace_id_fkey"
      columns: ["group_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "class_groups"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "teaching_sessions_makeup_source_fk"
      columns: ["makeup_for_session_id","makeup_for_student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["session_id","student_id","teacher_id"]
    },{
      foreignKeyName: "teaching_sessions_slot_id_teacher_id_workplace_id_fkey"
      columns: ["slot_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "lesson_slots"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "teaching_sessions_source_series_id_teacher_id_workplace_id_fkey"
      columns: ["source_series_id","teacher_id","workplace_id"]
isOneToOne: false
      referencedRelation: "lesson_slots"
      referencedColumns: ["id","teacher_id","workplace_id"]
    },{
      foreignKeyName: "teaching_sessions_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "teaching_sessions_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teaching_sessions_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"training_assignments": {
                  Row: {
                    "batch_request_id": string,"content_revision_origin": string,"created_at": string,"due_on": string | null,"id": string,"instructions": string,"material_content_revision": number | null,"material_id": string,"request_hash": string,"student_id": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_request_id": string,"content_revision_origin"?: string,"created_at"?: string,"due_on"?: string | null,"id"?: string,"instructions"?: string,"material_content_revision"?: number | null,"material_id": string,"request_hash": string,"student_id": string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "batch_request_id"?: string,"content_revision_origin"?: string,"created_at"?: string,"due_on"?: string | null,"id"?: string,"instructions"?: string,"material_content_revision"?: number | null,"material_id"?: string,"request_hash"?: string,"student_id"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_assignment_content_fk"
      columns: ["teacher_id","material_id","material_content_revision"]
isOneToOne: false
      referencedRelation: "material_content_revisions"
      referencedColumns: ["teacher_id","material_id","revision"]
    },{
      foreignKeyName: "training_assignments_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "training_assignments_teacher_id_material_id_fkey"
      columns: ["teacher_id","material_id"]
isOneToOne: false
      referencedRelation: "learning_materials"
      referencedColumns: ["teacher_id","id"]
    }
                  ]
                },"waitlist": {
                  Row: {
                    "created_at": string,"email": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"workplace_enrollments": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"coaching_defaults_revision": number,"created_at": string,"default_duration_minutes": number | null,"default_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"default_location": Database["public"]['CompositeTypes']["coaching_location"] | null,"end_reason": string | null,"ends_on": string | null,"id": string,"revision": number,"source": string,"start_date_unknown": boolean,"starts_on": string | null,"student_id": string,"teacher_id": string,"updated_at": string,"workplace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"coaching_defaults_revision"?: number,"created_at"?: string,"default_duration_minutes"?: number | null,"default_duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"end_reason"?: string | null,"ends_on"?: string | null,"id"?: string,"revision"?: number,"source"?: string,"start_date_unknown"?: boolean,"starts_on"?: string | null,"student_id": string,"teacher_id": string,"updated_at"?: string,"workplace_id": string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"coaching_defaults_revision"?: number,"created_at"?: string,"default_duration_minutes"?: number | null,"default_duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"end_reason"?: string | null,"ends_on"?: string | null,"id"?: string,"revision"?: number,"source"?: string,"start_date_unknown"?: boolean,"starts_on"?: string | null,"student_id"?: string,"teacher_id"?: string,"updated_at"?: string,"workplace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workplace_enrollments_student_id_teacher_id_fkey"
      columns: ["student_id","teacher_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "workplace_enrollments_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workplace_enrollments_workplace_id_teacher_id_fkey"
      columns: ["workplace_id","teacher_id"]
isOneToOne: false
      referencedRelation: "workplaces"
      referencedColumns: ["id","teacher_id"]
    }
                  ]
                },"workplaces": {
                  Row: {
                    "archived_at": string | null,"cancellation_window_hours": number | null,"coaching_contact_id": string | null,"coaching_defaults_revision": number,"coaching_notes": string,"created_at": string,"currency": string,"default_duration_minutes": number | null,"default_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"default_location": Database["public"]['CompositeTypes']["coaching_location"] | null,"id": string,"kind": string,"locale": string,"name": string,"operational_type": string | null,"policy": NonNullable<Json>,"revision": number,"teacher_id": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"cancellation_window_hours"?: number | null,"coaching_contact_id"?: string | null,"coaching_defaults_revision"?: number,"coaching_notes"?: string,"created_at"?: string,"currency"?: string,"default_duration_minutes"?: number | null,"default_duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"id"?: string,"kind"?: string,"locale"?: string,"name": string,"operational_type"?: string | null,"policy"?: NonNullable<Json>,"revision"?: number,"teacher_id": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"cancellation_window_hours"?: number | null,"coaching_contact_id"?: string | null,"coaching_defaults_revision"?: number,"coaching_notes"?: string,"created_at"?: string,"currency"?: string,"default_duration_minutes"?: number | null,"default_duration_resolution"?: Database["public"]['Enums']["coaching_default_resolution"],"default_location"?: Database["public"]['CompositeTypes']["coaching_location"] | null,"id"?: string,"kind"?: string,"locale"?: string,"name"?: string,"operational_type"?: string | null,"policy"?: NonNullable<Json>,"revision"?: number,"teacher_id"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workplaces_coaching_contact_fk"
      columns: ["coaching_contact_id","teacher_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","teacher_id"]
    },{
      foreignKeyName: "workplaces_teacher_id_fkey"
      columns: ["teacher_id"]
isOneToOne: false
      referencedRelation: "teachers"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "agent_coaching_mutate":
{ Args: { "p_client_id": string,"p_expected_updated_at": string,"p_idempotency_key": string,"p_operation": string,"p_payload": Json }; Returns: Json
                           },
"ccp_assign_material":
{ Args: { "p_due_on": string,"p_instructions": string,"p_material_id": string,"p_request_id": string,"p_student_ids": (string)[] }; Returns: Json
                           },
"ccp_assignment_record_attempt":
{ Args: { "p_assignment_id": string,"p_note": string,"p_outcome": string,"p_request_id": string }; Returns: Json
                           },
"ccp_assignment_record_review":
{ Args: { "p_assignment_id": string,"p_attempt_id": string,"p_feedback": string,"p_request_id": string,"p_verdict": string }; Returns: Json
                           },
"ccp_canonical_session_note_save":
{ Args: { "p_body": string,"p_expected_updated_at": string,"p_idempotency_key": string,"p_private_body": string,"p_send_email": boolean,"p_session_id": string,"p_share_with_contacts": boolean,"p_student_id": string }; Returns: Json
                           },
"ccp_canonical_wall_instants":
{ Args: { "p_local": string,"p_zone": string }; Returns: (string)[]
                           },
"ccp_coaching_adjust_package":
{ Args: { "p_confirmed": boolean,"p_expected_balance": number,"p_kind": string,"p_new_expiry": string,"p_package": string,"p_quantity": number,"p_reason": string,"p_request": string }; Returns: Json
                           },
"ccp_coaching_allocate_receipt":
{ Args: { "p_amount_minor": number,"p_confirmed": boolean,"p_obligation": string,"p_payment": string,"p_request": string }; Returns: Json
                           },
"ccp_coaching_append_reversal":
{ Args: { "p_amount_minor": number,"p_effective_at": string,"p_hash": string,"p_kind": string,"p_operation_request": string,"p_reason": string,"p_request": string,"p_target": string,"p_teacher": string }; Returns: {
              "allocation_id": string | null,
"amount_cents": number,
"created_at": string,
"effective_at": string,
"id": string,
"kind": string,
"obligation_id": string | null,
"operation_request_id": string,
"provider_refund_account": string | null,
"provider_refund_id": string | null,
"provider_refunded_at": string | null,
"reason": string,
"received_payment_id": string | null,
"request_hash": string,
"request_id": string,
"teacher_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "financial_reversals"
        isOneToOne: true
        isSetofReturn: false
      } },
"ccp_coaching_apply_occurrence_change":
{ Args: { "p_action": string,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_expected_revision": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_new_start": string,"p_on": string,"p_reason": string,"p_request": string,"p_series": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_archived_student_recovery":
{ Args: { "p_attendance": Json,"p_calendar_review"?: Json,"p_confirmed": boolean,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_mode": string,"p_observation_changes": Json,"p_reactivations": Json,"p_reason": string,"p_request": string,"p_starts_at": string,"p_student_ids": (string)[],"p_title": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_assert_materialized_schedule_clear":
{ Args: { "p_ignore": string,"p_minutes": number,"p_start": string,"p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_assert_schedule_clear":
{ Args: { "p_ignore_on": string,"p_ignore_series": string,"p_ignore_session": string,"p_minutes": number,"p_start": string,"p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_begin_command":
{ Args: { "p_hash": string,"p_operation": string,"p_request": string }; Returns: Json
                           },
"ccp_coaching_billable_attendance":
{ Args: { "p_attendance": Omit<Database["public"]['Tables']["session_attendance"]['Row'], Database["public"]['Tables']["session_attendance"]['ComputedFields']>,"p_session": Omit<Database["public"]['Tables']["teaching_sessions"]['Row'], Database["public"]['Tables']["teaching_sessions"]['ComputedFields']>,"p_terms": Omit<Database["public"]['Tables']["compensation_agreement_versions"]['Row'], Database["public"]['Tables']["compensation_agreement_versions"]['ComputedFields']> }; Returns: boolean
                           },
"ccp_coaching_calculate_coverage":
{ Args: { "p_allow_residual": boolean,"p_package": string,"p_package_portions"?: Json,"p_period_obligation": string,"p_requested_quantity"?: number,"p_selected_extras": (string)[],"p_session": string,"p_student": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_calculate_coverage_liabilities":
{ Args: { "p_allow_residual": boolean,"p_liability_portions": Json,"p_package": string,"p_package_portions": Json,"p_period_obligation": string,"p_selected_extras": (string)[],"p_session": string,"p_student": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_calculate_fixed_period_slices":
{ Args: { "p_end": string,"p_group": string,"p_slices": Json,"p_start": string,"p_student": string,"p_teacher": string,"p_version": string }; Returns: Json
                           },
"ccp_coaching_calculate_occurrence":
{ Args: { "p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_selected_extras": (string)[],"p_session": string,"p_student": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_calculate_occurrence_liabilities":
{ Args: { "p_liability_portions": Json,"p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_selected_extras": (string)[],"p_session": string,"p_student": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_calculate_package_portions":
{ Args: { "p_allow_residual": boolean,"p_portions": Json,"p_selected_extras": (string)[],"p_session": string,"p_student": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_calculate_period":
{ Args: { "p_end": string,"p_group": string,"p_slices"?: Json,"p_start": string,"p_student": string,"p_teacher": string,"p_version": string }; Returns: Json
                           },
"ccp_coaching_calculate_period_liabilities":
{ Args: { "p_end": string,"p_group": string,"p_liability_portions": Json,"p_slices": Json,"p_start": string,"p_student": string,"p_teacher": string,"p_version": string }; Returns: Json
                           },
"ccp_coaching_capture_completed_group":
{ Args: { "p_attendance": Json,"p_confirmed": boolean,"p_duration": number,"p_lesson_note": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_observation_changes": Json,"p_request": string,"p_start": string,"p_student_ids": (string)[],"p_title": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_capture_initial_terms":
{ Args: { "p_request": string,"p_session": string,"p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_capture_invoice_revision":
{ Args: { "p_invoice": string,"p_request": string,"p_teacher": string }; Returns: string
                           },
"ccp_coaching_capture_material_revision":
{ Args: { "p_material": string,"p_request": string,"p_teacher": string }; Returns: number
                           },
"ccp_coaching_change_occurrence":
{ Args: { "p_action": string,"p_confirmed": boolean,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_expected_revision": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_new_start": string,"p_on": string,"p_reason": string,"p_request": string,"p_series": string }; Returns: Json
                           },
"ccp_coaching_checkout_open":
{ Args: { "p_invoice": string,"p_teacher": string }; Returns: boolean
                           },
"ccp_coaching_claim_invoice_delivery":
{ Args: { "p_attempt": string,"p_claim": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_claim_verified_checkout":
{ Args: { "p_checkout_session": string,"p_checkout_url": string,"p_expected_amount": number,"p_expected_revision": number,"p_invoice": string,"p_previous_checkout": string,"p_provider_account": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_clear_attendance":
{ Args: { "p_confirmed": boolean,"p_expected_attendance_revision": string,"p_expected_session_revision": string,"p_request": string,"p_session": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_close_agreement_version":
{ Args: { "p_agreement": string,"p_confirmed": boolean,"p_ends_on": string,"p_expected_revision": number,"p_reason": string,"p_request": string,"p_version": string }; Returns: Json
                           },
"ccp_coaching_close_group":
{ Args: { "p_end": string,"p_member": string,"p_mode": string,"p_reason": string,"p_revision": number,"p_teacher": string }; Returns: {
              "cancel_reason": string | null,
"cancelled_at": string | null,
"created_at": string,
"end_reason": string | null,
"ends_on": string | null,
"group_id": string,
"id": string,
"revision": number,
"source": string,
"start_date_unknown": boolean,
"starts_on": string | null,
"student_id": string,
"teacher_id": string,
"updated_at": string,
"workplace_enrollment_id": string | null,
"workplace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "group_enrollments"
        isOneToOne: true
        isSetofReturn: false
      } },
"ccp_coaching_command_hash":
{ Args: { "p_payload": Json }; Returns: string
                           },
"ccp_coaching_commit_combination":
{ Args: { "p_anchor": string,"p_confirmed": boolean,"p_expected_hash": string,"p_reason": string,"p_request": string,"p_sessions": Json,"p_title": string }; Returns: Json
                           },
"ccp_coaching_commit_coverage":
{ Args: { "p_allow_residual": boolean,"p_confirmed": boolean,"p_expected_hash": string,"p_liability_portions"?: Json,"p_package": string,"p_package_portions"?: Json,"p_period_obligation": string,"p_request": string,"p_selected_extras": (string)[],"p_session": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_commit_lesson_observations":
{ Args: { "p_attendance": Json,"p_changes": Json,"p_confirmed": boolean,"p_expected_revision": string,"p_request": string,"p_session": string }; Returns: Json
                           },
"ccp_coaching_commit_occurrence_move":
{ Args: { "p_confirmed": boolean,"p_expected_updated_at": string,"p_original_occurrence_on": string,"p_reason": string,"p_request": string,"p_review_digest": string,"p_revised_date": string,"p_revised_time": string,"p_slot_id": string }; Returns: Json
                           },
"ccp_coaching_commit_scoped_series":
{ Args: { "p_changes": Json,"p_confirmed": boolean,"p_cutoff": string,"p_expected_updated_at": string,"p_request": string,"p_review_digest": string,"p_scope": string,"p_slot_id": string,"p_tail_id": string,"p_to": string }; Returns: Json
                           },
"ccp_coaching_commit_terms_review":
{ Args: { "p_confirmed": boolean,"p_expected_hash": string,"p_reason": string,"p_request": string,"p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_session": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_complete_verified_checkout":
{ Args: { "p_amount_minor": number,"p_checkout_session": string,"p_currency": string,"p_invoice": string,"p_payment_intent": string,"p_provider_account": string,"p_received_at": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_correct_roster":
{ Args: { "p_approved": boolean,"p_expected_revision": string,"p_reason": string,"p_request": string,"p_session": string,"p_student_ids": (string)[] }; Returns: Json
                           },
"ccp_coaching_correct_roster_mixed":
{ Args: { "p_added_guest_ids": (string)[],"p_approved": boolean,"p_expected_revision": string,"p_reason": string,"p_request": string,"p_session": string,"p_student_ids": (string)[] }; Returns: Json
                           },
"ccp_coaching_create_credit_package":
{ Args: { "p_account": string,"p_block_minutes": number,"p_cancellation_deduction": number,"p_confirmed": boolean,"p_currency": string,"p_deduction": number,"p_duration_basis": Database["public"]['Enums']["coaching_credit_duration_basis"],"p_expires_on": string,"p_group": string,"p_late_cancel": boolean,"p_makeup": boolean,"p_no_show": boolean,"p_price_minor": number,"p_purchase_on": string,"p_quantity": number,"p_request": string,"p_required_duration": number,"p_rounding": Database["public"]['Enums']["coaching_credit_rounding"],"p_scope": Database["public"]['Enums']["coaching_credit_scope"],"p_starts_on": string,"p_student": string,"p_teacher_cancel": boolean,"p_timely_cancel": boolean,"p_unit": Database["public"]['Enums']["coaching_credit_unit"],"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_create_group_mixed":
{ Args: { "p_confirmed": boolean,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_group": string,"p_guest_ids": (string)[],"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_note"?: string,"p_request": string,"p_roster_digest": string,"p_start": string,"p_student_ids": (string)[],"p_title": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_create_invoice_document":
{ Args: { "p_account": string,"p_confirmed": boolean,"p_currency": string,"p_end": string,"p_notes": string,"p_obligations": (string)[],"p_request": string,"p_start": string }; Returns: Json
                           },
"ccp_coaching_create_makeup":
{ Args: { "p_confirmed": boolean,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_expected_attendance_revision": string,"p_expected_source_revision": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_request": string,"p_source_session": string,"p_start": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_create_schedule_session":
{ Args: { "p_ad_hoc": (string)[],"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_group": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_on": string,"p_request": string,"p_slot": string,"p_start": string,"p_student": string,"p_teacher": string,"p_title": string,"p_workplace": string }; Returns: {
              "actual_duration_minutes": number | null,
"actual_duration_origin": Database["public"]['Enums']["coaching_observation_origin"],
"actual_location": Database["public"]['CompositeTypes']["coaching_location"] | null,
"actual_location_origin": Database["public"]['Enums']["coaching_observation_origin"],
"actual_start_origin": Database["public"]['Enums']["coaching_observation_origin"],
"actual_starts_at": string | null,
"created_at": string,
"duration_minutes": number,
"financial_service_date_basis": string | null,
"group_id": string | null,
"guest_coach_per_student_policy": string | null,
"guest_coach_per_student_reason": string | null,
"id": string,
"instructor_outcome": string,
"instructor_outcome_note": string,
"instructor_outcome_origin": string,
"instructor_outcome_recorded_at": string | null,
"instructor_outcome_recorded_by": string | null,
"lesson_note": string,
"local_timezone": string,
"makeup_for_session_id": string | null,
"makeup_for_student_id": string | null,
"planned_duration_source": Database["public"]['Enums']["coaching_context_source"],
"planned_duration_source_id": string | null,
"planned_duration_source_revision": number | null,
"planned_location": Database["public"]['CompositeTypes']["coaching_location"],
"planned_location_source": Database["public"]['Enums']["coaching_context_source"],
"planned_location_source_id": string | null,
"planned_location_source_revision": number | null,
"request_id": string | null,
"rescheduled_from_date": string | null,
"roster_mode": string,
"slot_id": string | null,
"slot_occurrence_date": string | null,
"source_series_id": string | null,
"starts_at": string,
"status": string,
"student_id": string | null,
"superseded_at": string | null,
"superseded_by_session_id": string | null,
"superseded_reason": string | null,
"teacher_id": string,
"title": string,
"updated_at": string,
"workplace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "teaching_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"ccp_coaching_create_schedule_session_with_id":
{ Args: { "p_ad_hoc": (string)[],"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_group": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_on": string,"p_request": string,"p_session_id": string,"p_slot": string,"p_start": string,"p_student": string,"p_teacher": string,"p_title": string,"p_workplace": string }; Returns: {
              "actual_duration_minutes": number | null,
"actual_duration_origin": Database["public"]['Enums']["coaching_observation_origin"],
"actual_location": Database["public"]['CompositeTypes']["coaching_location"] | null,
"actual_location_origin": Database["public"]['Enums']["coaching_observation_origin"],
"actual_start_origin": Database["public"]['Enums']["coaching_observation_origin"],
"actual_starts_at": string | null,
"created_at": string,
"duration_minutes": number,
"financial_service_date_basis": string | null,
"group_id": string | null,
"guest_coach_per_student_policy": string | null,
"guest_coach_per_student_reason": string | null,
"id": string,
"instructor_outcome": string,
"instructor_outcome_note": string,
"instructor_outcome_origin": string,
"instructor_outcome_recorded_at": string | null,
"instructor_outcome_recorded_by": string | null,
"lesson_note": string,
"local_timezone": string,
"makeup_for_session_id": string | null,
"makeup_for_student_id": string | null,
"planned_duration_source": Database["public"]['Enums']["coaching_context_source"],
"planned_duration_source_id": string | null,
"planned_duration_source_revision": number | null,
"planned_location": Database["public"]['CompositeTypes']["coaching_location"],
"planned_location_source": Database["public"]['Enums']["coaching_context_source"],
"planned_location_source_id": string | null,
"planned_location_source_revision": number | null,
"request_id": string | null,
"rescheduled_from_date": string | null,
"roster_mode": string,
"slot_id": string | null,
"slot_occurrence_date": string | null,
"source_series_id": string | null,
"starts_at": string,
"status": string,
"student_id": string | null,
"superseded_at": string | null,
"superseded_by_session_id": string | null,
"superseded_reason": string | null,
"teacher_id": string,
"title": string,
"updated_at": string,
"workplace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "teaching_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"ccp_coaching_create_series":
{ Args: { "p_confirmed": boolean,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_from": string,"p_group": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_request": string,"p_student": string,"p_time": string,"p_to": string,"p_weekday": number,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_create_session":
{ Args: { "p_ad_hoc": (string)[],"p_confirmed": boolean,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_group": string,"p_lesson_note"?: string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_request": string,"p_start": string,"p_student": string,"p_title": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_credit_balance":
{ Args: { "p_package": string,"p_teacher": string }; Returns: {
              "allocated_funding": number,"effective_expires_on": string,"fully_funded": boolean,"purchase_due": number,"quantity_remaining": number,"spendable_quantity": number
            }[]
                           },
"ccp_coaching_credit_preview":
{ Args: { "p_package": string }; Returns: Json
                           },
"ccp_coaching_daily_complete_with_material":
{ Args: { "p_attendance": Json,"p_confirmed": boolean,"p_content_revision": number,"p_context_workplace": string,"p_expected_revision": string,"p_instructor_observation": Json,"p_lesson_note": string,"p_material": string,"p_material_revision": number,"p_occurred_on": string,"p_request": string,"p_session": string,"p_taught_students": (string)[],"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_daily_complete_with_materials":
{ Args: { "p_attendance": Json,"p_confirmed": boolean,"p_context_workplace": string,"p_expected_revision": string,"p_instructor_observation": Json,"p_lesson_note": string,"p_materials": Json,"p_occurred_on": string,"p_request": string,"p_session": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_debit_credit_lots":
{ Args: { "p_adjustment": string,"p_funded_only": boolean,"p_package": string,"p_paid_origin_only": boolean,"p_quantity": number,"p_redemption": string,"p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_delivery_fenced":
{ Args: { "p_invoice": string,"p_teacher": string }; Returns: boolean
                           },
"ccp_coaching_duration_default_valid":
{ Args: { "p_minutes": number,"p_resolution": Database["public"]['Enums']["coaching_default_resolution"] }; Returns: boolean
                           },
"ccp_coaching_effective_occurrence_agreement":
{ Args: { "p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_session": string,"p_student": string,"p_teacher": string }; Returns: string
                           },
"ccp_coaching_expire_verified_checkout":
{ Args: { "p_checkout_session": string,"p_provider_account": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_feed_projection":
{ Args: { "p_from": string,"p_portal": boolean,"p_secret": string,"p_to": string }; Returns: Json
                           },
"ccp_coaching_finance_options":
{ Args: { "p_student": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_finish_command":
{ Args: { "p_hash": string,"p_operation": string,"p_receipt": Json,"p_request": string }; Returns: Json
                           },
"ccp_coaching_group_closure_plan":
{ Args: { "p_parent": string,"p_teacher": string,"p_today": string }; Returns: Json
                           },
"ccp_coaching_group_roster_preview":
{ Args: { "p_group": string,"p_on": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_instructor_payable":
{ Args: { "p_session": Omit<Database["public"]['Tables']["teaching_sessions"]['Row'], Database["public"]['Tables']["teaching_sessions"]['ComputedFields']>,"p_terms": Omit<Database["public"]['Tables']["compensation_agreement_versions"]['Row'], Database["public"]['Tables']["compensation_agreement_versions"]['ComputedFields']> }; Returns: boolean
                           },
"ccp_coaching_invoice_balance":
{ Args: { "p_invoice": string,"p_teacher": string }; Returns: {
              "net_allocated": number,"net_due": number,"outstanding": number,"settled": boolean
            }[]
                           },
"ccp_coaching_invoice_choices":
{ Args: { "p_account": string,"p_currency": string,"p_end": string,"p_invoice": string,"p_limit": number,"p_offset": number,"p_start": string }; Returns: Json
                           },
"ccp_coaching_invoice_recipient":
{ Args: { "p_invoice": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_invoice_render_payload":
{ Args: { "p_invoice": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_invoice_snapshot":
{ Args: { "p_invoice": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_invoice_source_calculate":
{ Args: { "p_recipe": Json,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_issue_invoice":
{ Args: { "p_confirmed": boolean,"p_expected_hash": string,"p_invoice": string,"p_request": string }; Returns: Json
                           },
"ccp_coaching_join_group":
{ Args: { "p_end": string,"p_group": string,"p_start": string,"p_student": string,"p_teacher": string }; Returns: {
              "cancel_reason": string | null,
"cancelled_at": string | null,
"created_at": string,
"end_reason": string | null,
"ends_on": string | null,
"group_id": string,
"id": string,
"revision": number,
"source": string,
"start_date_unknown": boolean,
"starts_on": string | null,
"student_id": string,
"teacher_id": string,
"updated_at": string,
"workplace_enrollment_id": string | null,
"workplace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "group_enrollments"
        isOneToOne: true
        isSetofReturn: false
      } },
"ccp_coaching_list_agreements":
{ Args: { "p_agreement": string,"p_limit": number,"p_offset": number,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_list_defaults":
{ Args: { "p_limit": number,"p_offset": number,"p_scope": string,"p_student": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_list_group_memberships":
{ Args: { "p_group": string,"p_include_history": boolean,"p_on": string }; Returns: Json
                           },
"ccp_coaching_list_packages":
{ Args: { "p_limit": number,"p_offset": number,"p_student": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_location_valid":
{ Args: { "p": Database["public"]['CompositeTypes']["coaching_location"] }; Returns: boolean
                           },
"ccp_coaching_lock_owner":
{ Args: { "p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_lot_remaining":
{ Args: { "p_lot": string,"p_teacher": string }; Returns: number
                           },
"ccp_coaching_makeup_eligible":
{ Args: { "p_session": string,"p_student": string,"p_teacher": string }; Returns: boolean
                           },
"ccp_coaching_material_payload":
{ Args: { "p_material": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_materialize_group_mixed":
{ Args: { "p_confirmed": boolean,"p_guest_ids": (string)[],"p_on": string,"p_request": string,"p_roster_digest": string,"p_series": string,"p_slot_revision": string,"p_student_ids": (string)[] }; Returns: Json
                           },
"ccp_coaching_materialize_occurrence":
{ Args: { "p_expected_slot_revision": string,"p_on": string,"p_request": string,"p_series": string }; Returns: Json
                           },
"ccp_coaching_net_allocation":
{ Args: { "p_allocation": string,"p_teacher": string }; Returns: number
                           },
"ccp_coaching_net_obligation":
{ Args: { "p_obligation": string,"p_teacher": string }; Returns: number
                           },
"ccp_coaching_net_receipt":
{ Args: { "p_payment": string,"p_teacher": string }; Returns: number
                           },
"ccp_coaching_obligation_allocated":
{ Args: { "p_obligation": string,"p_teacher": string }; Returns: number
                           },
"ccp_coaching_obligation_read":
{ Args: { "p_account"?: string,"p_currency": string,"p_from": string,"p_recorded_as_of"?: string,"p_to": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_occurrence_move_review_internal":
{ Args: { "p_expected_updated_at": string,"p_original_occurrence_on": string,"p_reason": string,"p_revised_date": string,"p_revised_time": string,"p_slot_id": string }; Returns: Json
                           },
"ccp_coaching_period_covers_version":
{ Args: { "p_obligation": Omit<Database["public"]['Tables']["financial_obligations"]['Row'], Database["public"]['Tables']["financial_obligations"]['ComputedFields']>,"p_on": string,"p_version": string }; Returns: boolean
                           },
"ccp_coaching_portal_invoices":
{ Args: { "p_secret": string }; Returns: Json
                           },
"ccp_coaching_post_occurrence":
{ Args: { "p_confirmed": boolean,"p_expected_hash": string,"p_liability_portions"?: Json,"p_request": string,"p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_selected_extras": (string)[],"p_session": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_post_period":
{ Args: { "p_confirmed": boolean,"p_end": string,"p_expected_hash": string,"p_group": string,"p_liability_portions"?: Json,"p_request": string,"p_slices"?: Json,"p_start": string,"p_student": string,"p_version": string }; Returns: Json
                           },
"ccp_coaching_preview_calendar":
{ Args: { "p_from": string,"p_student": string,"p_to": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_preview_combination":
{ Args: { "p_anchor": string,"p_sessions": Json,"p_title": string }; Returns: Json
                           },
"ccp_coaching_preview_context":
{ Args: { "p_duration_minutes": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_group": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_on": string,"p_slot": string,"p_student": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_preview_coverage":
{ Args: { "p_allow_residual": boolean,"p_liability_portions"?: Json,"p_package": string,"p_package_portions"?: Json,"p_period_obligation": string,"p_selected_extras": (string)[],"p_session": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_preview_invoice":
{ Args: { "p_invoice": string }; Returns: Json
                           },
"ccp_coaching_preview_invoice_source":
{ Args: { "p_recipe": Json }; Returns: Json
                           },
"ccp_coaching_preview_occurrence":
{ Args: { "p_liability_portions"?: Json,"p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_selected_extras": (string)[],"p_session": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_preview_occurrence_move":
{ Args: { "p_expected_updated_at": string,"p_original_occurrence_on": string,"p_reason": string,"p_revised_date": string,"p_revised_time": string,"p_slot_id": string }; Returns: Json
                           },
"ccp_coaching_preview_period":
{ Args: { "p_end": string,"p_group": string,"p_liability_portions"?: Json,"p_slices"?: Json,"p_start": string,"p_student": string,"p_version": string }; Returns: Json
                           },
"ccp_coaching_preview_scoped_series":
{ Args: { "p_changes": Json,"p_cutoff": string,"p_expected_updated_at": string,"p_scope": string,"p_slot_id": string,"p_tail_id": string,"p_to": string }; Returns: Json
                           },
"ccp_coaching_preview_terms_review":
{ Args: { "p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_session": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_project_calendar":
{ Args: { "p_from": string,"p_student": string,"p_teacher": string,"p_teacher_details"?: boolean,"p_to": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_promote_invoice_sources":
{ Args: { "p_invoice": string,"p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_receipt_allocated":
{ Args: { "p_payment": string,"p_teacher": string }; Returns: number
                           },
"ccp_coaching_reconcile_verified_refund":
{ Args: { "p_allocation": string,"p_amount": number,"p_currency": string,"p_expected_balance": number,"p_intent": string,"p_package": string,"p_payment": string,"p_provider_account": string,"p_quantity": number,"p_reason": string,"p_refund": string,"p_refunded_at": string,"p_request": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_record_invoice_payment":
{ Args: { "p_allocations": Json,"p_amount": number,"p_confirmed": boolean,"p_expected_hash": string,"p_invoice": string,"p_method": Database["public"]['Enums']["coaching_payment_method"],"p_method_label": string,"p_note": string,"p_received_at": string,"p_reference": string,"p_request": string }; Returns: Json
                           },
"ccp_coaching_record_package_refund":
{ Args: { "p_amount_minor": number,"p_confirmed": boolean,"p_effective_at"?: string,"p_expected_balance": number,"p_funding_allocation": string,"p_package": string,"p_quantity": number,"p_reason": string,"p_request": string }; Returns: Json
                           },
"ccp_coaching_record_receipt":
{ Args: { "p_account": string,"p_amount_minor": number,"p_confirmed": boolean,"p_currency": string,"p_method": Database["public"]['Enums']["coaching_payment_method"],"p_method_label": string,"p_note": string,"p_received_at": string,"p_reference": string,"p_request": string }; Returns: Json
                           },
"ccp_coaching_record_revenue_evidence":
{ Args: { "p_allocation": string,"p_amount_minor": number,"p_component": string,"p_confirmed": boolean,"p_end": string,"p_external_reference": string,"p_note": string,"p_request": string,"p_start": string }; Returns: Json
                           },
"ccp_coaching_reschedule_scheduled_session":
{ Args: { "p_confirmed": boolean,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_expected_revision": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_new_start": string,"p_reason": string,"p_request": string,"p_reviewed_local_start": string,"p_reviewed_offset_minutes": number,"p_session": string }; Returns: Json
                           },
"ccp_coaching_resolve_context":
{ Args: { "p_duration_minutes": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_group": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_on": string,"p_product_default_minutes": number,"p_slot": string,"p_student": string,"p_teacher": string,"p_workplace": string }; Returns: {
              "duration_minutes": number,"duration_source": Database["public"]['Enums']["coaching_context_source"],"duration_source_id": string,"duration_source_revision": number,"location": Database["public"]['CompositeTypes']["coaching_location"],"location_source": Database["public"]['Enums']["coaching_context_source"],"location_source_id": string,"location_source_revision": number
            }[]
                           },
"ccp_coaching_resolve_invoice_delivery":
{ Args: { "p_attempt": string,"p_claim": string,"p_outcome": string,"p_pdf_sha256"?: string,"p_teacher": string,"p_transport_reference": string }; Returns: Json
                           },
"ccp_coaching_resolve_participant_payer":
{ Args: { "p_on": string,"p_student": string,"p_teacher": string,"p_version": string }; Returns: string
                           },
"ccp_coaching_reverse_finance":
{ Args: { "p_amount_minor": number,"p_confirmed": boolean,"p_effective_at"?: string,"p_kind": string,"p_reason": string,"p_request": string,"p_target": string }; Returns: Json
                           },
"ccp_coaching_reverse_participant_settlement":
{ Args: { "p_confirmed": boolean,"p_expected_decision": string,"p_reason": string,"p_request": string,"p_session": string,"p_student": string }; Returns: Json
                           },
"ccp_coaching_reverse_period_liabilities":
{ Args: { "p_assessment": string,"p_confirmed": boolean,"p_reason": string,"p_request": string }; Returns: Json
                           },
"ccp_coaching_review_guest_compensation":
{ Args: { "p_confirmed": boolean,"p_expected_revision": string,"p_policy": string,"p_reason": string,"p_request": string,"p_session": string }; Returns: Json
                           },
"ccp_coaching_review_invoice_delivery":
{ Args: { "p_include_recipient": boolean,"p_invoice": string }; Returns: Json
                           },
"ccp_coaching_review_liability_portions":
{ Args: { "calc": Json,"p_due": number,"p_liability_portions": Json,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_review_periods":
{ Args: { "p_account": string,"p_currency": string,"p_end": string,"p_limit": number,"p_offset": number,"p_start": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_review_scoped_series_internal":
{ Args: { "p_changes": Json,"p_cutoff": string,"p_expected_updated_at": string,"p_scope": string,"p_slot_id": string,"p_tail_id": string,"p_to": string }; Returns: Json
                           },
"ccp_coaching_revise_invoice":
{ Args: { "p_confirmed": boolean,"p_expected_hash": string,"p_invoice": string,"p_notes": string,"p_obligations": (string)[],"p_request": string }; Returns: Json
                           },
"ccp_coaching_revoke_cancelled_occurrence":
{ Args: { "p_confirmed": boolean,"p_exception": string,"p_expected_revision": number,"p_request": string }; Returns: Json
                           },
"ccp_coaching_rule_start":
{ Args: { "p_on": string,"p_slot": Omit<Database["public"]['Tables']["lesson_slots"]['Row'], Database["public"]['Tables']["lesson_slots"]['ComputedFields']> }; Returns: string
                           },
"ccp_coaching_save_agreement_version":
{ Args: { "p_account": string,"p_agreement": string,"p_attended": boolean,"p_close_previous": string,"p_components": Json,"p_confirmed": boolean,"p_credit_policy": string,"p_currency": string,"p_expected_revision": number,"p_from": string,"p_group": string,"p_instructor_policy"?: Json,"p_late_cancel": boolean,"p_makeup": boolean,"p_model": Database["public"]['Enums']["coaching_agreement_model"],"p_no_show": boolean,"p_note": string,"p_payer_mode": Database["public"]['Enums']["coaching_payer_mode"],"p_period_end": string,"p_period_start": string,"p_request": string,"p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_series": string,"p_session": string,"p_student": string,"p_teacher_cancel": boolean,"p_timely_cancel": boolean,"p_to": string,"p_workplace": string }; Returns: Json
                           },
"ccp_coaching_save_defaults":
{ Args: { "p_confirmed": boolean,"p_duration_minutes": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_expected_revision": number,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_request": string,"p_scope": string,"p_scope_id": string }; Returns: Json
                           },
"ccp_coaching_save_invoice_draft":
{ Args: { "p_account": string,"p_confirmed": boolean,"p_currency": string,"p_end": string,"p_expected_hash": string,"p_invoice": string,"p_notes": string,"p_obligations": (string)[],"p_request": string,"p_sources": Json,"p_start": string }; Returns: Json
                           },
"ccp_coaching_selected_payer":
{ Args: { "p_session": string,"p_student": string,"p_teacher": string,"p_version": string }; Returns: string
                           },
"ccp_coaching_selected_terms":
{ Args: { "p_role": Database["public"]['Enums']["coaching_agreement_role"],"p_session": string,"p_student": string,"p_teacher": string }; Returns: string
                           },
"ccp_coaching_service_date":
{ Args: { "p_session": Omit<Database["public"]['Tables']["teaching_sessions"]['Row'], Database["public"]['Tables']["teaching_sessions"]['ComputedFields']> }; Returns: string
                           },
"ccp_coaching_split_series":
{ Args: { "p_confirmed": boolean,"p_cutoff": string,"p_duration": number,"p_duration_resolution": Database["public"]['Enums']["coaching_default_resolution"],"p_expected_revision": string,"p_location": Database["public"]['CompositeTypes']["coaching_location"],"p_request": string,"p_retire": boolean,"p_slot": string,"p_time": string }; Returns: Json
                           },
"ccp_coaching_stage_invoice_pdf":
{ Args: { "p_attempt": string,"p_claim": string,"p_pdf_base64": string,"p_pdf_sha256": string,"p_teacher": string }; Returns: Json
                           },
"ccp_coaching_threshold_history_fenced":
{ Args: { "p_session": Omit<Database["public"]['Tables']["teaching_sessions"]['Row'], Database["public"]['Tables']["teaching_sessions"]['ComputedFields']> }; Returns: boolean
                           },
"ccp_coaching_transfer_package_units":
{ Args: { "p_confirmed": boolean,"p_destination": string,"p_expected_destination": number,"p_expected_source": number,"p_quantity": number,"p_reason": string,"p_request": string,"p_source": string }; Returns: Json
                           },
"ccp_coaching_validate_agreement_version":
{ Args: { "p_teacher": string,"p_version": string }; Returns: undefined
                           },
"ccp_coaching_validate_credit_lots":
{ Args: { "p_package": string,"p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_validate_participant_decisions":
{ Args: { "p_session": string,"p_student": string,"p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_validate_period":
{ Args: { "p_end": string,"p_start": string,"p_teacher": string,"p_version": string }; Returns: undefined
                           },
"ccp_coaching_validate_period_liabilities":
{ Args: { "p_assessment": string,"p_teacher": string }; Returns: undefined
                           },
"ccp_coaching_validate_schedule_scope":
{ Args: { "p_group": string,"p_on": string,"p_student": string,"p_teacher": string,"p_workplace": string }; Returns: undefined
                           },
"ccp_coaching_void_invoice_document":
{ Args: { "p_confirmed": boolean,"p_expected_revision": number,"p_invoice": string,"p_request": string }; Returns: Json
                           },
"ccp_completed_archived_recovery_calendar":
{ Args: { "p_workplace_id": string }; Returns: Json
                           },
"ccp_currency_exponent":
{ Args: { "p_currency": string }; Returns: number
                           },
"ccp_custom_rating_record":
{ Args: { "p_confirmed": boolean,"p_observation": string,"p_observed_on": string,"p_rating": number,"p_request": string,"p_source": string,"p_student": string }; Returns: Json
                           },
"ccp_custom_rating_source_create":
{ Args: { "p_confirmed": boolean,"p_name": string,"p_request": string,"p_source": string,"p_student": string }; Returns: Json
                           },
"ccp_effective_capability":
{ Args: { "p_at"?: string,"p_capability_key": string,"p_teacher": string }; Returns: Json
                           },
"ccp_entitlement_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ccp_finance_enrollment_period_lock":
{ Args: { "p_effective_from": string,"p_effective_to": string,"p_student_id": string,"p_teacher_id": string,"p_workplace_id": string }; Returns: boolean
                           },
"ccp_historical_attendance_commit":
{ Args: { "p_preview_digest": string,"p_request_id": string,"p_rows": Json,"p_school_year_end": string,"p_school_year_start": string,"p_source_sha256": string,"p_timezone": string }; Returns: Json
                           },
"ccp_historical_attendance_replay":
{ Args: { "p_preview_digest": string,"p_request_id": string,"p_rows": Json,"p_school_year_end": string,"p_school_year_start": string,"p_source_sha256": string,"p_timezone": string }; Returns: Json
                           },
"ccp_historical_attendance_summary":
{ Args: { "p_student_id"?: string,"p_workplace_id"?: string }; Returns: Json
                           },
"ccp_lesson_draft_matches":
{ Args: { "expected": string,"p": Json,"s": string,"t": string }; Returns: boolean
                           },
"ccp_lesson_draft_read":
{ Args: { "p_confirmed_private": boolean,"p_session": string }; Returns: Json
                           },
"ccp_lesson_draft_shape":
{ Args: { "p": Json }; Returns: boolean
                           },
"ccp_lesson_draft_write":
{ Args: { "p_confirmed": boolean,"p_expected_revision": number,"p_payload": Json,"p_request": string,"p_session": string,"p_source_updated_at": string }; Returns: Json
                           },
"ccp_lesson_handover_ack":
{ Args: { "p_confirmed": boolean,"p_request": string,"p_revision": number,"p_scope": string,"p_source": string,"p_target": string,"p_target_updated_at": string }; Returns: Json
                           },
"ccp_lesson_handover_matches":
{ Args: { "h": Omit<Database["public"]['Tables']["lesson_handover_revisions"]['Row'], Database["public"]['Tables']["lesson_handover_revisions"]['ComputedFields']>,"s": Omit<Database["public"]['Tables']["teaching_sessions"]['Row'], Database["public"]['Tables']["teaching_sessions"]['ComputedFields']> }; Returns: boolean
                           },
"ccp_lesson_handover_read":
{ Args: { "p_confirmed_private": boolean,"p_direction": string,"p_session": string }; Returns: Json
                           },
"ccp_lesson_handover_save":
{ Args: { "p_body": string,"p_confirmed": boolean,"p_expected_revision": number,"p_request": string,"p_source": string,"p_source_updated_at": string,"p_student": string }; Returns: Json
                           },
"ccp_lesson_handover_summary":
{ Args: { "p_session": string }; Returns: Json
                           },
"ccp_lesson_handover_target":
{ Args: { "h": Omit<Database["public"]['Tables']["lesson_handover_revisions"]['Row'], Database["public"]['Tables']["lesson_handover_revisions"]['ComputedFields']> }; Returns: {
              "acknowledged": boolean,"target_id": string
            }[]
                           },
"ccp_lichess_import_commit":
{ Args: { "p_confirmed": boolean,"p_review_id": string }; Returns: Json
                           },
"ccp_lichess_import_stage":
{ Args: { "p_chapters": Json,"p_connection_digest": string,"p_destination": string,"p_new_folder": string,"p_study": string,"p_teacher": string }; Returns: Json
                           },
"ccp_lichess_snapshot_read":
{ Args: { "p_content_revision": number,"p_material": string,"p_teacher": string }; Returns: Json
                           },
"ccp_manual_online_rating_binding":
{ Args: { "p_provider": string,"p_student_id": string,"p_teacher_id": string }; Returns: Json
                           },
"ccp_manual_online_rating_commit":
{ Args: { "p_epoch": string,"p_fetched_at": string,"p_handle": string,"p_observations": Json,"p_preview_digest": string,"p_provider": string,"p_request_id": string,"p_student_id": string,"p_teacher_id": string }; Returns: Json
                           },
"ccp_material_catalog_create":
{ Args: { "p_description": string,"p_details": Json,"p_kind": string,"p_request_id": string,"p_source_url": string,"p_title": string }; Returns: Json
                           },
"ccp_material_catalog_update":
{ Args: { "p_description": string,"p_details": Json,"p_expected_revision": number,"p_kind": string,"p_material_id": string,"p_request_id": string,"p_source_url": string,"p_title": string }; Returns: Json
                           },
"ccp_material_library_classification_suggest":
{ Args: { "p_context": string,"p_limit": number,"p_material_ids": (string)[] }; Returns: Json
                           },
"ccp_material_library_collection_archive_commit":
{ Args: { "p_confirmed": boolean,"p_expected_revision": number,"p_id": string,"p_replay_only"?: boolean,"p_request_id": string,"p_review_proof": string }; Returns: Json
                           },
"ccp_material_library_collection_archive_preview":
{ Args: { "p_expected_revision": number,"p_id": string }; Returns: Json
                           },
"ccp_material_library_collection_create":
{ Args: { "p_before_id"?: string,"p_description"?: string,"p_expected_revision": number,"p_name": string,"p_parent_id": string,"p_request_id": string }; Returns: Json
                           },
"ccp_material_library_collection_get":
{ Args: { "p_id": string }; Returns: Json
                           },
"ccp_material_library_collection_move_commit":
{ Args: { "p_before_id": string,"p_confirmed": boolean,"p_expected_revision": number,"p_id": string,"p_parent_id": string,"p_replay_only"?: boolean,"p_request_id": string,"p_review_proof": string }; Returns: Json
                           },
"ccp_material_library_collection_move_preview":
{ Args: { "p_before_id": string,"p_expected_revision": number,"p_id": string,"p_parent_id": string }; Returns: Json
                           },
"ccp_material_library_collection_rename":
{ Args: { "p_description"?: string,"p_expected_revision": number,"p_id": string,"p_name"?: string,"p_request_id": string }; Returns: Json
                           },
"ccp_material_library_collection_resolve":
{ Args: { "p_id": string,"p_include_archived": boolean,"p_limit": number,"p_name": string,"p_offset": number,"p_path": (string)[] }; Returns: Json
                           },
"ccp_material_library_collection_restore_commit":
{ Args: { "p_confirmed": boolean,"p_descendant_renames"?: Json,"p_expected_revision": number,"p_id": string,"p_parent_id": string,"p_replay_only"?: boolean,"p_request_id": string,"p_review_proof": string,"p_root_name": string }; Returns: Json
                           },
"ccp_material_library_collection_restore_preview":
{ Args: { "p_descendant_renames"?: Json,"p_expected_revision": number,"p_id": string,"p_parent_id": string,"p_root_name": string }; Returns: Json
                           },
"ccp_material_library_collections_list":
{ Args: { "p_filter_parent": boolean,"p_include_archived": boolean,"p_limit": number,"p_offset": number,"p_parent_id": string,"p_query": string }; Returns: Json
                           },
"ccp_material_library_export_page":
{ Args: { "p_confirmed": boolean,"p_limit": number,"p_offset": number }; Returns: Json
                           },
"ccp_material_library_import_commit":
{ Args: { "p_collection_mappings": Json,"p_confirmed": boolean,"p_expected_revision": number,"p_material_mappings": Json,"p_replay_only"?: boolean,"p_request_id": string,"p_review_proof": string,"p_rows": Json }; Returns: Json
                           },
"ccp_material_library_import_preview":
{ Args: { "p_collection_mappings": Json,"p_expected_revision": number,"p_material_mappings": Json,"p_rows": Json }; Returns: Json
                           },
"ccp_material_library_materials_list":
{ Args: { "p_archive": string,"p_collection_id": string,"p_descendants": boolean,"p_include_archived_collection": boolean,"p_kind": string,"p_limit": number,"p_offset": number,"p_query": string,"p_view": string }; Returns: Json
                           },
"ccp_material_library_membership_add":
{ Args: { "p_collection_id": string,"p_expected_revision": number,"p_material_id": string,"p_request_id": string }; Returns: Json
                           },
"ccp_material_library_membership_remove":
{ Args: { "p_collection_id": string,"p_confirmed": boolean,"p_expected_revision": number,"p_material_id": string,"p_request_id": string }; Returns: Json
                           },
"ccp_material_library_memberships_list":
{ Args: { "p_include_archived": boolean,"p_limit": number,"p_material_id": string,"p_offset": number }; Returns: Json
                           },
"ccp_material_library_restructure_commit":
{ Args: { "p_changes": Json,"p_confirmed": boolean,"p_expected_revision": number,"p_replay_only"?: boolean,"p_request_id": string,"p_review_proof": string }; Returns: Json
                           },
"ccp_material_library_restructure_preview":
{ Args: { "p_changes": Json,"p_expected_revision": number }; Returns: Json
                           },
"ccp_material_library_template_apply":
{ Args: { "p_confirmed": boolean,"p_expected_revision": number,"p_locale": string,"p_nodes": Json,"p_parent_id": string,"p_replay_only"?: boolean,"p_request_id": string,"p_review_proof": string,"p_template_id": string,"p_template_version": number }; Returns: Json
                           },
"ccp_material_library_template_preview":
{ Args: { "p_expected_revision": number,"p_locale": string,"p_nodes": Json,"p_parent_id": string,"p_template_id": string,"p_template_version": number }; Returns: Json
                           },
"ccp_material_lifecycle_change":
{ Args: { "p_action": string,"p_expected_revision": number,"p_material_id": string,"p_request_id": string }; Returns: Json
                           },
"ccp_material_relation_change":
{ Args: { "p_action": string,"p_expected_revision": number,"p_from_material_id": string,"p_relation_type": string,"p_request_id": string,"p_to_material_id": string }; Returns: Json
                           },
"ccp_online_rating_budget_acquire":
{ Args: { "p_provider": string }; Returns: Json
                           },
"ccp_online_rating_budget_finish":
{ Args: { "p_outcome": string,"p_provider": string,"p_retry_at": string,"p_token": string }; Returns: Json
                           },
"ccp_online_rating_consent_apply":
{ Args: { "p_enable": boolean,"p_expected_revision": number,"p_provider": string,"p_request_id": string,"p_student_epoch": string,"p_student_id": string,"p_teacher_id": string,"p_username": string }; Returns: Json
                           },
"ccp_online_rating_enqueue_due":
{ Args: { "p_limit": number,"p_provider": string }; Returns: Json
                           },
"ccp_outbox_ack":
{ Args: { "p_claim_token": string,"p_failure_code"?: string,"p_id": string,"p_outcome": string,"p_provider_receipt"?: string }; Returns: Json
                           },
"ccp_outbox_claim":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"ccp_portal_sealed_learner_reports":
{ Args: { "p_secret": string }; Returns: Json
                           },
"ccp_private_report_lifecycle_commit":
{ Args: { "p_confirm": boolean,"p_publication": string,"p_replacement": string,"p_request": string,"p_review_digest": string }; Returns: Json
                           },
"ccp_private_report_lifecycle_review":
{ Args: { "p_publication": string,"p_replacement": string }; Returns: Json
                           },
"ccp_private_report_lifecycle_review_internal":
{ Args: { "p_publication": string,"p_replacement": string,"p_teacher": string }; Returns: Json
                           },
"ccp_private_report_review":
{ Args: { "p_from": string,"p_locale": string,"p_student": string,"p_to": string,"p_workplace": string }; Returns: Json
                           },
"ccp_private_report_review_internal":
{ Args: { "p_from": string,"p_locale": string,"p_student": string,"p_teacher": string,"p_to": string,"p_workplace": string }; Returns: Json
                           },
"ccp_private_report_seal":
{ Args: { "p_confirmed": boolean,"p_from": string,"p_locale": string,"p_request_id": string,"p_review_digest": string,"p_student": string,"p_to": string,"p_workplace": string }; Returns: Json
                           },
"ccp_private_report_snapshot_get":
{ Args: { "p_publication": string }; Returns: Json
                           },
"ccp_puzzle_series_claim":
{ Args: { "p_request_id": string,"p_suffix": number }; Returns: Json
                           },
"ccp_rating_refresh_admit":
{ Args: { "p_attempt": number,"p_handle_revision": number,"p_input_digest": string,"p_job_id": string,"p_lease_token": string,"p_lease_until": string,"p_provider": string,"p_source_username": string,"p_student_id": string,"p_teacher_id": string,"p_trigger_kind": string }; Returns: boolean
                           },
"ccp_rating_refresh_claim":
{ Args: { "p_job_id": string,"p_teacher_id": string }; Returns: Json
                           },
"ccp_rating_refresh_finalize":
{ Args: { "p_attempt": number,"p_error_code": string,"p_evidence_digest": string,"p_fetched_at": string,"p_input_digest": string,"p_job_id": string,"p_lease_token": string,"p_observations": Json,"p_outcome": string,"p_teacher_id": string }; Returns: Json
                           },
"ccp_reconcile_entitlement_counts":
{ Args: { "p_teacher": string }; Returns: Json
                           },
"ccp_report_audience_approve":
{ Args: { "p_confirm": boolean,"p_grant": string,"p_report": string,"p_request": string,"p_review_digest": string }; Returns: Json
                           },
"ccp_report_audience_review":
{ Args: { "p_grant": string,"p_report": string }; Returns: Json
                           },
"ccp_report_audience_review_internal":
{ Args: { "p_grant": string,"p_now": string,"p_report": string,"p_teacher": string }; Returns: Json
                           },
"ccp_report_audience_withdraw":
{ Args: { "p_approval": string,"p_confirm": boolean,"p_grant": string,"p_report": string }; Returns: Json
                           },
"ccp_report_grant_binding":
{ Args: { "g": Omit<Database["public"]['Tables']["portal_access_grants"]['Row'], Database["public"]['Tables']["portal_access_grants"]['ComputedFields']> }; Returns: string
                           },
"ccp_report_grant_current":
{ Args: { "g": Omit<Database["public"]['Tables']["portal_access_grants"]['Row'], Database["public"]['Tables']["portal_access_grants"]['ComputedFields']>,"p_now": string }; Returns: boolean
                           },
"ccp_restore_canonical_chess_rows":
{ Args: { "p_tables": Json }; Returns: Json
                           },
"ccp_scoped_portal_cancel":
{ Args: { "p_cancel_reason": string,"p_grant_secret": string,"p_session_id": string,"p_student_id": string }; Returns: Json
                           },
"ccp_scoped_portal_rsvp":
{ Args: { "p_event_id": string,"p_grant_secret": string,"p_note": string,"p_party_size": number,"p_status": string }; Returns: Json
                           },
"ccp_session_chapter_evidence_commit":
{ Args: { "p_chapter_id": string,"p_expected_roster_hash": string,"p_expected_verified_at": string,"p_note": string,"p_request_id": string,"p_session_id": string,"p_stage": string,"p_study_id": string }; Returns: Json
                           },
"ccp_skill_assessments_record":
{ Args: { "p_assessed_on": string,"p_ratings": Json,"p_request_id": string,"p_student_id": string }; Returns: Json
                           },
"ccp_skill_dimension_create":
{ Args: { "p_name": string,"p_request_id": string }; Returns: Json
                           },
"ccp_spreadsheet_import_name":
{ Args: { "p_value": string }; Returns: string
                           },
"ccp_spreadsheet_import_target_ids":
{ Args: { "p_row": Json }; Returns: (string)[]
                           },
"ccp_student_bulk_lifecycle":
{ Args: { "p_request_id": string,"p_rows": Json }; Returns: Json
                           },
"ccp_student_bulk_lifecycle_replay":
{ Args: { "p_request_id": string,"p_rows": Json }; Returns: Json
                           },
"ccp_student_create_full":
{ Args: { "p_adult_self": boolean,"p_archived"?: boolean,"p_birthdate": string,"p_contact_email": string,"p_contact_name": string,"p_contact_phone": string,"p_level": string,"p_name": string,"p_request_id"?: string,"p_teacher_notes": string }; Returns: Json
                           },
"ccp_student_journal_read":
{ Args: { "p_before_note": string,"p_before_revision": number,"p_confirmed_private": boolean,"p_limit": number,"p_note": string,"p_student": string }; Returns: Json
                           },
"ccp_student_journal_revision_count":
{ Args: { "p_student": string }; Returns: number
                           },
"ccp_student_journal_write":
{ Args: { "p_confirmed": boolean,"p_expected_revision": number,"p_note": string,"p_private_body": string,"p_request": string,"p_student": string }; Returns: Json
                           },
"ccp_student_lifecycle_commit":
{ Args: { "p_confirmed": boolean,"p_expected_updated_at": string,"p_mode": string,"p_reason": string,"p_request_id": string,"p_selected_workplaces": (string)[],"p_student_id": string }; Returns: Json
                           },
"ccp_student_lifecycle_preview":
{ Args: { "p_student_id": string }; Returns: Json
                           },
"ccp_student_strength_summary":
{ Args: { "p_student_ids": (string)[] }; Returns: Json
                           },
"ccp_student_training_plan_commit":
{ Args: { "p_expected_revision": number,"p_goals": Json,"p_plan_id": string,"p_request_id": string,"p_status": string,"p_student_id": string,"p_summary": string,"p_title": string }; Returns: Json
                           },
"ccp_successor_assert_recovery_inventory":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"ccp_successor_backup_insert_table":
{ Args: { "p_rows": Json,"p_table": string }; Returns: number
                           },
"ccp_successor_backup_row_check":
{ Args: { "p_owner": string,"p_rows": Json,"p_table": string,"p_tables": Json }; Returns: undefined
                           },
"ccp_successor_backup_tables":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"ccp_successor_check_parent_scope":
{ Args: { "p_owner": string }; Returns: undefined
                           },
"ccp_successor_delete_owner_rows":
{ Args: { "p_owner": string,"p_table": string }; Returns: number
                           },
"ccp_successor_erasure_tables":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"ccp_successor_recovery_active":
{ Args: { "p_operation": string,"p_owner": string }; Returns: boolean
                           },
"ccp_successor_recovery_order":
{ Args: { "p_delete": boolean,"p_tables": (string)[] }; Returns: (string)[]
                           },
"ccp_successor_teacher_backup_export":
{ Args: { "p_owner": string }; Returns: Json
                           },
"ccp_successor_teacher_backup_restore":
{ Args: { "p_backup": Json,"p_digest": string,"p_owner": string }; Returns: Json
                           },
"ccp_teacher_account_erase":
{ Args: { "p_owner": string,"p_request_id": string }; Returns: Json
                           },
"ccp_teacher_account_erasure_request":
{ Args: { "p_confirmation": string,"p_confirmed": boolean,"p_request_id": string }; Returns: Json
                           },
"ccp_teacher_event_save":
{ Args: { "p_event_id": string,"p_fields": Json,"p_repertoire": Json,"p_student_ids": (string)[] }; Returns: Json
                           },
"ccp_teacher_event_save_replay":
{ Args: { "p_event_id": string,"p_fields": Json,"p_repertoire": Json,"p_request_id"?: string,"p_student_ids": (string)[] }; Returns: Json
                           },
"ccp_teacher_lesson_chapter_commit":
{ Args: { "p_chapter_id": string,"p_duration_minutes": number,"p_expected_roster_hash": string,"p_expected_verified_at": string,"p_lesson_note": string,"p_material_request_id": string,"p_note": string,"p_session_request_id": string,"p_starts_at": string,"p_student_ids": (string)[],"p_study_id": string,"p_title": string,"p_workplace_id": string }; Returns: Json
                           },
"ccp_teacher_lesson_material_use_commit":
{ Args: { "p_expected_updated_at": string,"p_material_id": string,"p_new_material": Json,"p_occurred_on": string,"p_request_id": string,"p_session_id": string,"p_student_evidence": Json }; Returns: Json
                           },
"ccp_teacher_spreadsheet_commit":
{ Args: { "p_idempotency_key": string,"p_rows": Json }; Returns: Json
                           },
"ccp_teacher_spreadsheet_review":
{ Args: { "p_rows": Json }; Returns: Json
                           },
"ccp_teacher_study_index_replace":
{ Args: { "p_chapters": Json,"p_study_id": string,"p_teacher_id": string }; Returns: Json
                           },
"ccp_teacher_study_preference_set":
{ Args: { "p_expected_revision": number,"p_purpose": string,"p_request_id": string,"p_scope": string,"p_scope_id": string,"p_study_id": string }; Returns: Json
                           },
"ccp_workplace_enrollment_end_commit":
{ Args: { "p_confirmed": boolean,"p_expected_revision": number,"p_group_reviews"?: Json,"p_reason": string,"p_request_id": string,"p_student_id": string,"p_workplace_id": string }; Returns: Json
                           },
"ccp_workplace_enrollment_end_preview":
{ Args: { "p_student_id": string,"p_workplace_id": string }; Returns: Json
                           }
          }
          Enums: {
            "coaching_agreement_model": "coach_compensation"|"per_lesson"|"prepaid"|"monthly"|"term"|"waived"|"custom_fixed"|"unpaid","coaching_agreement_role": "coach_earning"|"participant_charge","coaching_component_eligibility": "all_qualifying"|"teacher_selected"|"after_period_minutes"|"after_period_sessions","coaching_component_kind": "hourly"|"per_session"|"per_student"|"fixed_period"|"fixed_course"|"revenue_share"|"travel_fee","coaching_component_role": "standalone"|"base"|"extra","coaching_context_source": "occurrence"|"series"|"group"|"student_workplace"|"student"|"workplace"|"unspecified","coaching_credit_duration_basis": "instructor_actual"|"participant_actual"|"contracted_duration","coaching_credit_rounding": "exact"|"round_up","coaching_credit_scope": "any"|"private"|"group","coaching_credit_unit": "lesson_count"|"group_seat"|"duration_block"|"monetary_minor_unit","coaching_default_resolution": "inherit"|"specified"|"unspecified","coaching_delivery_mode": "in_person"|"video"|"telephone"|"hybrid"|"other"|"unspecified","coaching_hourly_basis": "instructor_actual"|"participant_actual"|"contracted_duration","coaching_location_kind": "physical_venue"|"student_home"|"coach_home"|"online"|"telephone"|"other"|"unspecified","coaching_obligation_kind": "coach_earning"|"participant_charge"|"period_compensation"|"participant_period"|"package_purchase"|"adjustment","coaching_observation_origin": "unknown"|"teacher_observed"|"teacher_confirmed_planned"|"restored_unverified"|"contact_reported","coaching_participation_mode": "in_person"|"video"|"telephone"|"other"|"mixed"|"unknown","coaching_payer_mode": "assignment"|"coach_counterparty"|"exact"|"collective"|"none","coaching_payment_method": "cash"|"bank_transfer"|"card"|"wallet"|"other","coaching_period_cadence": "calendar_month"|"contract_period","coaching_revenue_basis": "allocated_native_receipts"|"verified_external_total","coaching_settlement_kind": "charge"|"split_charge"|"prepaid"|"prepaid_residual"|"prepaid_split_residual"|"included_period"|"included_period_addon"|"included_period_split_addon"|"waived"|"not_billable","rsvp_status": "pending"|"yes"|"no"|"maybe"
          }
          CompositeTypes: {
            "coaching_context_candidate": {
                        "location": Database["public"]['CompositeTypes']["coaching_location"] | null,"duration_resolution": Database["public"]['Enums']["coaching_default_resolution"] | null,"duration_minutes": number | null,"source_kind": Database["public"]['Enums']["coaching_context_source"] | null,"source_id": string | null,"source_revision": number | null
                      },"coaching_location": {
                        "kind": Database["public"]['Enums']["coaching_location_kind"] | null,"delivery_mode": Database["public"]['Enums']["coaching_delivery_mode"] | null,"label": string | null,"address": string | null,"remote_platform": string | null,"meeting_url": string | null
                      }
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "coaching_agreement_model": ["coach_compensation", "per_lesson", "prepaid", "monthly", "term", "waived", "custom_fixed", "unpaid"],"coaching_agreement_role": ["coach_earning", "participant_charge"],"coaching_component_eligibility": ["all_qualifying", "teacher_selected", "after_period_minutes", "after_period_sessions"],"coaching_component_kind": ["hourly", "per_session", "per_student", "fixed_period", "fixed_course", "revenue_share", "travel_fee"],"coaching_component_role": ["standalone", "base", "extra"],"coaching_context_source": ["occurrence", "series", "group", "student_workplace", "student", "workplace", "unspecified"],"coaching_credit_duration_basis": ["instructor_actual", "participant_actual", "contracted_duration"],"coaching_credit_rounding": ["exact", "round_up"],"coaching_credit_scope": ["any", "private", "group"],"coaching_credit_unit": ["lesson_count", "group_seat", "duration_block", "monetary_minor_unit"],"coaching_default_resolution": ["inherit", "specified", "unspecified"],"coaching_delivery_mode": ["in_person", "video", "telephone", "hybrid", "other", "unspecified"],"coaching_hourly_basis": ["instructor_actual", "participant_actual", "contracted_duration"],"coaching_location_kind": ["physical_venue", "student_home", "coach_home", "online", "telephone", "other", "unspecified"],"coaching_obligation_kind": ["coach_earning", "participant_charge", "period_compensation", "participant_period", "package_purchase", "adjustment"],"coaching_observation_origin": ["unknown", "teacher_observed", "teacher_confirmed_planned", "restored_unverified", "contact_reported"],"coaching_participation_mode": ["in_person", "video", "telephone", "other", "mixed", "unknown"],"coaching_payer_mode": ["assignment", "coach_counterparty", "exact", "collective", "none"],"coaching_payment_method": ["cash", "bank_transfer", "card", "wallet", "other"],"coaching_period_cadence": ["calendar_month", "contract_period"],"coaching_revenue_basis": ["allocated_native_receipts", "verified_external_total"],"coaching_settlement_kind": ["charge", "split_charge", "prepaid", "prepaid_residual", "prepaid_split_residual", "included_period", "included_period_addon", "included_period_split_addon", "waived", "not_billable"],"rsvp_status": ["pending", "yes", "no", "maybe"]
          }
        }
} as const
