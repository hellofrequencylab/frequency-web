export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      achievements: {
        Row: {
          category: Database["public"]["Enums"]["achievement_category"]
          created_at: string
          criteria: Json
          description: string
          icon: string
          id: string
          is_secret: boolean
          name: string
          slug: string
          sort_order: number
          tier: Database["public"]["Enums"]["achievement_tier"]
          zaps_reward: number
        }
        Insert: {
          category: Database["public"]["Enums"]["achievement_category"]
          created_at?: string
          criteria?: Json
          description: string
          icon?: string
          id?: string
          is_secret?: boolean
          name: string
          slug: string
          sort_order?: number
          tier?: Database["public"]["Enums"]["achievement_tier"]
          zaps_reward?: number
        }
        Update: {
          category?: Database["public"]["Enums"]["achievement_category"]
          created_at?: string
          criteria?: Json
          description?: string
          icon?: string
          id?: string
          is_secret?: boolean
          name?: string
          slug?: string
          sort_order?: number
          tier?: Database["public"]["Enums"]["achievement_tier"]
          zaps_reward?: number
        }
        Relationships: []
      }
      admin_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          detail: Json
          id: string
          target_id: string | null
          target_type: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          detail?: Json
          id?: string
          target_id?: string | null
          target_type?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          detail?: Json
          id?: string
          target_id?: string | null
          target_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_actions: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          kind: string
          payload: Json
          rationale: string | null
          status: string
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          kind: string
          payload?: Json
          rationale?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          kind?: string
          payload?: Json
          rationale?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_actions_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_budget_reservations: {
        Row: {
          actual_usd: number | null
          budget_day: string
          created_at: string
          estimated_usd: number
          feature: string
          id: string
          model: string
          operation_id: string
          profile_id: string | null
          reason: string | null
          settled_at: string | null
          space_id: string | null
          state: string
        }
        Insert: {
          actual_usd?: number | null
          budget_day: string
          created_at?: string
          estimated_usd: number
          feature: string
          id: string
          model: string
          operation_id: string
          profile_id?: string | null
          reason?: string | null
          settled_at?: string | null
          space_id?: string | null
          state?: string
        }
        Update: {
          actual_usd?: number | null
          budget_day?: string
          created_at?: string
          estimated_usd?: number
          feature?: string
          id?: string
          model?: string
          operation_id?: string
          profile_id?: string | null
          reason?: string | null
          settled_at?: string | null
          space_id?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_budget_reservations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_budget_reservations_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_help_queries: {
        Row: {
          answered: boolean
          confidence: number
          created_at: string
          deflected: boolean
          id: string
          profile_id: string | null
          question: string
          top_category: string | null
          top_slug: string | null
        }
        Insert: {
          answered?: boolean
          confidence?: number
          created_at?: string
          deflected?: boolean
          id?: string
          profile_id?: string | null
          question: string
          top_category?: string | null
          top_slug?: string | null
        }
        Update: {
          answered?: boolean
          confidence?: number
          created_at?: string
          deflected?: boolean
          id?: string
          profile_id?: string | null
          question?: string
          top_category?: string | null
          top_slug?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_help_queries_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_member_context: {
        Row: {
          created_at: string
          facts: Json
          interaction_count: number
          last_summarized_at: string | null
          milestones: Json
          profile_id: string
          summary: string | null
          updated_at: string
          write_epoch: string | null
        }
        Insert: {
          created_at?: string
          facts?: Json
          interaction_count?: number
          last_summarized_at?: string | null
          milestones?: Json
          profile_id: string
          summary?: string | null
          updated_at?: string
          write_epoch?: string | null
        }
        Update: {
          created_at?: string
          facts?: Json
          interaction_count?: number
          last_summarized_at?: string | null
          milestones?: Json
          profile_id?: string
          summary?: string | null
          updated_at?: string
          write_epoch?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_member_context_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage: {
        Row: {
          cache_creation_input_tokens: number | null
          cache_read_input_tokens: number | null
          cost_usd: number
          created_at: string
          feature: string
          id: string
          input_tokens: number
          model: string
          output_tokens: number
          profile_id: string | null
          reservation_id: string | null
          space_id: string | null
        }
        Insert: {
          cache_creation_input_tokens?: number | null
          cache_read_input_tokens?: number | null
          cost_usd?: number
          created_at?: string
          feature: string
          id?: string
          input_tokens?: number
          model: string
          output_tokens?: number
          profile_id?: string | null
          reservation_id?: string | null
          space_id?: string | null
        }
        Update: {
          cache_creation_input_tokens?: number | null
          cache_read_input_tokens?: number | null
          cost_usd?: number
          created_at?: string
          feature?: string
          id?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          profile_id?: string | null
          reservation_id?: string | null
          space_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_usage_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "ai_budget_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_usage_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      airwaves_access_rules: {
        Row: {
          entitlement_key: string | null
          expires_at: string | null
          product_id: string | null
          recording_id: string
          tier_id: string | null
          valid_from: string
        }
        Insert: {
          entitlement_key?: string | null
          expires_at?: string | null
          product_id?: string | null
          recording_id: string
          tier_id?: string | null
          valid_from?: string
        }
        Update: {
          entitlement_key?: string | null
          expires_at?: string | null
          product_id?: string | null
          recording_id?: string
          tier_id?: string | null
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "airwaves_access_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "airwaves_access_rules_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: true
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "airwaves_access_rules_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_experiment_assignments: {
        Row: {
          assigned_at: string
          converted_at: string | null
          experiment_id: string
          exposed_at: string | null
          profile_id: string
          variant: string
        }
        Insert: {
          assigned_at?: string
          converted_at?: string | null
          experiment_id: string
          exposed_at?: string | null
          profile_id: string
          variant: string
        }
        Update: {
          assigned_at?: string
          converted_at?: string | null
          experiment_id?: string
          exposed_at?: string | null
          profile_id?: string
          variant?: string
        }
        Relationships: [
          {
            foreignKeyName: "analytics_experiment_assignments_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "analytics_experiments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_experiment_assignments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_experiments: {
        Row: {
          control_excluded: number
          conversion_days: number
          created_at: string
          created_by: string | null
          finished_at: string | null
          guardrails_reviewed_at: string | null
          id: string
          key: string
          minimum_days: number
          paused_at: string | null
          paused_for: string
          primary_event: string
          results_snapshot: Json | null
          results_snapshot_at: string | null
          run: number
          started_at: string | null
          status: string
          target_per_arm: number
          treatment_excluded: number
          treatment_percent: number
          updated_by: string | null
        }
        Insert: {
          control_excluded?: number
          conversion_days?: number
          created_at?: string
          created_by?: string | null
          finished_at?: string | null
          guardrails_reviewed_at?: string | null
          id?: string
          key: string
          minimum_days?: number
          paused_at?: string | null
          paused_for?: string
          primary_event: string
          results_snapshot?: Json | null
          results_snapshot_at?: string | null
          run?: number
          started_at?: string | null
          status?: string
          target_per_arm?: number
          treatment_excluded?: number
          treatment_percent?: number
          updated_by?: string | null
        }
        Update: {
          control_excluded?: number
          conversion_days?: number
          created_at?: string
          created_by?: string | null
          finished_at?: string | null
          guardrails_reviewed_at?: string | null
          id?: string
          key?: string
          minimum_days?: number
          paused_at?: string | null
          paused_for?: string
          primary_event?: string
          results_snapshot?: Json | null
          results_snapshot_at?: string | null
          run?: number
          started_at?: string | null
          status?: string
          target_per_arm?: number
          treatment_excluded?: number
          treatment_percent?: number
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_experiments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_experiments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_instances: {
        Row: {
          app_asset_id: string | null
          created_at: string
          created_by: string | null
          id: string
          manifest_key: string
          position: number
          slot: string
          space_id: string
          surface_ref: string
          surface_type: string
          updated_at: string
        }
        Insert: {
          app_asset_id?: string | null
          created_at?: string
          created_by?: string | null
          id: string
          manifest_key: string
          position?: number
          slot: string
          space_id: string
          surface_ref: string
          surface_type: string
          updated_at?: string
        }
        Update: {
          app_asset_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          manifest_key?: string
          position?: number
          slot?: string
          space_id?: string
          surface_ref?: string
          surface_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_instances_app_asset_id_fkey"
            columns: ["app_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_instances_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_instances_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      app_overrides: {
        Row: {
          app_id: string
          enabled: boolean
          min_role: string | null
          note: string | null
          position: number | null
          scope_key: string
          space_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          app_id: string
          enabled?: boolean
          min_role?: string | null
          note?: string | null
          position?: number | null
          scope_key: string
          space_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          app_id?: string
          enabled?: boolean
          min_role?: string | null
          note?: string | null
          position?: number | null
          scope_key?: string
          space_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "app_overrides_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_overrides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      area_permissions: {
        Row: {
          area_key: string
          min_role: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          area_key: string
          min_role: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          area_key?: string
          min_role?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "area_permissions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_rules: {
        Row: {
          action_config: Json
          action_type: string
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          name: string
          trigger_event: string
        }
        Insert: {
          action_config?: Json
          action_type?: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name: string
          trigger_event: string
        }
        Update: {
          action_config?: Json
          action_type?: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name?: string
          trigger_event?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      badge_requests: {
        Row: {
          card_id: string | null
          closed_at: string | null
          created_at: string
          id: string
          profile_id: string
          space_id: string
          status: string
        }
        Insert: {
          card_id?: string | null
          closed_at?: string | null
          created_at?: string
          id?: string
          profile_id: string
          space_id: string
          status?: string
        }
        Update: {
          card_id?: string | null
          closed_at?: string | null
          created_at?: string
          id?: string
          profile_id?: string
          space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "badge_requests_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "member_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "badge_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "badge_requests_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_audit_log: {
        Row: {
          action: string
          actor_profile_id: string | null
          created_at: string
          detail: Json
          id: string
          target_id: string | null
          target_type: string
        }
        Insert: {
          action: string
          actor_profile_id?: string | null
          created_at?: string
          detail?: Json
          id?: string
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          created_at?: string
          detail?: Json
          id?: string
          target_id?: string | null
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_audit_log_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_host_prompts: {
        Row: {
          dismissed_at: string | null
          first_seen_at: string
          id: string
          kind: string
          last_seen_at: string
          profile_id: string
          seen_count: number
        }
        Insert: {
          dismissed_at?: string | null
          first_seen_at?: string
          id?: string
          kind: string
          last_seen_at?: string
          profile_id: string
          seen_count?: number
        }
        Update: {
          dismissed_at?: string | null
          first_seen_at?: string
          id?: string
          kind?: string
          last_seen_at?: string
          profile_id?: string
          seen_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "beta_host_prompts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      blocked_users: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
          id: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
          id?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocked_users_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocked_users_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_vacancy_alerts: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          profile_id: string
          service_id: string
          space_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          profile_id: string
          service_id: string
          space_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          profile_id?: string
          service_id?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_vacancy_alerts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_vacancy_alerts_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "space_service_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_vacancy_alerts_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_visit_reversals: {
        Row: {
          booking_id: string
          detached_at: string
          event_id: string
          source: string
        }
        Insert: {
          booking_id: string
          detached_at?: string
          event_id: string
          source: string
        }
        Update: {
          booking_id?: string
          detached_at?: string
          event_id?: string
          source?: string
        }
        Relationships: []
      }
      build_access_grants: {
        Row: {
          granted_at: string
          granted_by: string | null
          granted_via: string
          id: string
          profile_id: string
          scope: string
          target: string
        }
        Insert: {
          granted_at?: string
          granted_by?: string | null
          granted_via?: string
          id?: string
          profile_id: string
          scope: string
          target: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          granted_via?: string
          id?: string
          profile_id?: string
          scope?: string
          target?: string
        }
        Relationships: [
          {
            foreignKeyName: "build_access_grants_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "build_access_grants_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      build_categories: {
        Row: {
          created_at: string
          invite_token: string
          slug: string
          sort: number
          summary: string | null
          title: string
        }
        Insert: {
          created_at?: string
          invite_token?: string
          slug: string
          sort?: number
          summary?: string | null
          title: string
        }
        Update: {
          created_at?: string
          invite_token?: string
          slug?: string
          sort?: number
          summary?: string | null
          title?: string
        }
        Relationships: []
      }
      build_items: {
        Row: {
          category_slug: string
          created_at: string
          href: string
          image: string | null
          image_alt: string | null
          invite_token: string
          kicker: string | null
          kind: string
          slug: string
          sort: number
          summary: string | null
          title: string
        }
        Insert: {
          category_slug: string
          created_at?: string
          href: string
          image?: string | null
          image_alt?: string | null
          invite_token?: string
          kicker?: string | null
          kind?: string
          slug: string
          sort?: number
          summary?: string | null
          title: string
        }
        Update: {
          category_slug?: string
          created_at?: string
          href?: string
          image?: string | null
          image_alt?: string | null
          invite_token?: string
          kicker?: string | null
          kind?: string
          slug?: string
          sort?: number
          summary?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "build_items_category_slug_fkey"
            columns: ["category_slug"]
            isOneToOne: false
            referencedRelation: "build_categories"
            referencedColumns: ["slug"]
          },
        ]
      }
      build_roles: {
        Row: {
          all_access: boolean
          category_slugs: string[]
          created_at: string
          invite_token: string
          item_slugs: string[]
          slug: string
          summary: string | null
          title: string
        }
        Insert: {
          all_access?: boolean
          category_slugs?: string[]
          created_at?: string
          invite_token?: string
          item_slugs?: string[]
          slug: string
          summary?: string | null
          title: string
        }
        Update: {
          all_access?: boolean
          category_slugs?: string[]
          created_at?: string
          invite_token?: string
          item_slugs?: string[]
          slug?: string
          summary?: string | null
          title?: string
        }
        Relationships: []
      }
      business_intake: {
        Row: {
          applied_at: string | null
          budget_spent: number
          created_at: string
          created_by: string
          draft: Json
          error: string | null
          id: string
          inputs: Json
          ledger: Json
          mode: string
          raw_sources: Json
          status: string
          target_space_id: string | null
          updated_at: string
        }
        Insert: {
          applied_at?: string | null
          budget_spent?: number
          created_at?: string
          created_by: string
          draft?: Json
          error?: string | null
          id?: string
          inputs?: Json
          ledger?: Json
          mode?: string
          raw_sources?: Json
          status?: string
          target_space_id?: string | null
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          budget_spent?: number
          created_at?: string
          created_by?: string
          draft?: Json
          error?: string | null
          id?: string
          inputs?: Json
          ledger?: Json
          mode?: string
          raw_sources?: Json
          status?: string
          target_space_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_intake_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_intake_target_space_id_fkey"
            columns: ["target_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          audience_filter: Json | null
          block_json: Json | null
          body: string
          compiled_html: string | null
          created_at: string
          created_by: string | null
          from_address: string | null
          from_name: string | null
          id: string
          look: string
          phase_id: string | null
          preheader: string | null
          recipient_count: number
          reply_mode: string
          scheduled_for: string | null
          segment: string
          send_error: string | null
          sending_started_at: string | null
          sent_at: string | null
          space_id: string | null
          status: string
          subject: string
          test_sent_at: string | null
          topic: string
        }
        Insert: {
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          audience_filter?: Json | null
          block_json?: Json | null
          body: string
          compiled_html?: string | null
          created_at?: string
          created_by?: string | null
          from_address?: string | null
          from_name?: string | null
          id?: string
          look?: string
          phase_id?: string | null
          preheader?: string | null
          recipient_count?: number
          reply_mode?: string
          scheduled_for?: string | null
          segment?: string
          send_error?: string | null
          sending_started_at?: string | null
          sent_at?: string | null
          space_id?: string | null
          status?: string
          subject: string
          test_sent_at?: string | null
          topic?: string
        }
        Update: {
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          audience_filter?: Json | null
          block_json?: Json | null
          body?: string
          compiled_html?: string | null
          created_at?: string
          created_by?: string | null
          from_address?: string | null
          from_name?: string | null
          id?: string
          look?: string
          phase_id?: string | null
          preheader?: string | null
          recipient_count?: number
          reply_mode?: string
          scheduled_for?: string | null
          segment?: string
          send_error?: string | null
          sending_started_at?: string | null
          sent_at?: string | null
          space_id?: string | null
          status?: string
          subject?: string
          test_sent_at?: string | null
          topic?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      capability_permissions: {
        Row: {
          access: string
          domain: string
          role: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          access: string
          domain: string
          role: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          access?: string
          domain?: string
          role?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "capability_permissions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      captures: {
        Row: {
          actor_profile_id: string
          captured_at: string
          engagement_event_id: string | null
          id: string
          location: unknown
          node_id: string
          space_id: string | null
          verified: boolean
        }
        Insert: {
          actor_profile_id: string
          captured_at?: string
          engagement_event_id?: string | null
          id?: string
          location?: unknown
          node_id: string
          space_id?: string | null
          verified?: boolean
        }
        Update: {
          actor_profile_id?: string
          captured_at?: string
          engagement_event_id?: string | null
          id?: string
          location?: unknown
          node_id?: string
          space_id?: string | null
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "captures_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "captures_engagement_event_id_fkey"
            columns: ["engagement_event_id"]
            isOneToOne: false
            referencedRelation: "engagement_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "captures_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "captures_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      card_faces: {
        Row: {
          cardholder_perk: string | null
          id: string
          link_url: string | null
          mode: string
          paused: boolean
          profile_id: string | null
          show_email: boolean
          show_links: boolean
          show_phone: boolean
          space_id: string | null
          swap_back: boolean
          updated_at: string
        }
        Insert: {
          cardholder_perk?: string | null
          id?: string
          link_url?: string | null
          mode?: string
          paused?: boolean
          profile_id?: string | null
          show_email?: boolean
          show_links?: boolean
          show_phone?: boolean
          space_id?: string | null
          swap_back?: boolean
          updated_at?: string
        }
        Update: {
          cardholder_perk?: string | null
          id?: string
          link_url?: string | null
          mode?: string
          paused?: boolean
          profile_id?: string | null
          show_email?: boolean
          show_links?: boolean
          show_phone?: boolean
          space_id?: string | null
          swap_back?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_faces_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_faces_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      card_taps: {
        Row: {
          card_id: string | null
          created_at: string
          id: string
          kind: string
          owner_profile_id: string | null
          owner_space_id: string | null
          tapper_profile_id: string | null
        }
        Insert: {
          card_id?: string | null
          created_at?: string
          id?: string
          kind: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          tapper_profile_id?: string | null
        }
        Update: {
          card_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          tapper_profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "card_taps_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "member_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_taps_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_taps_owner_space_id_fkey"
            columns: ["owner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_taps_tapper_profile_id_fkey"
            columns: ["tapper_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      challenge_progress: {
        Row: {
          challenge_id: string
          completed_at: string | null
          created_at: string
          current: number
          id: string
          profile_id: string
        }
        Insert: {
          challenge_id: string
          completed_at?: string | null
          created_at?: string
          current?: number
          id?: string
          profile_id: string
        }
        Update: {
          challenge_id?: string
          completed_at?: string | null
          created_at?: string
          current?: number
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "challenge_progress_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "season_challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenge_progress_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      challenge_qr_codes: {
        Row: {
          challenge_id: string
          created_at: string
          id: string
          qr_code_id: string
        }
        Insert: {
          challenge_id: string
          created_at?: string
          id?: string
          qr_code_id: string
        }
        Update: {
          challenge_id?: string
          created_at?: string
          id?: string
          qr_code_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "challenge_qr_codes_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "season_challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenge_qr_codes_qr_code_id_fkey"
            columns: ["qr_code_id"]
            isOneToOne: false
            referencedRelation: "qr_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      circle_challenge_adoptions: {
        Row: {
          adopted_by: string | null
          challenge_id: string
          circle_id: string
          created_at: string
          id: string
        }
        Insert: {
          adopted_by?: string | null
          challenge_id: string
          circle_id: string
          created_at?: string
          id?: string
        }
        Update: {
          adopted_by?: string | null
          challenge_id?: string
          circle_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "circle_challenge_adoptions_adopted_by_fkey"
            columns: ["adopted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_challenge_adoptions_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "season_challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_challenge_adoptions_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
        ]
      }
      circle_channels: {
        Row: {
          circle_id: string
          created_at: string
          position: number
          topical_channel_id: string
        }
        Insert: {
          circle_id: string
          created_at?: string
          position: number
          topical_channel_id: string
        }
        Update: {
          circle_id?: string
          created_at?: string
          position?: number
          topical_channel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "circle_channels_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_channels_topical_channel_id_fkey"
            columns: ["topical_channel_id"]
            isOneToOne: false
            referencedRelation: "topical_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      circle_place_waits: {
        Row: {
          circle_id: string
          created_at: string
          id: string
          profile_id: string
          tier_id: string
        }
        Insert: {
          circle_id: string
          created_at?: string
          id?: string
          profile_id: string
          tier_id: string
        }
        Update: {
          circle_id?: string
          created_at?: string
          id?: string
          profile_id?: string
          tier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "circle_place_waits_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_place_waits_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_place_waits_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      circle_practices: {
        Row: {
          active: boolean
          circle_id: string
          created_at: string
          id: string
          practice_id: string
          set_by: string | null
        }
        Insert: {
          active?: boolean
          circle_id: string
          created_at?: string
          id?: string
          practice_id: string
          set_by?: string | null
        }
        Update: {
          active?: boolean
          circle_id?: string
          created_at?: string
          id?: string
          practice_id?: string
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "circle_practices_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_practices_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_practices_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_practices_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      circle_profiles: {
        Row: {
          agreements: Json
          circle_id: string
          editor_notes: Json
          format: string | null
          gathering: Json
          meetup: Json
          pillars_inside: Json
          recommended_journey_pillar: string | null
          remix_options: Json
          size_label: string | null
          thread: string | null
          updated_at: string
        }
        Insert: {
          agreements?: Json
          circle_id: string
          editor_notes?: Json
          format?: string | null
          gathering?: Json
          meetup?: Json
          pillars_inside?: Json
          recommended_journey_pillar?: string | null
          remix_options?: Json
          size_label?: string | null
          thread?: string | null
          updated_at?: string
        }
        Update: {
          agreements?: Json
          circle_id?: string
          editor_notes?: Json
          format?: string | null
          gathering?: Json
          meetup?: Json
          pillars_inside?: Json
          recommended_journey_pillar?: string | null
          remix_options?: Json
          size_label?: string | null
          thread?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "circle_profiles_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: true
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
        ]
      }
      circle_templates: {
        Row: {
          about: string | null
          agreements: Json
          audience: string
          callouts: Json
          card: string
          created_at: string
          display_order: number
          format: string | null
          gathering: Json
          id: string
          identity: string
          image_url: string | null
          is_active: boolean
          meetup: Json
          name: string
          one_liner: string
          owner_space_id: string | null
          pillars_inside: Json
          primary_pillar: string
          program_only: boolean
          recommended_journey_pillar: string | null
          remix_options: Json
          size_label: string | null
          slug: string
          thread: string | null
          updated_at: string
        }
        Insert: {
          about?: string | null
          agreements?: Json
          audience: string
          callouts?: Json
          card: string
          created_at?: string
          display_order?: number
          format?: string | null
          gathering?: Json
          id?: string
          identity: string
          image_url?: string | null
          is_active?: boolean
          meetup?: Json
          name: string
          one_liner: string
          owner_space_id?: string | null
          pillars_inside?: Json
          primary_pillar: string
          program_only?: boolean
          recommended_journey_pillar?: string | null
          remix_options?: Json
          size_label?: string | null
          slug: string
          thread?: string | null
          updated_at?: string
        }
        Update: {
          about?: string | null
          agreements?: Json
          audience?: string
          callouts?: Json
          card?: string
          created_at?: string
          display_order?: number
          format?: string | null
          gathering?: Json
          id?: string
          identity?: string
          image_url?: string | null
          is_active?: boolean
          meetup?: Json
          name?: string
          one_liner?: string
          owner_space_id?: string | null
          pillars_inside?: Json
          primary_pillar?: string
          program_only?: boolean
          recommended_journey_pillar?: string | null
          remix_options?: Json
          size_label?: string | null
          slug?: string
          thread?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "circle_templates_owner_space_id_fkey"
            columns: ["owner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      circle_transfer_offers: {
        Row: {
          circle_id: string
          created_at: string
          from_profile_id: string
          from_space_id: string | null
          id: string
          responded_at: string | null
          status: string
          to_profile_id: string
        }
        Insert: {
          circle_id: string
          created_at?: string
          from_profile_id: string
          from_space_id?: string | null
          id?: string
          responded_at?: string | null
          status?: string
          to_profile_id: string
        }
        Update: {
          circle_id?: string
          created_at?: string
          from_profile_id?: string
          from_space_id?: string | null
          id?: string
          responded_at?: string | null
          status?: string
          to_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "circle_transfer_offers_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_transfer_offers_from_profile_id_fkey"
            columns: ["from_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_transfer_offers_from_space_id_fkey"
            columns: ["from_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circle_transfer_offers_to_profile_id_fkey"
            columns: ["to_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      circles: {
        Row: {
          about: string | null
          access: string
          city: string | null
          created_at: string | null
          featured_at: string | null
          geog: unknown
          host_id: string | null
          hub_id: string | null
          id: string
          image_url: string | null
          latitude: number | null
          longitude: number | null
          member_cap: number
          member_count: number
          name: string
          neighborhood: string | null
          origin_template_id: string | null
          primary_pillar: string | null
          resonance_public: boolean
          seeded_from_circle_id: string | null
          sidebar_order: Json | null
          slug: string
          space_id: string | null
          status: Database["public"]["Enums"]["group_status"]
          theme: Json
          timezone: string | null
          topical_channel_id: string | null
          type: Database["public"]["Enums"]["circle_type"]
          unlisted: boolean
        }
        Insert: {
          about?: string | null
          access?: string
          city?: string | null
          created_at?: string | null
          featured_at?: string | null
          geog?: unknown
          host_id?: string | null
          hub_id?: string | null
          id?: string
          image_url?: string | null
          latitude?: number | null
          longitude?: number | null
          member_cap?: number
          member_count?: number
          name: string
          neighborhood?: string | null
          origin_template_id?: string | null
          primary_pillar?: string | null
          resonance_public?: boolean
          seeded_from_circle_id?: string | null
          sidebar_order?: Json | null
          slug: string
          space_id?: string | null
          status?: Database["public"]["Enums"]["group_status"]
          theme?: Json
          timezone?: string | null
          topical_channel_id?: string | null
          type?: Database["public"]["Enums"]["circle_type"]
          unlisted?: boolean
        }
        Update: {
          about?: string | null
          access?: string
          city?: string | null
          created_at?: string | null
          featured_at?: string | null
          geog?: unknown
          host_id?: string | null
          hub_id?: string | null
          id?: string
          image_url?: string | null
          latitude?: number | null
          longitude?: number | null
          member_cap?: number
          member_count?: number
          name?: string
          neighborhood?: string | null
          origin_template_id?: string | null
          primary_pillar?: string | null
          resonance_public?: boolean
          seeded_from_circle_id?: string | null
          sidebar_order?: Json | null
          slug?: string
          space_id?: string | null
          status?: Database["public"]["Enums"]["group_status"]
          theme?: Json
          timezone?: string | null
          topical_channel_id?: string | null
          type?: Database["public"]["Enums"]["circle_type"]
          unlisted?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "circles_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circles_hub_id_fkey"
            columns: ["hub_id"]
            isOneToOne: false
            referencedRelation: "hubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circles_origin_template_id_fkey"
            columns: ["origin_template_id"]
            isOneToOne: false
            referencedRelation: "circle_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circles_seeded_from_circle_id_fkey"
            columns: ["seeded_from_circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circles_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circles_topical_channel_id_fkey"
            columns: ["topical_channel_id"]
            isOneToOne: false
            referencedRelation: "topical_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      client_notes: {
        Row: {
          author_profile_id: string | null
          body: string
          contact_id: string | null
          created_at: string
          id: string
          space_id: string
          updated_at: string
        }
        Insert: {
          author_profile_id?: string | null
          body?: string
          contact_id?: string | null
          created_at?: string
          id?: string
          space_id: string
          updated_at?: string
        }
        Update: {
          author_profile_id?: string | null
          body?: string
          contact_id?: string | null
          created_at?: string
          id?: string
          space_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_notes_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_notes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_notes_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      collective_cross_listings: {
        Row: {
          circle_id: string | null
          created_at: string
          id: string
          journey_id: string | null
          kind: string | null
          requested_by: string | null
          responded_at: string | null
          responded_by: string | null
          source_space_id: string
          space_id: string
          status: string
          subject_id: string | null
        }
        Insert: {
          circle_id?: string | null
          created_at?: string
          id?: string
          journey_id?: string | null
          kind?: string | null
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          source_space_id: string
          space_id: string
          status?: string
          subject_id?: string | null
        }
        Update: {
          circle_id?: string | null
          created_at?: string
          id?: string
          journey_id?: string | null
          kind?: string | null
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          source_space_id?: string
          space_id?: string
          status?: string
          subject_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collective_cross_listings_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collective_cross_listings_journey_id_fkey"
            columns: ["journey_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collective_cross_listings_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collective_cross_listings_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collective_cross_listings_source_space_id_fkey"
            columns: ["source_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collective_cross_listings_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      collective_partners: {
        Row: {
          created_at: string
          hub_space_id: string
          id: string
          invited_by: string | null
          partner_space_id: string
          responded_at: string | null
          responded_by: string | null
          status: string
        }
        Insert: {
          created_at?: string
          hub_space_id: string
          id?: string
          invited_by?: string | null
          partner_space_id: string
          responded_at?: string | null
          responded_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          hub_space_id?: string
          id?: string
          invited_by?: string | null
          partner_space_id?: string
          responded_at?: string | null
          responded_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "collective_partners_hub_space_id_fkey"
            columns: ["hub_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collective_partners_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collective_partners_partner_space_id_fkey"
            columns: ["partner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collective_partners_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_carts: {
        Row: {
          lines: Json
          profile_id: string
          updated_at: string
        }
        Insert: {
          lines?: Json
          profile_id: string
          updated_at?: string
        }
        Update: {
          lines?: Json
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_carts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_dispute_reversals: {
        Row: {
          attempts: number
          created_at: string
          currency: string
          dispute_id: string
          disputed_cents: number
          last_error: string | null
          next_attempt_at: string
          order_id: string | null
          refusals: number
          reversed_cents: number
          staff_told_at: string | null
          status: string
          stripe_charge_id: string
          stripe_payment_intent_id: string
          stripe_reversal_id: string | null
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          currency?: string
          dispute_id: string
          disputed_cents: number
          last_error?: string | null
          next_attempt_at?: string
          order_id?: string | null
          refusals?: number
          reversed_cents?: number
          staff_told_at?: string | null
          status?: string
          stripe_charge_id: string
          stripe_payment_intent_id: string
          stripe_reversal_id?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          currency?: string
          dispute_id?: string
          disputed_cents?: number
          last_error?: string | null
          next_attempt_at?: string
          order_id?: string | null
          refusals?: number
          reversed_cents?: number
          staff_told_at?: string | null
          status?: string
          stripe_charge_id?: string
          stripe_payment_intent_id?: string
          stripe_reversal_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_dispute_reversals_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_disputes: {
        Row: {
          created_at: string
          detail: string | null
          id: string
          opener_profile_id: string | null
          order_id: string
          reason: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          detail?: string | null
          id?: string
          opener_profile_id?: string | null
          order_id: string
          reason: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          id?: string
          opener_profile_id?: string | null
          order_id?: string
          reason?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_disputes_opener_profile_id_fkey"
            columns: ["opener_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_disputes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_disputes_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_order_items: {
        Row: {
          created_at: string
          id: string
          order_id: string
          product_id: string | null
          qty: number
          subtotal_cents: number
          title: string
          unit_cents: number
          variant_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          order_id: string
          product_id?: string | null
          qty?: number
          subtotal_cents: number
          title: string
          unit_cents: number
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string
          product_id?: string | null
          qty?: number
          subtotal_cents?: number
          title?: string
          unit_cents?: number
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commerce_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "commerce_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_order_transfers: {
        Row: {
          amount_cents: number
          attempts: number
          created_at: string
          currency: string
          fulfillment_status: string
          fulfilment: Json | null
          id: string
          last_error: string | null
          order_id: string
          owner_kind: string
          owner_profile_id: string | null
          owner_space_id: string | null
          platform_fee_cents: number
          processing_fee_cents: number
          refund_reversal_cents: number
          reversal_attempt_floor: number
          reversal_attempts: number
          reversal_attempts_since_target: number | null
          reversal_lease_until: string
          reversal_owed_cents: number | null
          reversal_refusals: number
          reversed_cents: number
          seller_key: string
          source_charge_id: string | null
          status: string
          stripe_account_id: string
          stripe_transfer_id: string | null
          updated_at: string
        }
        Insert: {
          amount_cents: number
          attempts?: number
          created_at?: string
          currency?: string
          fulfillment_status?: string
          fulfilment?: Json | null
          id?: string
          last_error?: string | null
          order_id: string
          owner_kind: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          platform_fee_cents?: number
          processing_fee_cents?: number
          refund_reversal_cents?: number
          reversal_attempt_floor?: number
          reversal_attempts?: number
          reversal_attempts_since_target?: number | null
          reversal_lease_until?: string
          reversal_owed_cents?: number | null
          reversal_refusals?: number
          reversed_cents?: number
          seller_key: string
          source_charge_id?: string | null
          status?: string
          stripe_account_id: string
          stripe_transfer_id?: string | null
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          attempts?: number
          created_at?: string
          currency?: string
          fulfillment_status?: string
          fulfilment?: Json | null
          id?: string
          last_error?: string | null
          order_id?: string
          owner_kind?: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          platform_fee_cents?: number
          processing_fee_cents?: number
          refund_reversal_cents?: number
          reversal_attempt_floor?: number
          reversal_attempts?: number
          reversal_attempts_since_target?: number | null
          reversal_lease_until?: string
          reversal_owed_cents?: number | null
          reversal_refusals?: number
          reversed_cents?: number
          seller_key?: string
          source_charge_id?: string | null
          status?: string
          stripe_account_id?: string
          stripe_transfer_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_order_transfers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_order_transfers_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_order_transfers_owner_space_id_fkey"
            columns: ["owner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_orders: {
        Row: {
          payment_provider: string
          provider_txn_id: string | null
          amount_cents: number
          attribution_ref: string | null
          buyer_profile_id: string | null
          created_at: string
          currency: string
          entity_id: string
          fulfillment_status: string
          funds_flow: string
          guest_email: string | null
          id: string
          metadata: Json
          owner_kind: string
          owner_profile_id: string | null
          owner_space_id: string | null
          paid_at: string | null
          platform_fee_cents: number
          refund_notice_due: boolean
          refunded_at: string | null
          seller_stripe_account_id: string | null
          settlement_lease: string | null
          settlement_lease_until: string | null
          settlement_steps: Json
          shipping: Json
          source: string
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
        }
        Insert: {
          payment_provider?: string
          provider_txn_id?: string | null
          amount_cents: number
          attribution_ref?: string | null
          buyer_profile_id?: string | null
          created_at?: string
          currency?: string
          entity_id: string
          fulfillment_status?: string
          funds_flow?: string
          guest_email?: string | null
          id?: string
          metadata?: Json
          owner_kind: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          paid_at?: string | null
          platform_fee_cents?: number
          refund_notice_due?: boolean
          refunded_at?: string | null
          seller_stripe_account_id?: string | null
          settlement_lease?: string | null
          settlement_lease_until?: string | null
          settlement_steps?: Json
          shipping?: Json
          source?: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
        }
        Update: {
          payment_provider?: string
          provider_txn_id?: string | null
          amount_cents?: number
          attribution_ref?: string | null
          buyer_profile_id?: string | null
          created_at?: string
          currency?: string
          entity_id?: string
          fulfillment_status?: string
          funds_flow?: string
          guest_email?: string | null
          id?: string
          metadata?: Json
          owner_kind?: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          paid_at?: string | null
          platform_fee_cents?: number
          refund_notice_due?: boolean
          refunded_at?: string | null
          seller_stripe_account_id?: string | null
          settlement_lease?: string | null
          settlement_lease_until?: string | null
          settlement_steps?: Json
          shipping?: Json
          source?: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commerce_orders_buyer_profile_id_fkey"
            columns: ["buyer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_orders_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_orders_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_orders_owner_space_id_fkey"
            columns: ["owner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_payment_accounts: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          key_hint: string | null
          last_checked_at: string | null
          last_error: string | null
          provider: string
          sealed_keys: string
          space_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          key_hint?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          provider: string
          sealed_keys: string
          space_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          key_hint?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          provider?: string
          sealed_keys?: string
          space_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_payment_accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_payment_accounts_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_products: {
        Row: {
          health_line: boolean
          booking_space_id: string | null
          category: string | null
          condition: string | null
          created_at: string
          currency: string
          description: string | null
          entity_id: string
          id: string
          images: string[]
          journey_plan_id: string | null
          market_published: boolean
          metadata: Json
          owner_kind: string
          owner_profile_id: string | null
          owner_space_id: string | null
          price_cents: number
          product_kind: string
          shipping_profile_id: string | null
          status: string
          stock: number | null
          tags: string[]
          title: string
          updated_at: string
          vertical: string
        }
        Insert: {
          health_line?: boolean
          booking_space_id?: string | null
          category?: string | null
          condition?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          entity_id: string
          id?: string
          images?: string[]
          journey_plan_id?: string | null
          market_published?: boolean
          metadata?: Json
          owner_kind: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          price_cents: number
          product_kind?: string
          shipping_profile_id?: string | null
          status?: string
          stock?: number | null
          tags?: string[]
          title: string
          updated_at?: string
          vertical?: string
        }
        Update: {
          health_line?: boolean
          booking_space_id?: string | null
          category?: string | null
          condition?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          entity_id?: string
          id?: string
          images?: string[]
          journey_plan_id?: string | null
          market_published?: boolean
          metadata?: Json
          owner_kind?: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          price_cents?: number
          product_kind?: string
          shipping_profile_id?: string | null
          status?: string
          stock?: number | null
          tags?: string[]
          title?: string
          updated_at?: string
          vertical?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_products_booking_space_id_fkey"
            columns: ["booking_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_products_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_products_journey_plan_id_fkey"
            columns: ["journey_plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_products_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_products_owner_space_id_fkey"
            columns: ["owner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_products_shipping_profile_id_fkey"
            columns: ["shipping_profile_id"]
            isOneToOne: false
            referencedRelation: "commerce_shipping_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_reviews: {
        Row: {
          body: string
          created_at: string
          id: string
          product_id: string
          rating: number
          reviewer_profile_id: string
          status: string
          updated_at: string
          verified_purchase: boolean
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          product_id: string
          rating: number
          reviewer_profile_id: string
          status?: string
          updated_at?: string
          verified_purchase?: boolean
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          product_id?: string
          rating?: number
          reviewer_profile_id?: string
          status?: string
          updated_at?: string
          verified_purchase?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "commerce_reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_reviews_reviewer_profile_id_fkey"
            columns: ["reviewer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_shipping_profiles: {
        Row: {
          created_at: string
          currency: string
          id: string
          name: string
          owner_kind: string
          owner_profile_id: string | null
          owner_space_id: string | null
          processing_days_max: number
          processing_days_min: number
          rates: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          name: string
          owner_kind: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          processing_days_max?: number
          processing_days_min?: number
          rates?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          name?: string
          owner_kind?: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          processing_days_max?: number
          processing_days_min?: number
          rates?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_shipping_profiles_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_shipping_profiles_owner_space_id_fkey"
            columns: ["owner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_variants: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          options: Json
          price_cents: number | null
          product_id: string
          sku: string | null
          sort_order: number
          stock: number | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          options?: Json
          price_cents?: number | null
          product_id: string
          sku?: string | null
          sort_order?: number
          stock?: number | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          options?: Json
          price_cents?: number | null
          product_id?: string
          sku?: string | null
          sort_order?: number
          stock?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "commerce_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_assignments: {
        Row: {
          assigned_by: string | null
          assigned_to: string | null
          conversation_id: string
          created_at: string
          id: string
          reason: string | null
        }
        Insert: {
          assigned_by?: string | null
          assigned_to?: string | null
          conversation_id: string
          created_at?: string
          id?: string
          reason?: string | null
        }
        Update: {
          assigned_by?: string | null
          assigned_to?: string | null
          conversation_id?: string
          created_at?: string
          id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comms_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_assignments_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_assignments_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "comms_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_conversations: {
        Row: {
          ai: Json
          assigned_to: string | null
          channel: string
          contact_id: string | null
          context: Json
          created_at: string
          created_by: string | null
          external_email: string | null
          first_response_at: string | null
          id: string
          kind: string
          last_activity_at: string
          last_digested_at: string | null
          last_inbound_at: string | null
          last_outbound_at: string | null
          member_profile_id: string | null
          metadata: Json
          owner_profile_id: string | null
          priority: string
          provider_thread_id: string | null
          ref: number
          resolved_at: string | null
          scope_id: string | null
          scope_kind: string | null
          sla_due_at: string | null
          snoozed_until: string | null
          space_id: string | null
          status: string
          subject: string
          subject_id: string | null
          subject_kind: string
          support_ticket_id: string | null
          updated_at: string
        }
        Insert: {
          ai?: Json
          assigned_to?: string | null
          channel?: string
          contact_id?: string | null
          context?: Json
          created_at?: string
          created_by?: string | null
          external_email?: string | null
          first_response_at?: string | null
          id?: string
          kind?: string
          last_activity_at?: string
          last_digested_at?: string | null
          last_inbound_at?: string | null
          last_outbound_at?: string | null
          member_profile_id?: string | null
          metadata?: Json
          owner_profile_id?: string | null
          priority?: string
          provider_thread_id?: string | null
          ref?: number
          resolved_at?: string | null
          scope_id?: string | null
          scope_kind?: string | null
          sla_due_at?: string | null
          snoozed_until?: string | null
          space_id?: string | null
          status?: string
          subject: string
          subject_id?: string | null
          subject_kind?: string
          support_ticket_id?: string | null
          updated_at?: string
        }
        Update: {
          ai?: Json
          assigned_to?: string | null
          channel?: string
          contact_id?: string | null
          context?: Json
          created_at?: string
          created_by?: string | null
          external_email?: string | null
          first_response_at?: string | null
          id?: string
          kind?: string
          last_activity_at?: string
          last_digested_at?: string | null
          last_inbound_at?: string | null
          last_outbound_at?: string | null
          member_profile_id?: string | null
          metadata?: Json
          owner_profile_id?: string | null
          priority?: string
          provider_thread_id?: string | null
          ref?: number
          resolved_at?: string | null
          scope_id?: string | null
          scope_kind?: string | null
          sla_due_at?: string | null
          snoozed_until?: string | null
          space_id?: string | null
          status?: string
          subject?: string
          subject_id?: string | null
          subject_kind?: string
          support_ticket_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_conversations_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_conversations_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_conversations_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_conversations_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_conversations_support_ticket_id_fkey"
            columns: ["support_ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_messages: {
        Row: {
          attachments: Json
          author_contact_id: string | null
          author_id: string | null
          author_kind: string
          body: string
          body_html: string | null
          channel: string
          conversation_id: string
          created_at: string
          delivery_status: string
          direction: string
          external_message_id: string | null
          id: string
          in_reply_to: string | null
          is_internal: boolean
          metadata: Json
          occurred_at: string
          references_ids: string[] | null
        }
        Insert: {
          attachments?: Json
          author_contact_id?: string | null
          author_id?: string | null
          author_kind?: string
          body: string
          body_html?: string | null
          channel?: string
          conversation_id: string
          created_at?: string
          delivery_status?: string
          direction?: string
          external_message_id?: string | null
          id?: string
          in_reply_to?: string | null
          is_internal?: boolean
          metadata?: Json
          occurred_at?: string
          references_ids?: string[] | null
        }
        Update: {
          attachments?: Json
          author_contact_id?: string | null
          author_id?: string | null
          author_kind?: string
          body?: string
          body_html?: string | null
          channel?: string
          conversation_id?: string
          created_at?: string
          delivery_status?: string
          direction?: string
          external_message_id?: string | null
          id?: string
          in_reply_to?: string | null
          is_internal?: boolean
          metadata?: Json
          occurred_at?: string
          references_ids?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "comms_messages_author_contact_id_fkey"
            columns: ["author_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "comms_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      community_book_submissions: {
        Row: {
          body: string
          created_at: string
          id: string
          plan_id: string
          profile_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_note: string | null
          status: string
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          plan_id: string
          profile_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_note?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          plan_id?: string
          profile_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_note?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_book_submissions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_book_submissions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_book_submissions_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      connection_settings: {
        Row: {
          default_location_band: string
          directory_enabled: boolean
          id: boolean
          maps_enabled: boolean
          max_discovery_radius_m: number
          min_discovery_radius_m: number
          near_miss_enabled: boolean
          proximity_enabled: boolean
          resonance_enabled: boolean
          reward_introduction: number
          reward_welcome: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          default_location_band?: string
          directory_enabled?: boolean
          id?: boolean
          maps_enabled?: boolean
          max_discovery_radius_m?: number
          min_discovery_radius_m?: number
          near_miss_enabled?: boolean
          proximity_enabled?: boolean
          resonance_enabled?: boolean
          reward_introduction?: number
          reward_welcome?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          default_location_band?: string
          directory_enabled?: boolean
          id?: boolean
          maps_enabled?: boolean
          max_discovery_radius_m?: number
          min_discovery_radius_m?: number
          near_miss_enabled?: boolean
          proximity_enabled?: boolean
          resonance_enabled?: boolean
          reward_introduction?: number
          reward_welcome?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "connection_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_records: {
        Row: {
          created_at: string
          granted: boolean
          id: string
          note: string | null
          profile_id: string
          scope: string
          source: string
        }
        Insert: {
          created_at?: string
          granted: boolean
          id?: string
          note?: string | null
          profile_id: string
          scope: string
          source?: string
        }
        Update: {
          created_at?: string
          granted?: boolean
          id?: string
          note?: string | null
          profile_id?: string
          scope?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "consent_records_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_channel_preferences: {
        Row: {
          channel: string
          contact_id: string | null
          created_at: string
          email: string
          id: string
          space_id: string | null
          state: string
          topic: string
          updated_at: string
        }
        Insert: {
          channel: string
          contact_id?: string | null
          created_at?: string
          email: string
          id?: string
          space_id?: string | null
          state?: string
          topic: string
          updated_at?: string
        }
        Update: {
          channel?: string
          contact_id?: string | null
          created_at?: string
          email?: string
          id?: string
          space_id?: string | null
          state?: string
          topic?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_channel_preferences_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_import: {
        Row: {
          committed_at: string | null
          created_at: string
          created_by: string
          created_ids: Json
          error: string | null
          filename: string | null
          id: string
          mapping: Json
          merge_strategy: string
          result: Json
          rolled_back_at: string | null
          source: Json
          status: string
          target_kind: string
          target_space_id: string | null
          updated_at: string
          validation: Json
        }
        Insert: {
          committed_at?: string | null
          created_at?: string
          created_by: string
          created_ids?: Json
          error?: string | null
          filename?: string | null
          id?: string
          mapping?: Json
          merge_strategy?: string
          result?: Json
          rolled_back_at?: string | null
          source?: Json
          status?: string
          target_kind?: string
          target_space_id?: string | null
          updated_at?: string
          validation?: Json
        }
        Update: {
          committed_at?: string | null
          created_at?: string
          created_by?: string
          created_ids?: Json
          error?: string | null
          filename?: string | null
          id?: string
          mapping?: Json
          merge_strategy?: string
          result?: Json
          rolled_back_at?: string | null
          source?: Json
          status?: string
          target_kind?: string
          target_space_id?: string | null
          updated_at?: string
          validation?: Json
        }
        Relationships: [
          {
            foreignKeyName: "contact_import_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_import_target_space_id_fkey"
            columns: ["target_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_interactions: {
        Row: {
          body: string | null
          channel: string
          created_at: string
          direction: string
          engagement_event_id: string | null
          id: string
          idempotency_key: string | null
          metadata: Json
          occurred_at: string
          owner_profile_id: string
          scope_id: string | null
          scope_kind: string | null
          source: string
          space_id: string | null
          subject_id: string
          subject_kind: string
          summary: string | null
        }
        Insert: {
          body?: string | null
          channel: string
          created_at?: string
          direction?: string
          engagement_event_id?: string | null
          id?: string
          idempotency_key?: string | null
          metadata?: Json
          occurred_at?: string
          owner_profile_id: string
          scope_id?: string | null
          scope_kind?: string | null
          source?: string
          space_id?: string | null
          subject_id: string
          subject_kind: string
          summary?: string | null
        }
        Update: {
          body?: string | null
          channel?: string
          created_at?: string
          direction?: string
          engagement_event_id?: string | null
          id?: string
          idempotency_key?: string | null
          metadata?: Json
          occurred_at?: string
          owner_profile_id?: string
          scope_id?: string | null
          scope_kind?: string | null
          source?: string
          space_id?: string | null
          subject_id?: string
          subject_kind?: string
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_interactions_engagement_event_id_fkey"
            columns: ["engagement_event_id"]
            isOneToOne: false
            referencedRelation: "engagement_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_interactions_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_interactions_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_relationships: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          kind: string
          meta: Json
          since: string | null
          space_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          kind: string
          meta?: Json
          since?: string | null
          space_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          kind?: string
          meta?: Json
          since?: string | null
          space_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_relationships_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_relationships_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          at_risk: boolean
          consent_state: string
          created_at: string
          display_name: string | null
          email: string
          engagement_score: number
          first_seen_at: string
          id: string
          last_seen_at: string | null
          meta: Json
          profile_id: string | null
          risk_factors: Json
          risk_score: number
          source: string | null
          space_id: string | null
          updated_at: string
        }
        Insert: {
          at_risk?: boolean
          consent_state?: string
          created_at?: string
          display_name?: string | null
          email: string
          engagement_score?: number
          first_seen_at?: string
          id?: string
          last_seen_at?: string | null
          meta?: Json
          profile_id?: string | null
          risk_factors?: Json
          risk_score?: number
          source?: string | null
          space_id?: string | null
          updated_at?: string
        }
        Update: {
          at_risk?: boolean
          consent_state?: string
          created_at?: string
          display_name?: string | null
          email?: string
          engagement_score?: number
          first_seen_at?: string
          id?: string
          last_seen_at?: string | null
          meta?: Json
          profile_id?: string | null
          risk_factors?: Json
          risk_score?: number
          source?: string | null
          space_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      content_ratings: {
        Row: {
          content_id: string
          content_type: string
          created_at: string
          id: string
          profile_id: string
        }
        Insert: {
          content_id: string
          content_type: string
          created_at?: string
          id?: string
          profile_id: string
        }
        Update: {
          content_id?: string
          content_type?: string
          created_at?: string
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_ratings_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          joined_at: string
          last_read_at: string | null
          profile_id: string
        }
        Insert: {
          conversation_id: string
          joined_at?: string
          last_read_at?: string | null
          profile_id: string
        }
        Update: {
          conversation_id?: string
          joined_at?: string
          last_read_at?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          migrated_to_room_id: string | null
          name: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          migrated_to_room_id?: string | null
          name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          migrated_to_room_id?: string | null
          name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_migrated_to_room_id_fkey"
            columns: ["migrated_to_room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      course_credentials: {
        Row: {
          created_at: string
          id: string
          issued_at: string
          issued_by: string | null
          level: string
          plan_id: string
          profile_id: string
          revoked_at: string | null
          run_key: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          level: string
          plan_id: string
          profile_id: string
          revoked_at?: string | null
          run_key?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          level?: string
          plan_id?: string
          profile_id?: string
          revoked_at?: string | null
          run_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "course_credentials_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_credentials_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_credentials_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      create_space_draft_email_log: {
        Row: {
          draft_id: string
          id: string
          message_ref: string | null
          sent_at: string
          trigger_kind: string
        }
        Insert: {
          draft_id: string
          id?: string
          message_ref?: string | null
          sent_at?: string
          trigger_kind: string
        }
        Update: {
          draft_id?: string
          id?: string
          message_ref?: string | null
          sent_at?: string
          trigger_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "create_space_draft_email_log_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "create_space_drafts"
            referencedColumns: ["id"]
          },
        ]
      }
      create_space_drafts: {
        Row: {
          converted_at: string | null
          created_at: string
          draft: Json
          email: string
          handle: string | null
          id: string
          purge_after: string
          saved_at: string
          signup_lead_id: string | null
          started_at: string | null
          step_reached: number
          token_hash: string
          tz: string | null
          unsubscribed_at: string | null
          updated_at: string
        }
        Insert: {
          converted_at?: string | null
          created_at?: string
          draft?: Json
          email: string
          handle?: string | null
          id?: string
          purge_after?: string
          saved_at?: string
          signup_lead_id?: string | null
          started_at?: string | null
          step_reached?: number
          token_hash: string
          tz?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Update: {
          converted_at?: string | null
          created_at?: string
          draft?: Json
          email?: string
          handle?: string | null
          id?: string
          purge_after?: string
          saved_at?: string
          signup_lead_id?: string | null
          started_at?: string | null
          step_reached?: number
          token_hash?: string
          tz?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "create_space_drafts_signup_lead_id_fkey"
            columns: ["signup_lead_id"]
            isOneToOne: false
            referencedRelation: "signup_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_tips: {
        Row: {
          content_id: string
          content_type: string
          created_at: string | null
          creator_id: string
          draft_text: string
          evidence: Json
          id: string
          kind: string
          reviewed_by: string | null
          sent_at: string | null
          sent_text: string | null
          status: string
        }
        Insert: {
          content_id: string
          content_type: string
          created_at?: string | null
          creator_id: string
          draft_text: string
          evidence?: Json
          id?: string
          kind?: string
          reviewed_by?: string | null
          sent_at?: string | null
          sent_text?: string | null
          status?: string
        }
        Update: {
          content_id?: string
          content_type?: string
          created_at?: string | null
          creator_id?: string
          draft_text?: string
          evidence?: Json
          id?: string
          kind?: string
          reviewed_by?: string | null
          sent_at?: string | null
          sent_text?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_tips_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_tips_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_boosts: {
        Row: {
          boost_month: string
          circle_id: string | null
          given_at: string
          giver_profile_id: string
          id: string
          space_id: string | null
          target_kind: string
        }
        Insert: {
          boost_month: string
          circle_id?: string | null
          given_at?: string
          giver_profile_id: string
          id?: string
          space_id?: string | null
          target_kind: string
        }
        Update: {
          boost_month?: string
          circle_id?: string | null
          given_at?: string
          giver_profile_id?: string
          id?: string
          space_id?: string | null
          target_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_boosts_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_boosts_giver_profile_id_fkey"
            columns: ["giver_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_boosts_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_completions: {
        Row: {
          completed_at: string | null
          id: string
          profile_id: string
          task_id: string | null
          verification_method: string | null
          verified_at: string | null
          verified_by: string | null
          zaps_earned: number
        }
        Insert: {
          completed_at?: string | null
          id?: string
          profile_id: string
          task_id?: string | null
          verification_method?: string | null
          verified_at?: string | null
          verified_by?: string | null
          zaps_earned: number
        }
        Update: {
          completed_at?: string | null
          id?: string
          profile_id?: string
          task_id?: string | null
          verification_method?: string | null
          verified_at?: string | null
          verified_by?: string | null
          zaps_earned?: number
        }
        Relationships: [
          {
            foreignKeyName: "crew_completions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_completions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "crew_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_completions_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_tasks: {
        Row: {
          assigned_to: string | null
          circle_id: string | null
          claimed_at: string | null
          created_at: string | null
          id: string
          is_repeatable: boolean | null
          name: string
          requires_verification: boolean | null
          task_type: string
          verification_method: string | null
          zaps_value: number | null
        }
        Insert: {
          assigned_to?: string | null
          circle_id?: string | null
          claimed_at?: string | null
          created_at?: string | null
          id?: string
          is_repeatable?: boolean | null
          name: string
          requires_verification?: boolean | null
          task_type: string
          verification_method?: string | null
          zaps_value?: number | null
        }
        Update: {
          assigned_to?: string | null
          circle_id?: string | null
          claimed_at?: string | null
          created_at?: string | null
          id?: string
          is_repeatable?: boolean | null
          name?: string
          requires_verification?: boolean | null
          task_type?: string
          verification_method?: string | null
          zaps_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "crew_tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_tasks_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_activities: {
        Row: {
          body: string
          completed_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          due_at: string | null
          id: string
          kind: string
          space_id: string | null
        }
        Insert: {
          body?: string
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          due_at?: string | null
          id?: string
          kind?: string
          space_id?: string | null
        }
        Update: {
          body?: string
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          due_at?: string | null
          id?: string
          kind?: string
          space_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_deals: {
        Row: {
          closed_at: string | null
          contact_id: string | null
          contact_name: string | null
          created_at: string
          created_by: string | null
          currency: string
          expected_close_date: string | null
          id: string
          owner_id: string | null
          profile_id: string | null
          sort_order: number
          source: string | null
          space_id: string | null
          stage_id: string | null
          status: string
          title: string
          updated_at: string
          value: number
          vera_draft: Json | null
          vera_draft_at: string | null
        }
        Insert: {
          closed_at?: string | null
          contact_id?: string | null
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          expected_close_date?: string | null
          id?: string
          owner_id?: string | null
          profile_id?: string | null
          sort_order?: number
          source?: string | null
          space_id?: string | null
          stage_id?: string | null
          status?: string
          title: string
          updated_at?: string
          value?: number
          vera_draft?: Json | null
          vera_draft_at?: string | null
        }
        Update: {
          closed_at?: string | null
          contact_id?: string | null
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          expected_close_date?: string | null
          id?: string
          owner_id?: string | null
          profile_id?: string | null
          sort_order?: number
          source?: string | null
          space_id?: string | null
          stage_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          value?: number
          vera_draft?: Json | null
          vera_draft_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "crm_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_stages: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          sort_order: number
          space_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          name: string
          sort_order?: number
          space_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          sort_order?: number
          space_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_stages_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_tasks: {
        Row: {
          assignee_profile_id: string | null
          completed_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          due_at: string | null
          due_offset_days: number | null
          est_minutes: number | null
          id: string
          labels: string[]
          notes: string | null
          phase: string | null
          plan_id: string | null
          priority: string | null
          space_id: string | null
          start_minute: number | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          assignee_profile_id?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          due_at?: string | null
          due_offset_days?: number | null
          est_minutes?: number | null
          id?: string
          labels?: string[]
          notes?: string | null
          phase?: string | null
          plan_id?: string | null
          priority?: string | null
          space_id?: string | null
          start_minute?: number | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_profile_id?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          due_at?: string | null
          due_offset_days?: number | null
          est_minutes?: number | null
          id?: string
          labels?: string[]
          notes?: string | null
          phase?: string | null
          plan_id?: string | null
          priority?: string | null
          space_id?: string | null
          start_minute?: number | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_tasks_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_tasks_assignee_profile_id_fkey"
            columns: ["assignee_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_tasks_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_tasks_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_tasks_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_run_markers: {
        Row: {
          created_at: string
          key: string
        }
        Insert: {
          created_at?: string
          key: string
        }
        Update: {
          created_at?: string
          key?: string
        }
        Relationships: []
      }
      custom_field_registry: {
        Row: {
          created_at: string
          fingerprint: string | null
          id: string
          key: string
          label: string | null
          options: Json | null
          owner_id: string
          space_id: string | null
          updated_at: string
          value_type: string
        }
        Insert: {
          created_at?: string
          fingerprint?: string | null
          id?: string
          key: string
          label?: string | null
          options?: Json | null
          owner_id: string
          space_id?: string | null
          updated_at?: string
          value_type?: string
        }
        Update: {
          created_at?: string
          fingerprint?: string | null
          id?: string
          key?: string
          label?: string | null
          options?: Json | null
          owner_id?: string
          space_id?: string | null
          updated_at?: string
          value_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_field_registry_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_field_registry_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      device_relay_settings: {
        Row: {
          created_at: string
          device_id: string
          owner_profile_id: string | null
          relay_allowed_cmds: string[]
          relay_enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          device_id: string
          owner_profile_id?: string | null
          relay_allowed_cmds?: string[]
          relay_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          device_id?: string
          owner_profile_id?: string | null
          relay_allowed_cmds?: string[]
          relay_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "device_relay_settings_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: true
            referencedRelation: "scanner_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_relay_settings_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_relay_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          dispatch_id: string
          id: string
          updated_at: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          dispatch_id: string
          id?: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          dispatch_id?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_comments_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "dispatches"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_likes: {
        Row: {
          created_at: string
          dispatch_id: string
          id: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          dispatch_id: string
          id?: string
          profile_id: string
        }
        Update: {
          created_at?: string
          dispatch_id?: string
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_likes_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "dispatches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_likes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_poll_options: {
        Row: {
          created_at: string | null
          dispatch_id: string
          id: string
          label: string
          position: number
        }
        Insert: {
          created_at?: string | null
          dispatch_id: string
          id?: string
          label: string
          position?: number
        }
        Update: {
          created_at?: string | null
          dispatch_id?: string
          id?: string
          label?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_poll_options_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "dispatches"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_poll_votes: {
        Row: {
          created_at: string | null
          id: string
          option_id: string
          profile_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          option_id: string
          profile_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          option_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_poll_votes_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "dispatch_poll_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_poll_votes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_recipients: {
        Row: {
          channel: string
          created_at: string
          dispatch_id: string
          email: string | null
          id: string
          profile_id: string | null
          reason: string | null
          status: string
        }
        Insert: {
          channel: string
          created_at?: string
          dispatch_id: string
          email?: string | null
          id?: string
          profile_id?: string | null
          reason?: string | null
          status: string
        }
        Update: {
          channel?: string
          created_at?: string
          dispatch_id?: string
          email?: string | null
          id?: string
          profile_id?: string | null
          reason?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_recipients_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "dispatches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_recipients_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatches: {
        Row: {
          audience_id: string | null
          audience_scope: string
          author_id: string
          body: string
          created_at: string
          dispatch_type: string
          excerpt: string | null
          hidden_at: string | null
          hidden_by: string | null
          id: string
          linked_task_id: string | null
          published_at: string | null
          scheduled_for: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          audience_id?: string | null
          audience_scope: string
          author_id: string
          body: string
          created_at?: string
          dispatch_type?: string
          excerpt?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          linked_task_id?: string | null
          published_at?: string | null
          scheduled_for?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          audience_id?: string | null
          audience_scope?: string
          author_id?: string
          body?: string
          created_at?: string
          dispatch_type?: string
          excerpt?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          linked_task_id?: string | null
          published_at?: string | null
          scheduled_for?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispatches_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatches_hidden_by_fkey"
            columns: ["hidden_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatches_linked_task_id_fkey"
            columns: ["linked_task_id"]
            isOneToOne: false
            referencedRelation: "crew_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      element_settings: {
        Row: {
          config: Json
          element_key: string
          id: string
          space_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          config?: Json
          element_key: string
          id?: string
          space_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: Json
          element_key?: string
          id?: string
          space_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "element_settings_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "element_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_delivery_intents: {
        Row: {
          actor_profile_id: string | null
          conversation_id: string
          created_at: string
          id: string
          logical_send_key: string
          message_id: string
          payload: Json
          queue_job_id: string | null
          space_id: string | null
        }
        Insert: {
          actor_profile_id?: string | null
          conversation_id: string
          created_at?: string
          id?: string
          logical_send_key: string
          message_id: string
          payload: Json
          queue_job_id?: string | null
          space_id?: string | null
        }
        Update: {
          actor_profile_id?: string | null
          conversation_id?: string
          created_at?: string
          id?: string
          logical_send_key?: string
          message_id?: string
          payload?: Json
          queue_job_id?: string | null
          space_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_delivery_intents_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_delivery_intents_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "comms_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_delivery_intents_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "comms_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_delivery_intents_queue_job_id_fkey"
            columns: ["queue_job_id"]
            isOneToOne: false
            referencedRelation: "notification_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_delivery_intents_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      email_events: {
        Row: {
          campaign_id: string | null
          created_at: string
          email: string
          event_type: string
          id: string
          payload: Json
          provider_id: string | null
        }
        Insert: {
          campaign_id?: string | null
          created_at?: string
          email: string
          event_type: string
          id?: string
          payload?: Json
          provider_id?: string | null
        }
        Update: {
          campaign_id?: string | null
          created_at?: string
          email?: string
          event_type?: string
          id?: string
          payload?: Json
          provider_id?: string | null
        }
        Relationships: []
      }
      email_provider_attempts: {
        Row: {
          accepted_at: string | null
          attempt_nonce: string
          first_attempt_at: string
          frozen_payload: Json
          idempotency_key: string
          last_error: string | null
          prior_unknown: boolean
          provider_id: string | null
          queue_job_id: string
          state: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          attempt_nonce: string
          first_attempt_at?: string
          frozen_payload: Json
          idempotency_key: string
          last_error?: string | null
          prior_unknown?: boolean
          provider_id?: string | null
          queue_job_id: string
          state: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          attempt_nonce?: string
          first_attempt_at?: string
          frozen_payload?: Json
          idempotency_key?: string
          last_error?: string | null
          prior_unknown?: boolean
          provider_id?: string | null
          queue_job_id?: string
          state?: string
          updated_at?: string
        }
        Relationships: []
      }
      email_saved_sections: {
        Row: {
          block_type: string
          content: Json
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        Insert: {
          block_type: string
          content?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          block_type?: string
          content?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_saved_sections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_suppressions: {
        Row: {
          created_at: string
          email: string
          id: string
          reason: string
          space_id: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          reason: string
          space_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          reason?: string
          space_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_suppressions_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      email_webhook_events: {
        Row: {
          event_id: string
          received_at: string
          type: string | null
        }
        Insert: {
          event_id: string
          received_at?: string
          type?: string | null
        }
        Update: {
          event_id?: string
          received_at?: string
          type?: string | null
        }
        Relationships: []
      }
      engagement_events: {
        Row: {
          actor_profile_id: string | null
          context: Json
          created_at: string
          event_type: string
          id: string
          idempotency_key: string
          source: string
          verified_at: string | null
        }
        Insert: {
          actor_profile_id?: string | null
          context?: Json
          created_at?: string
          event_type: string
          id?: string
          idempotency_key: string
          source: string
          verified_at?: string | null
        }
        Update: {
          actor_profile_id?: string | null
          context?: Json
          created_at?: string
          event_type?: string
          id?: string
          idempotency_key?: string
          source?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "engagement_events_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      entities: {
        Row: {
          created_at: string
          id: string
          key: string
          kind: string
          name: string
        }
        Insert: {
          created_at?: string
          id: string
          key: string
          kind: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          kind?: string
          name?: string
        }
        Relationships: []
      }
      entitlement_grants: {
        Row: {
          granted_at: string
          granted_by_tier_id: string
          id: string
          profile_id: string
          source: string
          space_id: string
          tier: string
        }
        Insert: {
          granted_at?: string
          granted_by_tier_id: string
          id?: string
          profile_id: string
          source?: string
          space_id: string
          tier?: string
        }
        Update: {
          granted_at?: string
          granted_by_tier_id?: string
          id?: string
          profile_id?: string
          source?: string
          space_id?: string
          tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "entitlement_grants_granted_by_tier_id_fkey"
            columns: ["granted_by_tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlement_grants_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlement_grants_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_campaigns: {
        Row: {
          created_at: string
          goal: string | null
          id: string
          name: string
          owner_profile_id: string | null
          status: string
          template_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          goal?: string | null
          id?: string
          name: string
          owner_profile_id?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          goal?: string | null
          id?: string
          name?: string
          owner_profile_id?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_campaigns_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_point_conversions: {
        Row: {
          created_at: string
          id: string
          profile_id: string
          qr_code_id: string
          variant_key: string
        }
        Insert: {
          created_at?: string
          id?: string
          profile_id: string
          qr_code_id: string
          variant_key: string
        }
        Update: {
          created_at?: string
          id?: string
          profile_id?: string
          qr_code_id?: string
          variant_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_point_conversions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_point_conversions_qr_code_id_fkey"
            columns: ["qr_code_id"]
            isOneToOne: false
            referencedRelation: "qr_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_point_variants: {
        Row: {
          active: boolean
          created_at: string
          id: string
          label: string
          qr_code_id: string
          target_url: string
          updated_at: string
          variant_key: string
          weight: number
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          label: string
          qr_code_id: string
          target_url: string
          updated_at?: string
          variant_key: string
          weight?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          label?: string
          qr_code_id?: string
          target_url?: string
          updated_at?: string
          variant_key?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "entry_point_variants_qr_code_id_fkey"
            columns: ["qr_code_id"]
            isOneToOne: false
            referencedRelation: "qr_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_template_settings: {
        Row: {
          enabled: boolean
          template_id: string
          updated_at: string
        }
        Insert: {
          enabled?: boolean
          template_id: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          template_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_blurb_cache: {
        Row: {
          blurb: string | null
          created_at: string
          day_key: string
          event_id: string
          profile_id: string
        }
        Insert: {
          blurb?: string | null
          created_at?: string
          day_key: string
          event_id: string
          profile_id: string
        }
        Update: {
          blurb?: string | null
          created_at?: string
          day_key?: string
          event_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_blurb_cache_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_blurb_cache_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_calendar_follows: {
        Row: {
          created_at: string
          id: string
          profile_id: string
          token: string
        }
        Insert: {
          created_at?: string
          id?: string
          profile_id: string
          token?: string
        }
        Update: {
          created_at?: string
          id?: string
          profile_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_calendar_follows_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_cohosts: {
        Row: {
          added_by: string | null
          created_at: string
          event_id: string
          id: string
          invited_at: string | null
          profile_id: string
          responded_at: string | null
          status: string
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          event_id: string
          id?: string
          invited_at?: string | null
          profile_id: string
          responded_at?: string | null
          status?: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          event_id?: string
          id?: string
          invited_at?: string | null
          profile_id?: string
          responded_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_cohosts_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_cohosts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_cohosts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_dispatches: {
        Row: {
          author_id: string
          body: string
          created_at: string
          dispatch_id: string | null
          event_id: string
          id: string
          title: string | null
          to_dispatch: boolean
          to_email: boolean
          to_page: boolean
          to_sms: boolean
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          dispatch_id?: string | null
          event_id: string
          id?: string
          title?: string | null
          to_dispatch?: boolean
          to_email?: boolean
          to_page?: boolean
          to_sms?: boolean
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          dispatch_id?: string | null
          event_id?: string
          id?: string
          title?: string | null
          to_dispatch?: boolean
          to_email?: boolean
          to_page?: boolean
          to_sms?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "event_dispatches_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_dispatches_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "dispatches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_dispatches_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_embeddings: {
        Row: {
          embedding: string | null
          event_id: string
          updated_at: string
        }
        Insert: {
          embedding?: string | null
          event_id: string
          updated_at?: string
        }
        Update: {
          embedding?: string | null
          event_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_embeddings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_guests: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          event_id: string
          id: string
          inviter_profile_id: string
          meta: Json
          phone: string | null
          rsvp_status: string | null
          source: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          event_id: string
          id?: string
          inviter_profile_id: string
          meta?: Json
          phone?: string | null
          rsvp_status?: string | null
          source?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          event_id?: string
          id?: string
          inviter_profile_id?: string
          meta?: Json
          phone?: string | null
          rsvp_status?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_guests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_guests_inviter_profile_id_fkey"
            columns: ["inviter_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_host_transfers: {
        Row: {
          created_at: string
          event_id: string
          from_space_id: string | null
          id: string
          initiated_by: string
          requested_by: string | null
          responded_at: string | null
          responded_by: string | null
          status: string
          to_space_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          from_space_id?: string | null
          id?: string
          initiated_by: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          to_space_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          from_space_id?: string | null
          id?: string
          initiated_by?: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          to_space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_host_transfers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_host_transfers_from_space_id_fkey"
            columns: ["from_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_host_transfers_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_host_transfers_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_host_transfers_to_space_id_fkey"
            columns: ["to_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      event_intake: {
        Row: {
          applied_at: string | null
          budget_spent: number
          created_at: string
          created_by: string
          draft: Json
          error: string | null
          id: string
          inputs: Json
          ledger: Json
          mode: string
          raw_sources: Json
          status: string
          target_event_id: string | null
          updated_at: string
        }
        Insert: {
          applied_at?: string | null
          budget_spent?: number
          created_at?: string
          created_by: string
          draft?: Json
          error?: string | null
          id?: string
          inputs?: Json
          ledger?: Json
          mode?: string
          raw_sources?: Json
          status?: string
          target_event_id?: string | null
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          budget_spent?: number
          created_at?: string
          created_by?: string
          draft?: Json
          error?: string | null
          id?: string
          inputs?: Json
          ledger?: Json
          mode?: string
          raw_sources?: Json
          status?: string
          target_event_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_intake_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_intake_target_event_id_fkey"
            columns: ["target_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_media: {
        Row: {
          caption: string | null
          created_at: string
          event_id: string
          id: string
          image_url: string
          profile_id: string
        }
        Insert: {
          caption?: string | null
          created_at?: string
          event_id: string
          id?: string
          image_url: string
          profile_id: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          event_id?: string
          id?: string
          image_url?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_media_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_media_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_placement_requests: {
        Row: {
          circle_id: string | null
          created_at: string
          event_id: string
          id: string
          requested_by: string | null
          responded_at: string | null
          responded_by: string | null
          space_id: string | null
          status: string
          target_type: string
        }
        Insert: {
          circle_id?: string | null
          created_at?: string
          event_id: string
          id?: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          space_id?: string | null
          status?: string
          target_type: string
        }
        Update: {
          circle_id?: string | null
          created_at?: string
          event_id?: string
          id?: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          space_id?: string | null
          status?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_placement_requests_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_placement_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_placement_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_placement_requests_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_placement_requests_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      event_post_reactions: {
        Row: {
          created_at: string
          id: string
          kind: string
          post_id: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          post_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          post_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_post_reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "event_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_post_reactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_posts: {
        Row: {
          body: string
          created_at: string
          event_id: string
          id: string
          image_url: string | null
          kind: string
          profile_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          event_id: string
          id?: string
          image_url?: string | null
          kind?: string
          profile_id: string
        }
        Update: {
          body?: string
          created_at?: string
          event_id?: string
          id?: string
          image_url?: string | null
          kind?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_posts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_posts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_question_answers: {
        Row: {
          answer: string
          created_at: string
          event_id: string
          id: string
          profile_id: string | null
          question_id: string
          rsvp_id: string | null
          updated_at: string
        }
        Insert: {
          answer?: string
          created_at?: string
          event_id: string
          id?: string
          profile_id?: string | null
          question_id: string
          rsvp_id?: string | null
          updated_at?: string
        }
        Update: {
          answer?: string
          created_at?: string
          event_id?: string
          id?: string
          profile_id?: string | null
          question_id?: string
          rsvp_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_question_answers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_question_answers_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_question_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "event_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_question_answers_rsvp_id_fkey"
            columns: ["rsvp_id"]
            isOneToOne: false
            referencedRelation: "event_rsvps"
            referencedColumns: ["id"]
          },
        ]
      }
      event_questions: {
        Row: {
          created_at: string
          event_id: string
          id: string
          options: Json
          position: number
          prompt: string
          required: boolean
          type: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          options?: Json
          position?: number
          prompt: string
          required?: boolean
          type?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          options?: Json
          position?: number
          prompt?: string
          required?: boolean
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_questions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_revenue_splits: {
        Row: {
          bps: number
          created_at: string
          created_by: string | null
          event_id: string
          id: string
          space_id: string
          updated_at: string
        }
        Insert: {
          bps: number
          created_at?: string
          created_by?: string | null
          event_id: string
          id?: string
          space_id: string
          updated_at?: string
        }
        Update: {
          bps?: number
          created_at?: string
          created_by?: string | null
          event_id?: string
          id?: string
          space_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_revenue_splits_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_revenue_splits_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_revenue_splits_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvps: {
        Row: {
          approval_status: string
          attended_at: string | null
          attended_by: string | null
          created_at: string | null
          decline_reason: string | null
          event_id: string
          from_ticket_id: string | null
          guest_claimed_at: string | null
          guest_claimed_by: string | null
          guest_email: string | null
          guest_name: string | null
          id: string
          muted: boolean
          plus_one_names: Json
          plus_ones: number
          profile_id: string | null
          reminder_24h_sent_at: string | null
          reminder_2h_sent_at: string | null
          reminder_7d_sent_at: string | null
          seat_token_hash: string | null
          status: string
        }
        Insert: {
          approval_status?: string
          attended_at?: string | null
          attended_by?: string | null
          created_at?: string | null
          decline_reason?: string | null
          event_id: string
          from_ticket_id?: string | null
          guest_claimed_at?: string | null
          guest_claimed_by?: string | null
          guest_email?: string | null
          guest_name?: string | null
          id?: string
          muted?: boolean
          plus_one_names?: Json
          plus_ones?: number
          profile_id?: string | null
          reminder_24h_sent_at?: string | null
          reminder_2h_sent_at?: string | null
          reminder_7d_sent_at?: string | null
          seat_token_hash?: string | null
          status: string
        }
        Update: {
          approval_status?: string
          attended_at?: string | null
          attended_by?: string | null
          created_at?: string | null
          decline_reason?: string | null
          event_id?: string
          from_ticket_id?: string | null
          guest_claimed_at?: string | null
          guest_claimed_by?: string | null
          guest_email?: string | null
          guest_name?: string | null
          id?: string
          muted?: boolean
          plus_one_names?: Json
          plus_ones?: number
          profile_id?: string | null
          reminder_24h_sent_at?: string | null
          reminder_2h_sent_at?: string | null
          reminder_7d_sent_at?: string | null
          seat_token_hash?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvps_attended_by_fkey"
            columns: ["attended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvps_from_ticket_id_fkey"
            columns: ["from_ticket_id"]
            isOneToOne: false
            referencedRelation: "event_tickets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvps_guest_claimed_by_fkey"
            columns: ["guest_claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvps_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_space_shares: {
        Row: {
          created_at: string
          event_id: string
          id: string
          invited_by_space_id: string | null
          requested_by: string | null
          responded_at: string | null
          responded_by: string | null
          space_id: string
          status: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          invited_by_space_id?: string | null
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          space_id: string
          status?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          invited_by_space_id?: string | null
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_space_shares_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_space_shares_invited_by_space_id_fkey"
            columns: ["invited_by_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_space_shares_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_space_shares_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_space_shares_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      event_ticket_types: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          event_id: string
          id: string
          member_only: boolean
          min_cents: number | null
          name: string
          price_cents: number | null
          pricing_mode: string
          quantity: number | null
          sales_end_at: string | null
          sales_start_at: string | null
          sales_starts_days_before: number | null
          sold: number
          sort_order: number
          space_members_only: boolean
          space_tier_id: string | null
          suggested_cents: number | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          event_id: string
          id?: string
          member_only?: boolean
          min_cents?: number | null
          name: string
          price_cents?: number | null
          pricing_mode?: string
          quantity?: number | null
          sales_end_at?: string | null
          sales_start_at?: string | null
          sales_starts_days_before?: number | null
          sold?: number
          sort_order?: number
          space_members_only?: boolean
          space_tier_id?: string | null
          suggested_cents?: number | null
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          event_id?: string
          id?: string
          member_only?: boolean
          min_cents?: number | null
          name?: string
          price_cents?: number | null
          pricing_mode?: string
          quantity?: number | null
          sales_end_at?: string | null
          sales_start_at?: string | null
          sales_starts_days_before?: number | null
          sold?: number
          sort_order?: number
          space_members_only?: boolean
          space_tier_id?: string | null
          suggested_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "event_ticket_types_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_ticket_types_space_tier_id_fkey"
            columns: ["space_tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      event_tickets: {
        Row: {
          amount_cents: number
          attended_at: string | null
          attended_by: string | null
          attribution_ref: string | null
          buyer_profile_id: string | null
          comped_at: string | null
          comped_by: string | null
          created_at: string
          currency: string
          disputed_at: string | null
          entity_id: string
          event_id: string
          guest_email: string | null
          hunt_pass: Json | null
          id: string
          order_source: string | null
          paid_by_email: string | null
          paid_by_profile_id: string | null
          payment_processing_at: string | null
          platform_fee_cents: number
          qty: number
          refunded_at: string | null
          reminder_24h_sent_at: string | null
          reminder_2h_sent_at: string | null
          reminder_7d_sent_at: string | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          succeeded_at: string | null
          take_rate_bps: number | null
          ticket_type_id: string | null
          transferred_at: string | null
          transferred_by: string | null
        }
        Insert: {
          amount_cents: number
          attended_at?: string | null
          attended_by?: string | null
          attribution_ref?: string | null
          buyer_profile_id?: string | null
          comped_at?: string | null
          comped_by?: string | null
          created_at?: string
          currency?: string
          disputed_at?: string | null
          entity_id?: string
          event_id: string
          guest_email?: string | null
          hunt_pass?: Json | null
          id?: string
          order_source?: string | null
          paid_by_email?: string | null
          paid_by_profile_id?: string | null
          payment_processing_at?: string | null
          platform_fee_cents?: number
          qty?: number
          refunded_at?: string | null
          reminder_24h_sent_at?: string | null
          reminder_2h_sent_at?: string | null
          reminder_7d_sent_at?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          succeeded_at?: string | null
          take_rate_bps?: number | null
          ticket_type_id?: string | null
          transferred_at?: string | null
          transferred_by?: string | null
        }
        Update: {
          amount_cents?: number
          attended_at?: string | null
          attended_by?: string | null
          attribution_ref?: string | null
          buyer_profile_id?: string | null
          comped_at?: string | null
          comped_by?: string | null
          created_at?: string
          currency?: string
          disputed_at?: string | null
          entity_id?: string
          event_id?: string
          guest_email?: string | null
          hunt_pass?: Json | null
          id?: string
          order_source?: string | null
          paid_by_email?: string | null
          paid_by_profile_id?: string | null
          payment_processing_at?: string | null
          platform_fee_cents?: number
          qty?: number
          refunded_at?: string | null
          reminder_24h_sent_at?: string | null
          reminder_2h_sent_at?: string | null
          reminder_7d_sent_at?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          succeeded_at?: string | null
          take_rate_bps?: number | null
          ticket_type_id?: string | null
          transferred_at?: string | null
          transferred_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_tickets_attended_by_fkey"
            columns: ["attended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_tickets_buyer_profile_id_fkey"
            columns: ["buyer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_tickets_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_tickets_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_tickets_ticket_type_id_fkey"
            columns: ["ticket_type_id"]
            isOneToOne: false
            referencedRelation: "event_ticket_types"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          attendance_mode: string
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          capacity: number | null
          category: string
          city: string | null
          claim_token: string | null
          claimed_at: string | null
          country: string | null
          cover_image_path: string | null
          created_at: string | null
          currency: string
          description: string | null
          details: Json
          domain_id: string | null
          ends_at: string | null
          energy_tag: string | null
          featured_at: string | null
          gallery_image_paths: string[]
          geog: unknown
          hide_address: boolean
          host_id: string | null
          host_space_id: string | null
          id: string
          is_cancelled: boolean | null
          join_mode: string
          journey_id: string | null
          location: string | null
          mux_playback_id: string | null
          mux_stream_id: string | null
          online_url: string | null
          organizer_contact: string | null
          organizer_name: string | null
          parent_event_id: string | null
          plan_id: string | null
          postal_code: string | null
          posted_by_profile_id: string | null
          poster_path: string | null
          price_cents: number | null
          published_at: string | null
          recurrence_rule: string | null
          recurrence_type: string
          recurrence_until: string | null
          region: string | null
          removed_at: string | null
          removed_reason: string | null
          rsvp_requires_approval: boolean
          scope_circle_id: string | null
          scope_id: string
          scope_region_id: string | null
          scope_type: string
          slug: string
          source: string
          space_id: string | null
          starts_at: string | null
          status: string
          street: string | null
          theme: Json
          time_zone: string
          title: string
          updated_at: string
          venmo_handle: string | null
          venue_name: string | null
          visibility: string
        }
        Insert: {
          attendance_mode?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          capacity?: number | null
          category?: string
          city?: string | null
          claim_token?: string | null
          claimed_at?: string | null
          country?: string | null
          cover_image_path?: string | null
          created_at?: string | null
          currency?: string
          description?: string | null
          details?: Json
          domain_id?: string | null
          ends_at?: string | null
          energy_tag?: string | null
          featured_at?: string | null
          gallery_image_paths?: string[]
          geog?: unknown
          hide_address?: boolean
          host_id?: string | null
          host_space_id?: string | null
          id?: string
          is_cancelled?: boolean | null
          join_mode?: string
          journey_id?: string | null
          location?: string | null
          mux_playback_id?: string | null
          mux_stream_id?: string | null
          online_url?: string | null
          organizer_contact?: string | null
          organizer_name?: string | null
          parent_event_id?: string | null
          plan_id?: string | null
          postal_code?: string | null
          posted_by_profile_id?: string | null
          poster_path?: string | null
          price_cents?: number | null
          published_at?: string | null
          recurrence_rule?: string | null
          recurrence_type?: string
          recurrence_until?: string | null
          region?: string | null
          removed_at?: string | null
          removed_reason?: string | null
          rsvp_requires_approval?: boolean
          scope_circle_id?: string | null
          scope_id: string
          scope_region_id?: string | null
          scope_type: string
          slug: string
          source?: string
          space_id?: string | null
          starts_at?: string | null
          status?: string
          street?: string | null
          theme?: Json
          time_zone?: string
          title: string
          updated_at?: string
          venmo_handle?: string | null
          venue_name?: string | null
          visibility?: string
        }
        Update: {
          attendance_mode?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          capacity?: number | null
          category?: string
          city?: string | null
          claim_token?: string | null
          claimed_at?: string | null
          country?: string | null
          cover_image_path?: string | null
          created_at?: string | null
          currency?: string
          description?: string | null
          details?: Json
          domain_id?: string | null
          ends_at?: string | null
          energy_tag?: string | null
          featured_at?: string | null
          gallery_image_paths?: string[]
          geog?: unknown
          hide_address?: boolean
          host_id?: string | null
          host_space_id?: string | null
          id?: string
          is_cancelled?: boolean | null
          join_mode?: string
          journey_id?: string | null
          location?: string | null
          mux_playback_id?: string | null
          mux_stream_id?: string | null
          online_url?: string | null
          organizer_contact?: string | null
          organizer_name?: string | null
          parent_event_id?: string | null
          plan_id?: string | null
          postal_code?: string | null
          posted_by_profile_id?: string | null
          poster_path?: string | null
          price_cents?: number | null
          published_at?: string | null
          recurrence_rule?: string | null
          recurrence_type?: string
          recurrence_until?: string | null
          region?: string | null
          removed_at?: string | null
          removed_reason?: string | null
          rsvp_requires_approval?: boolean
          scope_circle_id?: string | null
          scope_id?: string
          scope_region_id?: string | null
          scope_type?: string
          slug?: string
          source?: string
          space_id?: string | null
          starts_at?: string | null
          status?: string
          street?: string | null
          theme?: Json
          time_zone?: string
          title?: string
          updated_at?: string
          venmo_handle?: string | null
          venue_name?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_host_space_id_fkey"
            columns: ["host_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_journey_id_fkey"
            columns: ["journey_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_parent_event_id_fkey"
            columns: ["parent_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_posted_by_profile_id_fkey"
            columns: ["posted_by_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_scope_circle_id_fkey"
            columns: ["scope_circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_scope_region_id_fkey"
            columns: ["scope_region_id"]
            isOneToOne: false
            referencedRelation: "nexus_regions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_draft_email_log: {
        Row: {
          draft_id: string
          id: string
          message_ref: string | null
          sent_at: string
          trigger_kind: string
        }
        Insert: {
          draft_id: string
          id?: string
          message_ref?: string | null
          sent_at?: string
          trigger_kind: string
        }
        Update: {
          draft_id?: string
          id?: string
          message_ref?: string | null
          sent_at?: string
          trigger_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "feature_draft_email_log_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "feature_drafts"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_drafts: {
        Row: {
          created_at: string
          draft: Json
          email: string
          feature: string
          finished_at: string | null
          id: string
          purge_after: string
          saved_at: string
          tz: string | null
          unsubscribed_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          draft?: Json
          email: string
          feature: string
          finished_at?: string | null
          id?: string
          purge_after?: string
          saved_at?: string
          tz?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          draft?: Json
          email?: string
          feature?: string
          finished_at?: string | null
          id?: string
          purge_after?: string
          saved_at?: string
          tz?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      fifth_seat_events: {
        Row: {
          actor_profile_id: string | null
          created_at: string
          detail: Json
          id: string
          kind: string
          seat_id: string
        }
        Insert: {
          actor_profile_id?: string | null
          created_at?: string
          detail?: Json
          id?: string
          kind: string
          seat_id: string
        }
        Update: {
          actor_profile_id?: string | null
          created_at?: string
          detail?: Json
          id?: string
          kind?: string
          seat_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fifth_seat_events_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fifth_seat_events_seat_id_fkey"
            columns: ["seat_id"]
            isOneToOne: false
            referencedRelation: "fifth_seats"
            referencedColumns: ["id"]
          },
        ]
      }
      fifth_seats: {
        Row: {
          id: string
          invited_by: string | null
          notify_ok_at: string | null
          profile_id: string
          reserved_at: string
          status: string
        }
        Insert: {
          id?: string
          invited_by?: string | null
          notify_ok_at?: string | null
          profile_id: string
          reserved_at?: string
          status?: string
        }
        Update: {
          id?: string
          invited_by?: string | null
          notify_ok_at?: string | null
          profile_id?: string
          reserved_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fifth_seats_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fifth_seats_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_transactions: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          entity_id: string
          id: string
          idempotency_key: string | null
          occurred_at: string
          profile_id: string | null
          revenue_type: string
          source_id: string | null
          source_table: string | null
          stripe_account_id: string | null
          stripe_payment_intent_id: string | null
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          entity_id: string
          id?: string
          idempotency_key?: string | null
          occurred_at?: string
          profile_id?: string | null
          revenue_type: string
          source_id?: string | null
          source_table?: string | null
          stripe_account_id?: string | null
          stripe_payment_intent_id?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          entity_id?: string
          id?: string
          idempotency_key?: string | null
          occurred_at?: string
          profile_id?: string | null
          revenue_type?: string
          source_id?: string | null
          source_table?: string | null
          stripe_account_id?: string | null
          stripe_payment_intent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "financial_transactions_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_transactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      flowweb_owner_reviews: {
        Row: {
          action_config: Json
          action_type: string
          created_at: string
          created_by: string
          enabled: boolean
          id: string
          name: string
          space_id: string
          trigger_event: string
          updated_at: string
        }
        Insert: {
          action_config: Json
          action_type: string
          created_at?: string
          created_by: string
          enabled?: boolean
          id: string
          name: string
          space_id: string
          trigger_event: string
          updated_at?: string
        }
        Update: {
          action_config?: Json
          action_type?: string
          created_at?: string
          created_by?: string
          enabled?: boolean
          id?: string
          name?: string
          space_id?: string
          trigger_event?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "flowweb_owner_reviews_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flowweb_owner_reviews_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      founding_members: {
        Row: {
          card_on_file: boolean
          charged_at: string | null
          cohort_city: string | null
          created_at: string
          id: string
          kind: string
          locked_rate_cents: number | null
          locked_take_bps: number | null
          meta: Json
          profile_id: string | null
          reserved_at: string
          space_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          card_on_file?: boolean
          charged_at?: string | null
          cohort_city?: string | null
          created_at?: string
          id?: string
          kind?: string
          locked_rate_cents?: number | null
          locked_take_bps?: number | null
          meta?: Json
          profile_id?: string | null
          reserved_at?: string
          space_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          card_on_file?: boolean
          charged_at?: string | null
          cohort_city?: string | null
          created_at?: string
          id?: string
          kind?: string
          locked_rate_cents?: number | null
          locked_take_bps?: number | null
          meta?: Json
          profile_id?: string | null
          reserved_at?: string
          space_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "founding_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "founding_members_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      friendships: {
        Row: {
          circle_id: string | null
          edge_type: string | null
          event_id: string | null
          how_met: string | null
          id: string
          introduced_by: string | null
          met_at: string | null
          met_context: string | null
          requested_at: string
          requested_by: string
          responded_at: string | null
          status: string
          user_a_id: string
          user_b_id: string
        }
        Insert: {
          circle_id?: string | null
          edge_type?: string | null
          event_id?: string | null
          how_met?: string | null
          id?: string
          introduced_by?: string | null
          met_at?: string | null
          met_context?: string | null
          requested_at?: string
          requested_by: string
          responded_at?: string | null
          status?: string
          user_a_id: string
          user_b_id: string
        }
        Update: {
          circle_id?: string | null
          edge_type?: string | null
          event_id?: string | null
          how_met?: string | null
          id?: string
          introduced_by?: string | null
          met_at?: string | null
          met_context?: string | null
          requested_at?: string
          requested_by?: string
          responded_at?: string | null
          status?: string
          user_a_id?: string
          user_b_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendships_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_introduced_by_fkey"
            columns: ["introduced_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_user_a_id_fkey"
            columns: ["user_a_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_user_b_id_fkey"
            columns: ["user_b_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      funnel_stage_links: {
        Row: {
          created_at: string
          id: string
          meta: Json
          ref_id: string | null
          ref_key: string | null
          ref_type: string
          stage_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          meta?: Json
          ref_id?: string | null
          ref_key?: string | null
          ref_type: string
          stage_id: string
        }
        Update: {
          created_at?: string
          id?: string
          meta?: Json
          ref_id?: string | null
          ref_key?: string | null
          ref_type?: string
          stage_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "funnel_stage_links_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "funnel_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      funnel_stages: {
        Row: {
          created_at: string
          funnel_id: string
          id: string
          kind: string
          label: string
          position: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          funnel_id: string
          id?: string
          kind: string
          label: string
          position?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          funnel_id?: string
          id?: string
          kind?: string
          label?: string
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "funnel_stages_funnel_id_fkey"
            columns: ["funnel_id"]
            isOneToOne: false
            referencedRelation: "funnels"
            referencedColumns: ["id"]
          },
        ]
      }
      funnels: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          goal_event: string
          id: string
          name: string
          owner_profile_id: string | null
          persona: string | null
          slug: string
          status: string
          template_key: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          goal_event?: string
          id?: string
          name: string
          owner_profile_id?: string | null
          persona?: string | null
          slug: string
          status?: string
          template_key?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          goal_event?: string
          id?: string
          name?: string
          owner_profile_id?: string | null
          persona?: string | null
          slug?: string
          status?: string
          template_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "funnels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funnels_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gem_config: {
        Row: {
          action_type: string
          daily_cap: number | null
          description: string
          gems_amount: number
          id: string
          is_active: boolean
        }
        Insert: {
          action_type: string
          daily_cap?: number | null
          description: string
          gems_amount?: number
          id?: string
          is_active?: boolean
        }
        Update: {
          action_type?: string
          daily_cap?: number | null
          description?: string
          gems_amount?: number
          id?: string
          is_active?: boolean
        }
        Relationships: []
      }
      gem_gifts: {
        Row: {
          amount: number
          created_at: string
          giver_id: string
          id: string
          recipient_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          giver_id: string
          id?: string
          recipient_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          giver_id?: string
          id?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gem_gifts_giver_id_fkey"
            columns: ["giver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gem_gifts_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gem_transactions: {
        Row: {
          action_type: string
          amount: number
          created_at: string
          id: string
          metadata: Json | null
          profile_id: string
        }
        Insert: {
          action_type: string
          amount: number
          created_at?: string
          id?: string
          metadata?: Json | null
          profile_id: string
        }
        Update: {
          action_type?: string
          amount?: number
          created_at?: string
          id?: string
          metadata?: Json | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gem_transactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      help_chunks: {
        Row: {
          category: string
          content: string
          content_hash: string
          embedding: string
          heading: string
          id: string
          slug: string
          updated_at: string
        }
        Insert: {
          category: string
          content: string
          content_hash: string
          embedding: string
          heading?: string
          id?: string
          slug: string
          updated_at?: string
        }
        Update: {
          category?: string
          content?: string
          content_hash?: string
          embedding?: string
          heading?: string
          id?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      household_bundle_invites: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          owner_profile_id: string
          responded_at: string | null
          status: string
          to_profile_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          owner_profile_id: string
          responded_at?: string | null
          status?: string
          to_profile_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          owner_profile_id?: string
          responded_at?: string | null
          status?: string
          to_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_bundle_invites_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_bundle_invites_to_profile_id_fkey"
            columns: ["to_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      housing_listings: {
        Row: {
          accessibility: Json
          address_line: string | null
          address_precision: string
          amenities: string[]
          available_from: string | null
          bathrooms: number | null
          bathrooms_shared: boolean | null
          bedrooms: number | null
          cannabis_ok: boolean | null
          deposit_cents: number | null
          details: Json
          furnished: boolean | null
          household_size: number | null
          laundry: string | null
          lease_months: number | null
          listing_id: string
          listing_type: string
          max_occupants: number | null
          min_stay_months: number | null
          move_in_costs_cents: number | null
          parking: string | null
          pets_ok: boolean | null
          preferences: Json
          property_type: string | null
          rent_cents: number | null
          room_type: string | null
          smoking_ok: boolean | null
          sqft: number | null
          utilities_included: boolean | null
        }
        Insert: {
          accessibility?: Json
          address_line?: string | null
          address_precision?: string
          amenities?: string[]
          available_from?: string | null
          bathrooms?: number | null
          bathrooms_shared?: boolean | null
          bedrooms?: number | null
          cannabis_ok?: boolean | null
          deposit_cents?: number | null
          details?: Json
          furnished?: boolean | null
          household_size?: number | null
          laundry?: string | null
          lease_months?: number | null
          listing_id: string
          listing_type: string
          max_occupants?: number | null
          min_stay_months?: number | null
          move_in_costs_cents?: number | null
          parking?: string | null
          pets_ok?: boolean | null
          preferences?: Json
          property_type?: string | null
          rent_cents?: number | null
          room_type?: string | null
          smoking_ok?: boolean | null
          sqft?: number | null
          utilities_included?: boolean | null
        }
        Update: {
          accessibility?: Json
          address_line?: string | null
          address_precision?: string
          amenities?: string[]
          available_from?: string | null
          bathrooms?: number | null
          bathrooms_shared?: boolean | null
          bedrooms?: number | null
          cannabis_ok?: boolean | null
          deposit_cents?: number | null
          details?: Json
          furnished?: boolean | null
          household_size?: number | null
          laundry?: string | null
          lease_months?: number | null
          listing_id?: string
          listing_type?: string
          max_occupants?: number | null
          min_stay_months?: number | null
          move_in_costs_cents?: number | null
          parking?: string | null
          pets_ok?: boolean | null
          preferences?: Json
          property_type?: string | null
          rent_cents?: number | null
          room_type?: string | null
          smoking_ok?: boolean | null
          sqft?: number | null
          utilities_included?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "housing_listings_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      housing_match_alerts: {
        Row: {
          counterpart_profile_id: string
          created_at: string
          kind: string
          listing_id: string | null
          recipient_profile_id: string
          score: number
        }
        Insert: {
          counterpart_profile_id: string
          created_at?: string
          kind: string
          listing_id?: string | null
          recipient_profile_id: string
          score: number
        }
        Update: {
          counterpart_profile_id?: string
          created_at?: string
          kind?: string
          listing_id?: string | null
          recipient_profile_id?: string
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "housing_match_alerts_counterpart_profile_id_fkey"
            columns: ["counterpart_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housing_match_alerts_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housing_match_alerts_recipient_profile_id_fkey"
            columns: ["recipient_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      housing_seeker_profiles: {
        Row: {
          active: boolean
          budget_max_cents: number | null
          budget_min_cents: number | null
          created_at: string
          move_in_from: string | null
          preferences: Json
          profile_id: string
          search_city: string | null
          search_lat: number | null
          search_lng: number | null
          search_radius_m: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          budget_max_cents?: number | null
          budget_min_cents?: number | null
          created_at?: string
          move_in_from?: string | null
          preferences?: Json
          profile_id: string
          search_city?: string | null
          search_lat?: number | null
          search_lng?: number | null
          search_radius_m?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          budget_max_cents?: number | null
          budget_min_cents?: number | null
          created_at?: string
          move_in_from?: string | null
          preferences?: Json
          profile_id?: string
          search_city?: string | null
          search_lat?: number | null
          search_lng?: number | null
          search_radius_m?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "housing_seeker_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hubs: {
        Row: {
          created_at: string | null
          guide_id: string | null
          id: string
          name: string
          nexus_id: string | null
          slug: string
          space_id: string | null
          status: Database["public"]["Enums"]["group_status"]
        }
        Insert: {
          created_at?: string | null
          guide_id?: string | null
          id?: string
          name: string
          nexus_id?: string | null
          slug: string
          space_id?: string | null
          status?: Database["public"]["Enums"]["group_status"]
        }
        Update: {
          created_at?: string | null
          guide_id?: string | null
          id?: string
          name?: string
          nexus_id?: string | null
          slug?: string
          space_id?: string | null
          status?: Database["public"]["Enums"]["group_status"]
        }
        Relationships: [
          {
            foreignKeyName: "hubs_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hubs_nexus_id_fkey"
            columns: ["nexus_id"]
            isOneToOne: false
            referencedRelation: "nexuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hubs_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_audit: {
        Row: {
          action: string
          actor_profile_id: string | null
          after_state: Json | null
          before_state: Json | null
          correlation_id: string | null
          created_at: string
          hunt_id: string
          id: string
          run_id: string | null
          target_id: string | null
          target_kind: string
        }
        Insert: {
          action: string
          actor_profile_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          correlation_id?: string | null
          created_at?: string
          hunt_id: string
          id?: string
          run_id?: string | null
          target_id?: string | null
          target_kind: string
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          correlation_id?: string | null
          created_at?: string
          hunt_id?: string
          id?: string
          run_id?: string | null
          target_id?: string | null
          target_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_audit_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_audit_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_audit_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "hunt_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_claims: {
        Row: {
          actor_profile_id: string
          assurance: string
          created_at: string
          evidence_id: string
          hunt_id: string
          id: string
          idempotency_key: string | null
          mission_key: string
          policy_result: Json
          reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          run_id: string
          state: string
          version_id: string
        }
        Insert: {
          actor_profile_id: string
          assurance?: string
          created_at?: string
          evidence_id: string
          hunt_id: string
          id?: string
          idempotency_key?: string | null
          mission_key: string
          policy_result?: Json
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          run_id: string
          state?: string
          version_id: string
        }
        Update: {
          actor_profile_id?: string
          assurance?: string
          created_at?: string
          evidence_id?: string
          hunt_id?: string
          id?: string
          idempotency_key?: string | null
          mission_key?: string
          policy_result?: Json
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          run_id?: string
          state?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_claims_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_claims_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_claims_run_id_hunt_id_fkey"
            columns: ["run_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_runs"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_claims_run_id_version_id_fkey"
            columns: ["run_id", "version_id"]
            isOneToOne: false
            referencedRelation: "hunt_runs"
            referencedColumns: ["id", "version_id"]
          },
          {
            foreignKeyName: "hunt_claims_version_id_mission_key_fkey"
            columns: ["version_id", "mission_key"]
            isOneToOne: false
            referencedRelation: "hunt_missions"
            referencedColumns: ["version_id", "mission_key"]
          },
        ]
      }
      hunt_command_keys: {
        Row: {
          action: string
          actor_profile_id: string
          created_at: string
          expires_at: string
          hunt_id: string | null
          idempotency_key: string
          request_hash: string
          response_ref: Json | null
        }
        Insert: {
          action: string
          actor_profile_id: string
          created_at?: string
          expires_at?: string
          hunt_id?: string | null
          idempotency_key: string
          request_hash: string
          response_ref?: Json | null
        }
        Update: {
          action?: string
          actor_profile_id?: string
          created_at?: string
          expires_at?: string
          hunt_id?: string | null
          idempotency_key?: string
          request_hash?: string
          response_ref?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_command_keys_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_command_keys_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_commerce_audit: {
        Row: {
          action: string
          actor_profile_id: string | null
          at: string
          detail: Json
          id: string
        }
        Insert: {
          action: string
          actor_profile_id?: string | null
          at?: string
          detail?: Json
          id?: string
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          at?: string
          detail?: Json
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_commerce_audit_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_commerce_intents: {
        Row: {
          attempts: number
          binding_id: string | null
          created_at: string
          id: string
          last_error: string | null
          next_attempt_at: string
          offer_id: string | null
          projected_at: string | null
          source_id: string
          source_type: string
          status: string
        }
        Insert: {
          attempts?: number
          binding_id?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          offer_id?: string | null
          projected_at?: string | null
          source_id: string
          source_type: string
          status?: string
        }
        Update: {
          attempts?: number
          binding_id?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          offer_id?: string | null
          projected_at?: string | null
          source_id?: string
          source_type?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_commerce_intents_binding_id_fkey"
            columns: ["binding_id"]
            isOneToOne: false
            referencedRelation: "hunt_pass_bindings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_commerce_intents_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "hunt_store_offers"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_commerce_state: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: boolean
          reason: string | null
          sales_open: boolean
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: boolean
          reason?: string | null
          sales_open?: boolean
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: boolean
          reason?: string | null
          sales_open?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "hunt_commerce_state_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_compensations: {
        Row: {
          appeal_state: string
          approved_by: string | null
          claim_id: string
          created_at: string
          created_by: string | null
          hunt_id: string
          id: string
          reason: string
          run_id: string
        }
        Insert: {
          appeal_state?: string
          approved_by?: string | null
          claim_id: string
          created_at?: string
          created_by?: string | null
          hunt_id: string
          id?: string
          reason: string
          run_id: string
        }
        Update: {
          appeal_state?: string
          approved_by?: string | null
          claim_id?: string
          created_at?: string
          created_by?: string | null
          hunt_id?: string
          id?: string
          reason?: string
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_compensations_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_compensations_claim_id_run_id_fkey"
            columns: ["claim_id", "run_id"]
            isOneToOne: false
            referencedRelation: "hunt_claims"
            referencedColumns: ["id", "run_id"]
          },
          {
            foreignKeyName: "hunt_compensations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_compensations_run_id_hunt_id_fkey"
            columns: ["run_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_runs"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_consent_events: {
        Row: {
          channel: string
          consent_version: string
          created_at: string
          event: string
          event_key: string
          hunt_id: string | null
          id: string
          occurred_at: string
          profile_id: string
          purpose: string
          source: string
          space_id: string
        }
        Insert: {
          channel?: string
          consent_version: string
          created_at?: string
          event: string
          event_key: string
          hunt_id?: string | null
          id?: string
          occurred_at?: string
          profile_id: string
          purpose?: string
          source: string
          space_id: string
        }
        Update: {
          channel?: string
          consent_version?: string
          created_at?: string
          event?: string
          event_key?: string
          hunt_id?: string | null
          id?: string
          occurred_at?: string
          profile_id?: string
          purpose?: string
          source?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_consent_events_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_consent_events_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_consent_events_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_contact_suppressions: {
        Row: {
          channel: string
          contact_hash: string | null
          created_at: string
          id: string
          lifted_at: string | null
          profile_id: string | null
          reason: string
          space_id: string | null
        }
        Insert: {
          channel?: string
          contact_hash?: string | null
          created_at?: string
          id?: string
          lifted_at?: string | null
          profile_id?: string | null
          reason: string
          space_id?: string | null
        }
        Update: {
          channel?: string
          contact_hash?: string | null
          created_at?: string
          id?: string
          lifted_at?: string | null
          profile_id?: string | null
          reason?: string
          space_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_contact_suppressions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_contact_suppressions_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_deliveries: {
        Row: {
          consumer: string
          delivered_at: string
          event_id: string
          provider_ref: string | null
          semantic_key: string
        }
        Insert: {
          consumer: string
          delivered_at?: string
          event_id: string
          provider_ref?: string | null
          semantic_key: string
        }
        Update: {
          consumer?: string
          delivered_at?: string
          event_id?: string
          provider_ref?: string | null
          semantic_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_deliveries_consumer_event_id_fkey"
            columns: ["consumer", "event_id"]
            isOneToOne: true
            referencedRelation: "hunt_outbox"
            referencedColumns: ["consumer", "event_id"]
          },
        ]
      }
      hunt_donation_asks: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          beneficiary_space_id: string
          created_at: string
          enabled: boolean
          headline: string | null
          hunt_id: string
          id: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          beneficiary_space_id: string
          created_at?: string
          enabled?: boolean
          headline?: string | null
          hunt_id: string
          id?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          beneficiary_space_id?: string
          created_at?: string
          enabled?: boolean
          headline?: string | null
          hunt_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_donation_asks_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_donation_asks_beneficiary_space_id_fkey"
            columns: ["beneficiary_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_donation_asks_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: true
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_donation_gifts: {
        Row: {
          amount_minor: number
          ask_id: string
          consent_named: boolean
          created_at: string
          currency: string
          donation_id: string
          id: string
          refunded_minor: number
          settled_at: string | null
          status: string
        }
        Insert: {
          amount_minor: number
          ask_id: string
          consent_named?: boolean
          created_at?: string
          currency: string
          donation_id: string
          id?: string
          refunded_minor?: number
          settled_at?: string | null
          status?: string
        }
        Update: {
          amount_minor?: number
          ask_id?: string
          consent_named?: boolean
          created_at?: string
          currency?: string
          donation_id?: string
          id?: string
          refunded_minor?: number
          settled_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_donation_gifts_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "hunt_donation_asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_donation_gifts_donation_id_fkey"
            columns: ["donation_id"]
            isOneToOne: true
            referencedRelation: "space_donations"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_entitlement_events: {
        Row: {
          at: string
          detail: Json
          entitlement_id: string
          id: string
          kind: string
          ref: string
        }
        Insert: {
          at?: string
          detail?: Json
          entitlement_id: string
          id?: string
          kind: string
          ref: string
        }
        Update: {
          at?: string
          detail?: Json
          entitlement_id?: string
          id?: string
          kind?: string
          ref?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_entitlement_events_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "hunt_entitlements"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_entitlements: {
        Row: {
          activated_at: string | null
          benefit_code: string
          binding_id: string | null
          binding_revision: number
          consumed_at: string | null
          consumed_by: string | null
          created_at: string
          hunt_id: string
          id: string
          offer_id: string | null
          profile_id: string | null
          revoke_reason: string | null
          revoked_at: string | null
          seller_space_id: string
          semantic_key: string
          source_id: string
          source_seq: number
          source_type: string
          state: string
          suspended_from: string | null
          unit_key: string
        }
        Insert: {
          activated_at?: string | null
          benefit_code: string
          binding_id?: string | null
          binding_revision: number
          consumed_at?: string | null
          consumed_by?: string | null
          created_at?: string
          hunt_id: string
          id?: string
          offer_id?: string | null
          profile_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          seller_space_id: string
          semantic_key: string
          source_id: string
          source_seq?: number
          source_type: string
          state?: string
          suspended_from?: string | null
          unit_key: string
        }
        Update: {
          activated_at?: string | null
          benefit_code?: string
          binding_id?: string | null
          binding_revision?: number
          consumed_at?: string | null
          consumed_by?: string | null
          created_at?: string
          hunt_id?: string
          id?: string
          offer_id?: string | null
          profile_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          seller_space_id?: string
          semantic_key?: string
          source_id?: string
          source_seq?: number
          source_type?: string
          state?: string
          suspended_from?: string | null
          unit_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_entitlements_binding_id_hunt_id_fkey"
            columns: ["binding_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_pass_bindings"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_entitlements_consumed_by_fkey"
            columns: ["consumed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_entitlements_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_entitlements_offer_id_hunt_id_fkey"
            columns: ["offer_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_store_offers"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_entitlements_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_entitlements_seller_space_id_fkey"
            columns: ["seller_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_leads: {
        Row: {
          consent_version: string
          first_hunt_id: string | null
          last_event_id: string | null
          opted_in_at: string | null
          profile_id: string
          space_id: string
          state: string
          updated_at: string
        }
        Insert: {
          consent_version: string
          first_hunt_id?: string | null
          last_event_id?: string | null
          opted_in_at?: string | null
          profile_id: string
          space_id: string
          state: string
          updated_at?: string
        }
        Update: {
          consent_version?: string
          first_hunt_id?: string | null
          last_event_id?: string | null
          opted_in_at?: string | null
          profile_id?: string
          space_id?: string
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_leads_first_hunt_id_fkey"
            columns: ["first_hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_leads_last_event_id_fkey"
            columns: ["last_event_id"]
            isOneToOne: false
            referencedRelation: "hunt_consent_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_leads_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_leads_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_mission_placements: {
        Row: {
          evidence_policy: Json
          hunt_id: string
          mission_key: string
          placement_id: string
          venue_space_id: string | null
          version_id: string
        }
        Insert: {
          evidence_policy?: Json
          hunt_id: string
          mission_key: string
          placement_id: string
          venue_space_id?: string | null
          version_id: string
        }
        Update: {
          evidence_policy?: Json
          hunt_id?: string
          mission_key?: string
          placement_id?: string
          venue_space_id?: string | null
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_mission_placements_placement_id_hunt_id_fkey"
            columns: ["placement_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_placements"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_mission_placements_venue_space_id_fkey"
            columns: ["venue_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_mission_placements_version_id_hunt_id_fkey"
            columns: ["version_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_versions"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_mission_placements_version_id_mission_key_fkey"
            columns: ["version_id", "mission_key"]
            isOneToOne: false
            referencedRelation: "hunt_missions"
            referencedColumns: ["version_id", "mission_key"]
          },
        ]
      }
      hunt_missions: {
        Row: {
          answer_hash: string | null
          choice_group: string | null
          closes_at: string | null
          fallback_group: string | null
          hunt_id: string
          kind: string
          locked_teaser: string | null
          max_credits: number
          mission_key: string
          opens_at: string | null
          required_assurance: string
          title: string
          version_id: string
          visible_body: string | null
        }
        Insert: {
          answer_hash?: string | null
          choice_group?: string | null
          closes_at?: string | null
          fallback_group?: string | null
          hunt_id: string
          kind?: string
          locked_teaser?: string | null
          max_credits?: number
          mission_key: string
          opens_at?: string | null
          required_assurance?: string
          title: string
          version_id: string
          visible_body?: string | null
        }
        Update: {
          answer_hash?: string | null
          choice_group?: string | null
          closes_at?: string | null
          fallback_group?: string | null
          hunt_id?: string
          kind?: string
          locked_teaser?: string | null
          max_credits?: number
          mission_key?: string
          opens_at?: string | null
          required_assurance?: string
          title?: string
          version_id?: string
          visible_body?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_missions_version_id_hunt_id_fkey"
            columns: ["version_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_versions"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_nodes: {
        Row: {
          created_at: string
          custodian_profile_id: string | null
          custodian_space_id: string | null
          hunt_id: string
          id: string
          node_id: string | null
          safe_descriptor: string | null
        }
        Insert: {
          created_at?: string
          custodian_profile_id?: string | null
          custodian_space_id?: string | null
          hunt_id: string
          id?: string
          node_id?: string | null
          safe_descriptor?: string | null
        }
        Update: {
          created_at?: string
          custodian_profile_id?: string | null
          custodian_space_id?: string | null
          hunt_id?: string
          id?: string
          node_id?: string | null
          safe_descriptor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_nodes_custodian_profile_id_fkey"
            columns: ["custodian_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_nodes_custodian_space_id_fkey"
            columns: ["custodian_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_nodes_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_nodes_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_outbox: {
        Row: {
          aggregate_id: string
          aggregate_kind: string
          aggregate_revision: number
          attempts: number
          available_at: string
          completed_at: string | null
          consumer: string
          created_at: string
          event_id: string
          event_type: string
          event_version: number
          hunt_id: string
          id: string
          last_error: string | null
          lease_token: string | null
          leased_until: string | null
          max_attempts: number
          payload: Json
          semantic_key: string
          status: string
        }
        Insert: {
          aggregate_id: string
          aggregate_kind: string
          aggregate_revision?: number
          attempts?: number
          available_at?: string
          completed_at?: string | null
          consumer: string
          created_at?: string
          event_id: string
          event_type: string
          event_version?: number
          hunt_id: string
          id?: string
          last_error?: string | null
          lease_token?: string | null
          leased_until?: string | null
          max_attempts?: number
          payload?: Json
          semantic_key: string
          status?: string
        }
        Update: {
          aggregate_id?: string
          aggregate_kind?: string
          aggregate_revision?: number
          attempts?: number
          available_at?: string
          completed_at?: string | null
          consumer?: string
          created_at?: string
          event_id?: string
          event_type?: string
          event_version?: number
          hunt_id?: string
          id?: string
          last_error?: string | null
          lease_token?: string | null
          leased_until?: string | null
          max_attempts?: number
          payload?: Json
          semantic_key?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_outbox_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_partners: {
        Row: {
          accepted_by: string | null
          effective_at: string | null
          hunt_id: string
          invited_at: string
          invited_by: string | null
          invitee_profile_id: string | null
          permitted_roles: string[]
          revoked_at: string | null
          space_id: string
          status: string
          terms_version: string | null
        }
        Insert: {
          accepted_by?: string | null
          effective_at?: string | null
          hunt_id: string
          invited_at?: string
          invited_by?: string | null
          invitee_profile_id?: string | null
          permitted_roles?: string[]
          revoked_at?: string | null
          space_id: string
          status?: string
          terms_version?: string | null
        }
        Update: {
          accepted_by?: string | null
          effective_at?: string | null
          hunt_id?: string
          invited_at?: string
          invited_by?: string | null
          invitee_profile_id?: string | null
          permitted_roles?: string[]
          revoked_at?: string | null
          space_id?: string
          status?: string
          terms_version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_partners_accepted_by_fkey"
            columns: ["accepted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_partners_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_partners_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_partners_invitee_profile_id_fkey"
            columns: ["invitee_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_partners_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_pass_bindings: {
        Row: {
          benefit_codes: string[]
          created_at: string
          created_by: string | null
          event_id: string
          hunt_id: string
          id: string
          retired_at: string | null
          revision: number
          seller_space_id: string
          status: string
          ticket_type_id: string
          version_id: string
        }
        Insert: {
          benefit_codes: string[]
          created_at?: string
          created_by?: string | null
          event_id: string
          hunt_id: string
          id?: string
          retired_at?: string | null
          revision?: number
          seller_space_id: string
          status?: string
          ticket_type_id: string
          version_id: string
        }
        Update: {
          benefit_codes?: string[]
          created_at?: string
          created_by?: string | null
          event_id?: string
          hunt_id?: string
          id?: string
          retired_at?: string | null
          revision?: number
          seller_space_id?: string
          status?: string
          ticket_type_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_pass_bindings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_pass_bindings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_pass_bindings_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_pass_bindings_seller_space_id_fkey"
            columns: ["seller_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_pass_bindings_ticket_type_id_fkey"
            columns: ["ticket_type_id"]
            isOneToOne: false
            referencedRelation: "event_ticket_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_pass_bindings_version_id_hunt_id_fkey"
            columns: ["version_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_versions"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_placements: {
        Row: {
          credential_key_id: string | null
          health_status: string
          hunt_id: string
          hunt_node_id: string
          id: string
          issued_at: string
          medium: string
          revoked_at: string | null
          slug: string
        }
        Insert: {
          credential_key_id?: string | null
          health_status?: string
          hunt_id: string
          hunt_node_id: string
          id?: string
          issued_at?: string
          medium: string
          revoked_at?: string | null
          slug: string
        }
        Update: {
          credential_key_id?: string | null
          health_status?: string
          hunt_id?: string
          hunt_node_id?: string
          id?: string
          issued_at?: string
          medium?: string
          revoked_at?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_placements_hunt_node_id_hunt_id_fkey"
            columns: ["hunt_node_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_nodes"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_privacy_requests: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          kind: string
          profile_id: string | null
          request_key: string
          state: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          kind: string
          profile_id?: string | null
          request_key: string
          state?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          kind?: string
          profile_id?: string | null
          request_key?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_privacy_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_progress: {
        Row: {
          accepted_at: string
          credited_claim_id: string
          disposition: string
          hunt_id: string
          mission_key: string
          revision: number
          run_id: string
          version_id: string
        }
        Insert: {
          accepted_at?: string
          credited_claim_id: string
          disposition?: string
          hunt_id: string
          mission_key: string
          revision?: number
          run_id: string
          version_id: string
        }
        Update: {
          accepted_at?: string
          credited_claim_id?: string
          disposition?: string
          hunt_id?: string
          mission_key?: string
          revision?: number
          run_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_progress_credited_claim_id_run_id_fkey"
            columns: ["credited_claim_id", "run_id"]
            isOneToOne: false
            referencedRelation: "hunt_claims"
            referencedColumns: ["id", "run_id"]
          },
          {
            foreignKeyName: "hunt_progress_run_id_hunt_id_fkey"
            columns: ["run_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_runs"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_progress_version_id_mission_key_fkey"
            columns: ["version_id", "mission_key"]
            isOneToOne: false
            referencedRelation: "hunt_missions"
            referencedColumns: ["version_id", "mission_key"]
          },
        ]
      }
      hunt_reconciliation: {
        Row: {
          currency: string
          entitlement_count: number
          expected_amount_minor: number
          fee_minor: number
          first_seen_at: string
          id: string
          last_checked_at: string
          note: string | null
          provider_amount_minor: number | null
          refunded_minor: number
          seller_space_id: string
          source_id: string
          source_type: string
          status: string
          transfer_minor: number | null
        }
        Insert: {
          currency: string
          entitlement_count?: number
          expected_amount_minor: number
          fee_minor?: number
          first_seen_at?: string
          id?: string
          last_checked_at?: string
          note?: string | null
          provider_amount_minor?: number | null
          refunded_minor?: number
          seller_space_id: string
          source_id: string
          source_type: string
          status?: string
          transfer_minor?: number | null
        }
        Update: {
          currency?: string
          entitlement_count?: number
          expected_amount_minor?: number
          fee_minor?: number
          first_seen_at?: string
          id?: string
          last_checked_at?: string
          note?: string | null
          provider_amount_minor?: number | null
          refunded_minor?: number
          seller_space_id?: string
          source_id?: string
          source_type?: string
          status?: string
          transfer_minor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_reconciliation_seller_space_id_fkey"
            columns: ["seller_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_refund_cases: {
        Row: {
          amount_minor: number | null
          currency: string | null
          id: string
          kind: string
          opened_at: string
          ref: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          source_id: string
          source_type: string
          status: string
          unit_key: string | null
        }
        Insert: {
          amount_minor?: number | null
          currency?: string | null
          id?: string
          kind: string
          opened_at?: string
          ref: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          source_id: string
          source_type: string
          status?: string
          unit_key?: string | null
        }
        Update: {
          amount_minor?: number | null
          currency?: string | null
          id?: string
          kind?: string
          opened_at?: string
          ref?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          source_id?: string
          source_type?: string
          status?: string
          unit_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_refund_cases_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_reports: {
        Row: {
          created_at: string
          details: string
          hunt_id: string
          id: string
          reason: string
          reporter_profile_id: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          state: string
        }
        Insert: {
          created_at?: string
          details?: string
          hunt_id: string
          id?: string
          reason: string
          reporter_profile_id: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          state?: string
        }
        Update: {
          created_at?: string
          details?: string
          hunt_id?: string
          id?: string
          reason?: string
          reporter_profile_id?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_reports_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_reports_reporter_profile_id_fkey"
            columns: ["reporter_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_reward_grants: {
        Row: {
          expires_at: string | null
          grant_key: string
          granted_at: string
          hunt_id: string
          id: string
          profile_id: string
          redeemed_at: string | null
          redeemed_by: string | null
          redeemed_venue_space_id: string | null
          reward_id: string
          run_id: string
          state: string
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          expires_at?: string | null
          grant_key: string
          granted_at?: string
          hunt_id: string
          id?: string
          profile_id: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          redeemed_venue_space_id?: string | null
          reward_id: string
          run_id: string
          state?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          expires_at?: string | null
          grant_key?: string
          granted_at?: string
          hunt_id?: string
          id?: string
          profile_id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          redeemed_venue_space_id?: string | null
          reward_id?: string
          run_id?: string
          state?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_reward_grants_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_reward_grants_redeemed_by_fkey"
            columns: ["redeemed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_reward_grants_reward_id_hunt_id_fkey"
            columns: ["reward_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_rewards"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_reward_grants_run_id_hunt_id_fkey"
            columns: ["run_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_runs"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_rewards: {
        Row: {
          created_at: string
          eligibility: Json
          granted_count: number
          hunt_id: string
          id: string
          kind: string
          per_player_limit: number
          retired_at: string | null
          reward_key: string
          stock: number | null
          stock_terms: string
          title: string
          version_id: string
        }
        Insert: {
          created_at?: string
          eligibility?: Json
          granted_count?: number
          hunt_id: string
          id?: string
          kind?: string
          per_player_limit?: number
          retired_at?: string | null
          reward_key: string
          stock?: number | null
          stock_terms?: string
          title: string
          version_id: string
        }
        Update: {
          created_at?: string
          eligibility?: Json
          granted_count?: number
          hunt_id?: string
          id?: string
          kind?: string
          per_player_limit?: number
          retired_at?: string | null
          reward_key?: string
          stock?: number | null
          stock_terms?: string
          title?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_rewards_version_id_hunt_id_fkey"
            columns: ["version_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_versions"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_roles: {
        Row: {
          expires_at: string | null
          granted_at: string
          granted_by: string | null
          hunt_id: string
          id: string
          profile_id: string
          revoked_at: string | null
          role: string
        }
        Insert: {
          expires_at?: string | null
          granted_at?: string
          granted_by?: string | null
          hunt_id: string
          id?: string
          profile_id: string
          revoked_at?: string | null
          role: string
        }
        Update: {
          expires_at?: string | null
          granted_at?: string
          granted_by?: string | null
          hunt_id?: string
          id?: string
          profile_id?: string
          revoked_at?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_roles_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_roles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_rule_group_members: {
        Row: {
          group_id: string
          member_mission_key: string
          version_id: string
        }
        Insert: {
          group_id: string
          member_mission_key: string
          version_id: string
        }
        Update: {
          group_id?: string
          member_mission_key?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_rule_group_members_group_id_version_id_fkey"
            columns: ["group_id", "version_id"]
            isOneToOne: false
            referencedRelation: "hunt_rule_groups"
            referencedColumns: ["id", "version_id"]
          },
          {
            foreignKeyName: "hunt_rule_group_members_version_id_member_mission_key_fkey"
            columns: ["version_id", "member_mission_key"]
            isOneToOne: false
            referencedRelation: "hunt_missions"
            referencedColumns: ["version_id", "mission_key"]
          },
        ]
      }
      hunt_rule_groups: {
        Row: {
          group_key: string | null
          hunt_id: string
          id: string
          logic: string
          min_count: number | null
          target_finish: boolean
          target_mission_key: string | null
          version_id: string
        }
        Insert: {
          group_key?: string | null
          hunt_id: string
          id?: string
          logic: string
          min_count?: number | null
          target_finish?: boolean
          target_mission_key?: string | null
          version_id: string
        }
        Update: {
          group_key?: string | null
          hunt_id?: string
          id?: string
          logic?: string
          min_count?: number | null
          target_finish?: boolean
          target_mission_key?: string | null
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_rule_groups_version_id_hunt_id_fkey"
            columns: ["version_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_versions"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_rule_groups_version_id_target_mission_key_fkey"
            columns: ["version_id", "target_mission_key"]
            isOneToOne: false
            referencedRelation: "hunt_missions"
            referencedColumns: ["version_id", "mission_key"]
          },
        ]
      }
      hunt_runs: {
        Row: {
          attempt_no: number
          completed_at: string | null
          hunt_id: string
          id: string
          last_activity_at: string
          revision: number
          started_at: string
          state: string
          subject_profile_id: string
          version_id: string
        }
        Insert: {
          attempt_no?: number
          completed_at?: string | null
          hunt_id: string
          id?: string
          last_activity_at?: string
          revision?: number
          started_at?: string
          state?: string
          subject_profile_id: string
          version_id: string
        }
        Update: {
          attempt_no?: number
          completed_at?: string | null
          hunt_id?: string
          id?: string
          last_activity_at?: string
          revision?: number
          started_at?: string
          state?: string
          subject_profile_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_runs_subject_profile_id_fkey"
            columns: ["subject_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_runs_version_id_hunt_id_fkey"
            columns: ["version_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_versions"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_sponsor_agreements: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          cap_cents: number
          created_at: string
          hunt_id: string
          id: string
          pledge_denominator: number
          pledge_numerator: number
          sponsor_label: string
          status: string
          threshold: number
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          cap_cents: number
          created_at?: string
          hunt_id: string
          id?: string
          pledge_denominator: number
          pledge_numerator: number
          sponsor_label: string
          status?: string
          threshold: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          cap_cents?: number
          created_at?: string
          hunt_id?: string
          id?: string
          pledge_denominator?: number
          pledge_numerator?: number
          sponsor_label?: string
          status?: string
          threshold?: number
        }
        Relationships: [
          {
            foreignKeyName: "hunt_sponsor_agreements_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_sponsor_agreements_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: true
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_sponsor_settlements: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          invoice_ref: string | null
          paid_at: string | null
          provider_ref: string | null
          snapshot_id: string
          status: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          invoice_ref?: string | null
          paid_at?: string | null
          provider_ref?: string | null
          snapshot_id: string
          status?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          invoice_ref?: string | null
          paid_at?: string | null
          provider_ref?: string | null
          snapshot_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_sponsor_settlements_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: true
            referencedRelation: "hunt_sponsor_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_sponsor_snapshots: {
        Row: {
          agreement_id: string
          frozen_at: string
          hunt_ends_at: string
          id: string
          owed_cents: number
          qualification_keys: string[]
        }
        Insert: {
          agreement_id: string
          frozen_at?: string
          hunt_ends_at: string
          id?: string
          owed_cents: number
          qualification_keys: string[]
        }
        Update: {
          agreement_id?: string
          frozen_at?: string
          hunt_ends_at?: string
          id?: string
          owed_cents?: number
          qualification_keys?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "hunt_sponsor_snapshots_agreement_id_fkey"
            columns: ["agreement_id"]
            isOneToOne: true
            referencedRelation: "hunt_sponsor_agreements"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_staff_nonces: {
        Row: {
          consumed_at: string
          consumed_by: string | null
          expires_at: string
          hunt_id: string
          nonce: string
          placement_id: string
          run_id: string
          venue_space_id: string
        }
        Insert: {
          consumed_at?: string
          consumed_by?: string | null
          expires_at: string
          hunt_id: string
          nonce: string
          placement_id: string
          run_id: string
          venue_space_id: string
        }
        Update: {
          consumed_at?: string
          consumed_by?: string | null
          expires_at?: string
          hunt_id?: string
          nonce?: string
          placement_id?: string
          run_id?: string
          venue_space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_staff_nonces_consumed_by_fkey"
            columns: ["consumed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_staff_nonces_placement_id_hunt_id_fkey"
            columns: ["placement_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_placements"
            referencedColumns: ["id", "hunt_id"]
          },
          {
            foreignKeyName: "hunt_staff_nonces_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "hunt_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_staff_nonces_venue_space_id_fkey"
            columns: ["venue_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_store_offers: {
        Row: {
          approved_by: string | null
          benefit_code: string | null
          created_at: string
          hunt_id: string
          id: string
          product_id: string
          requires_state: string
          seller_space_id: string
          status: string
          variant_id: string | null
          withdrawn_at: string | null
        }
        Insert: {
          approved_by?: string | null
          benefit_code?: string | null
          created_at?: string
          hunt_id: string
          id?: string
          product_id: string
          requires_state?: string
          seller_space_id: string
          status?: string
          variant_id?: string | null
          withdrawn_at?: string | null
        }
        Update: {
          approved_by?: string | null
          benefit_code?: string | null
          created_at?: string
          hunt_id?: string
          id?: string
          product_id?: string
          requires_state?: string
          seller_space_id?: string
          status?: string
          variant_id?: string | null
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hunt_store_offers_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_store_offers_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_store_offers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_store_offers_seller_space_id_fkey"
            columns: ["seller_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_store_offers_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "commerce_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_team_awards: {
        Row: {
          allocated_at: string
          award_key: string
          hunt_id: string
          position: number
          profile_id: string
          team_id: string
          units: number
        }
        Insert: {
          allocated_at?: string
          award_key: string
          hunt_id: string
          position: number
          profile_id: string
          team_id: string
          units: number
        }
        Update: {
          allocated_at?: string
          award_key?: string
          hunt_id?: string
          position?: number
          profile_id?: string
          team_id?: string
          units?: number
        }
        Relationships: [
          {
            foreignKeyName: "hunt_team_awards_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_team_awards_team_id_hunt_id_fkey"
            columns: ["team_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_teams"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_team_members: {
        Row: {
          hunt_id: string
          joined_at: string
          left_at: string | null
          profile_id: string
          role: string
          team_id: string
        }
        Insert: {
          hunt_id: string
          joined_at?: string
          left_at?: string | null
          profile_id: string
          role?: string
          team_id: string
        }
        Update: {
          hunt_id?: string
          joined_at?: string
          left_at?: string | null
          profile_id?: string
          role?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_team_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_team_members_team_id_hunt_id_fkey"
            columns: ["team_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_teams"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_teams: {
        Row: {
          created_at: string
          created_by: string | null
          hunt_id: string
          id: string
          invite_hash: string | null
          locked_at: string | null
          max_members: number
          name: string
          run_id: string | null
          state: string
          version_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          hunt_id: string
          id?: string
          invite_hash?: string | null
          locked_at?: string | null
          max_members?: number
          name: string
          run_id?: string | null
          state?: string
          version_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          hunt_id?: string
          id?: string
          invite_hash?: string | null
          locked_at?: string | null
          max_members?: number
          name?: string
          run_id?: string | null
          state?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_teams_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_teams_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: true
            referencedRelation: "hunt_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_teams_version_id_hunt_id_fkey"
            columns: ["version_id", "hunt_id"]
            isOneToOne: false
            referencedRelation: "hunt_versions"
            referencedColumns: ["id", "hunt_id"]
          },
        ]
      }
      hunt_versions: {
        Row: {
          content_hash: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          hunt_id: string
          id: string
          policy: Json
          published_at: string | null
          schema_version: number
          starts_at: string | null
          status: string
          timezone: string
          version_no: number
        }
        Insert: {
          content_hash?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          hunt_id: string
          id?: string
          policy?: Json
          published_at?: string | null
          schema_version?: number
          starts_at?: string | null
          status?: string
          timezone?: string
          version_no: number
        }
        Update: {
          content_hash?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          hunt_id?: string
          id?: string
          policy?: Json
          published_at?: string | null
          schema_version?: number
          starts_at?: string | null
          status?: string
          timezone?: string
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "hunt_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_versions_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "hunts"
            referencedColumns: ["id"]
          },
        ]
      }
      hunts: {
        Row: {
          created_at: string
          created_by: string | null
          current_version_id: string | null
          id: string
          owner_profile_id: string | null
          owner_space_id: string | null
          revision: number
          slug: string
          status: string
          updated_at: string
          visibility: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          current_version_id?: string | null
          id?: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          revision?: number
          slug: string
          status?: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          current_version_id?: string | null
          id?: string
          owner_profile_id?: string | null
          owner_space_id?: string | null
          revision?: number
          slug?: string
          status?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunts_current_version_same_hunt_fkey"
            columns: ["id", "current_version_id"]
            isOneToOne: false
            referencedRelation: "hunt_versions"
            referencedColumns: ["hunt_id", "id"]
          },
          {
            foreignKeyName: "hunts_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunts_owner_space_id_fkey"
            columns: ["owner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      interaction_events: {
        Row: {
          created_at: string
          id: number
          kind: string
          occurred_at: string
          path: string | null
          profile_id: string | null
          props: Json
          session_id: string | null
          surface: string | null
        }
        Insert: {
          created_at?: string
          id?: never
          kind: string
          occurred_at?: string
          path?: string | null
          profile_id?: string | null
          props?: Json
          session_id?: string | null
          surface?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          kind?: string
          occurred_at?: string
          path?: string | null
          profile_id?: string | null
          props?: Json
          session_id?: string | null
          surface?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interaction_events_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      introductions: {
        Row: {
          connected_at: string | null
          created_at: string
          id: string
          introducer_id: string
          note: string | null
          person_a_id: string
          person_b_id: string
          rewarded: boolean
          status: string
        }
        Insert: {
          connected_at?: string | null
          created_at?: string
          id?: string
          introducer_id: string
          note?: string | null
          person_a_id: string
          person_b_id: string
          rewarded?: boolean
          status?: string
        }
        Update: {
          connected_at?: string | null
          created_at?: string
          id?: string
          introducer_id?: string
          note?: string | null
          person_a_id?: string
          person_b_id?: string
          rewarded?: boolean
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "introductions_introducer_id_fkey"
            columns: ["introducer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introductions_person_a_id_fkey"
            columns: ["person_a_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introductions_person_b_id_fkey"
            columns: ["person_b_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_links: {
        Row: {
          circle_id: string
          created_at: string
          created_by: string
          expires_at: string | null
          id: string
          is_active: boolean
          max_uses: number
          token: string
          used_count: number
        }
        Insert: {
          circle_id: string
          created_at?: string
          created_by: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number
          token: string
          used_count?: number
        }
        Update: {
          circle_id?: string
          created_at?: string
          created_by?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number
          token?: string
          used_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "invite_links_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invite_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      item_comments: {
        Row: {
          author_profile_id: string | null
          body: string
          created_at: string
          id: string
          removed_at: string | null
          removed_by: string | null
          space_id: string
          subject_id: string
          subject_type: string
        }
        Insert: {
          author_profile_id?: string | null
          body: string
          created_at?: string
          id?: string
          removed_at?: string | null
          removed_by?: string | null
          space_id: string
          subject_id: string
          subject_type: string
        }
        Update: {
          author_profile_id?: string | null
          body?: string
          created_at?: string
          id?: string
          removed_at?: string | null
          removed_by?: string | null
          space_id?: string
          subject_id?: string
          subject_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "item_comments_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_completions: {
        Row: {
          completed_at: string
          id: string
          journey_id: string
          profile_id: string
          season: number
        }
        Insert: {
          completed_at?: string
          id?: string
          journey_id: string
          profile_id: string
          season: number
        }
        Update: {
          completed_at?: string
          id?: string
          journey_id?: string
          profile_id?: string
          season?: number
        }
        Relationships: [
          {
            foreignKeyName: "journey_completions_journey_id_fkey"
            columns: ["journey_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_completions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_drip_sends: {
        Row: {
          claimed_at: string
          created_at: string
          enrollment_id: string
          id: string
          phase_index: number
          plan_id: string
          profile_id: string
          sent_at: string | null
          status: string
        }
        Insert: {
          claimed_at?: string
          created_at?: string
          enrollment_id: string
          id?: string
          phase_index: number
          plan_id: string
          profile_id: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          claimed_at?: string
          created_at?: string
          enrollment_id?: string
          id?: string
          phase_index?: number
          plan_id?: string
          profile_id?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "journey_drip_sends_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "journey_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_drip_sends_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_drip_sends_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_enrollments: {
        Row: {
          completed_at: string | null
          completion_policy: Json | null
          created_at: string
          id: string
          order_id: string | null
          plan_id: string
          profile_id: string
          run_id: string | null
          started_at: string
        }
        Insert: {
          completed_at?: string | null
          completion_policy?: Json | null
          created_at?: string
          id?: string
          order_id?: string | null
          plan_id: string
          profile_id: string
          run_id?: string | null
          started_at?: string
        }
        Update: {
          completed_at?: string | null
          completion_policy?: Json | null
          created_at?: string
          id?: string
          order_id?: string | null
          plan_id?: string
          profile_id?: string
          run_id?: string | null
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "journey_enrollments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_enrollments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_enrollments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_enrollments_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "journey_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_lesson_progress: {
        Row: {
          completed_at: string
          id: string
          item_id: string
          last_position: number | null
          plan_id: string
          profile_id: string
        }
        Insert: {
          completed_at?: string
          id?: string
          item_id: string
          last_position?: number | null
          plan_id: string
          profile_id: string
        }
        Update: {
          completed_at?: string
          id?: string
          item_id?: string
          last_position?: number | null
          plan_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "journey_lesson_progress_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "journey_plan_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_lesson_progress_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_lesson_progress_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_phase_events: {
        Row: {
          created_at: string
          event_id: string
          id: string
          kind: string
          phase_id: string
          run_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          kind: string
          phase_id: string
          run_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          kind?: string
          phase_id?: string
          run_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "journey_phase_events_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_phase_events_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "journey_plan_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_phase_events_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "journey_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_plan_adoptions: {
        Row: {
          active: boolean
          adopted_at: string
          id: string
          order_id: string | null
          plan_id: string
          profile_id: string
        }
        Insert: {
          active?: boolean
          adopted_at?: string
          id?: string
          order_id?: string | null
          plan_id: string
          profile_id: string
        }
        Update: {
          active?: boolean
          adopted_at?: string
          id?: string
          order_id?: string | null
          plan_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "journey_plan_adoptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_adoptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_adoptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_plan_guides: {
        Row: {
          added_by: string | null
          created_at: string
          id: string
          plan_id: string
          profile_id: string
          sort_order: number
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          id?: string
          plan_id: string
          profile_id: string
          sort_order?: number
        }
        Update: {
          added_by?: string | null
          created_at?: string
          id?: string
          plan_id?: string
          profile_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "journey_plan_guides_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_guides_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_guides_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_plan_items: {
        Row: {
          block_type: string
          body: string | null
          cadence: string | null
          domain_id: string | null
          est_minutes: number | null
          id: string
          media: Json
          note: string | null
          parent_id: string | null
          plan_id: string
          practice_id: string | null
          required: boolean
          settings: Json
          sort_order: number
          title: string | null
        }
        Insert: {
          block_type?: string
          body?: string | null
          cadence?: string | null
          domain_id?: string | null
          est_minutes?: number | null
          id?: string
          media?: Json
          note?: string | null
          parent_id?: string | null
          plan_id: string
          practice_id?: string | null
          required?: boolean
          settings?: Json
          sort_order?: number
          title?: string | null
        }
        Update: {
          block_type?: string
          body?: string | null
          cadence?: string | null
          domain_id?: string | null
          est_minutes?: number | null
          id?: string
          media?: Json
          note?: string | null
          parent_id?: string | null
          plan_id?: string
          practice_id?: string | null
          required?: boolean
          settings?: Json
          sort_order?: number
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journey_plan_items_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_items_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "journey_plan_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_items_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_items_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_items_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_plan_space_shares: {
        Row: {
          created_at: string
          id: string
          invited_by_space_id: string | null
          plan_id: string
          requested_by: string | null
          responded_at: string | null
          responded_by: string | null
          space_id: string
          status: string
        }
        Insert: {
          created_at?: string
          id?: string
          invited_by_space_id?: string | null
          plan_id: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          space_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by_space_id?: string | null
          plan_id?: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "journey_plan_space_shares_invited_by_space_id_fkey"
            columns: ["invited_by_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_space_shares_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_space_shares_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_space_shares_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plan_space_shares_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_plans: {
        Row: {
          accent: string | null
          adopt_count: number
          author_id: string | null
          category: string | null
          certificate_enabled: boolean
          completion_gems: number
          cover_focus: string | null
          cover_image: string | null
          created_at: string
          daily_minutes: number | null
          difficulty: string | null
          drip_interval_days: number
          emoji: string | null
          enroll_cap: number | null
          featured_at: string | null
          fork_of: string | null
          forked_count: number
          header_overlay_color: string | null
          header_overlay_style: string | null
          id: string
          intro: string | null
          intro_video: string | null
          logo_image: string | null
          meeting: Json
          official: boolean
          ongoing: boolean
          page_config: Json | null
          published_at: string | null
          quest_id: string | null
          remix_mode: string | null
          ranked_eligible: boolean
          reviewed_at: string | null
          reviewed_by: string | null
          sequential: boolean
          slug: string
          source_overview: string | null
          space_id: string | null
          space_plan_id: string | null
          space_tier_id: string | null
          status: string
          summary: string | null
          tags: string[]
          title: string
          updated_at: string
          vera_review: Json | null
          visibility: string
          window_ends_at: string | null
          window_starts_at: string | null
        }
        Insert: {
          accent?: string | null
          adopt_count?: number
          author_id?: string | null
          category?: string | null
          certificate_enabled?: boolean
          completion_gems?: number
          cover_focus?: string | null
          cover_image?: string | null
          created_at?: string
          daily_minutes?: number | null
          difficulty?: string | null
          drip_interval_days?: number
          emoji?: string | null
          enroll_cap?: number | null
          featured_at?: string | null
          fork_of?: string | null
          forked_count?: number
          header_overlay_color?: string | null
          header_overlay_style?: string | null
          id?: string
          intro?: string | null
          intro_video?: string | null
          logo_image?: string | null
          meeting?: Json
          official?: boolean
          ongoing?: boolean
          page_config?: Json | null
          published_at?: string | null
          quest_id?: string | null
          remix_mode?: string | null
          ranked_eligible?: boolean
          reviewed_at?: string | null
          reviewed_by?: string | null
          sequential?: boolean
          slug: string
          source_overview?: string | null
          space_id?: string | null
          space_plan_id?: string | null
          space_tier_id?: string | null
          status?: string
          summary?: string | null
          tags?: string[]
          title: string
          updated_at?: string
          vera_review?: Json | null
          visibility?: string
          window_ends_at?: string | null
          window_starts_at?: string | null
        }
        Update: {
          accent?: string | null
          adopt_count?: number
          author_id?: string | null
          category?: string | null
          certificate_enabled?: boolean
          completion_gems?: number
          cover_focus?: string | null
          cover_image?: string | null
          created_at?: string
          daily_minutes?: number | null
          difficulty?: string | null
          drip_interval_days?: number
          emoji?: string | null
          enroll_cap?: number | null
          featured_at?: string | null
          fork_of?: string | null
          forked_count?: number
          header_overlay_color?: string | null
          header_overlay_style?: string | null
          id?: string
          intro?: string | null
          intro_video?: string | null
          logo_image?: string | null
          meeting?: Json
          official?: boolean
          ongoing?: boolean
          page_config?: Json | null
          published_at?: string | null
          quest_id?: string | null
          remix_mode?: string | null
          ranked_eligible?: boolean
          reviewed_at?: string | null
          reviewed_by?: string | null
          sequential?: boolean
          slug?: string
          source_overview?: string | null
          space_id?: string | null
          space_plan_id?: string | null
          space_tier_id?: string | null
          status?: string
          summary?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
          vera_review?: Json | null
          visibility?: string
          window_ends_at?: string | null
          window_starts_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journey_plans_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plans_fork_of_fkey"
            columns: ["fork_of"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plans_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plans_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plans_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plans_space_plan_id_fkey"
            columns: ["space_plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_plans_space_tier_id_fkey"
            columns: ["space_tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_runs: {
        Row: {
          circle_id: string
          created_at: string
          drip_interval_days: number
          enroll_cap: number | null
          host_id: string | null
          id: string
          kickoff_event_id: string | null
          plan_id: string
          started_at: string
          status: string
          updated_at: string
          window_ends_at: string | null
          window_starts_at: string | null
        }
        Insert: {
          circle_id: string
          created_at?: string
          drip_interval_days?: number
          enroll_cap?: number | null
          host_id?: string | null
          id?: string
          kickoff_event_id?: string | null
          plan_id: string
          started_at?: string
          status?: string
          updated_at?: string
          window_ends_at?: string | null
          window_starts_at?: string | null
        }
        Update: {
          circle_id?: string
          created_at?: string
          drip_interval_days?: number
          enroll_cap?: number | null
          host_id?: string | null
          id?: string
          kickoff_event_id?: string | null
          plan_id?: string
          started_at?: string
          status?: string
          updated_at?: string
          window_ends_at?: string | null
          window_starts_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journey_runs_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_runs_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_runs_kickoff_event_id_fkey"
            columns: ["kickoff_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journey_runs_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      launch_email_log: {
        Row: {
          id: string
          launch_id: string
          message_ref: string | null
          sent_at: string
          trigger_kind: string
        }
        Insert: {
          id?: string
          launch_id: string
          message_ref?: string | null
          sent_at?: string
          trigger_kind: string
        }
        Update: {
          id?: string
          launch_id?: string
          message_ref?: string | null
          sent_at?: string
          trigger_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "launch_email_log_launch_id_fkey"
            columns: ["launch_id"]
            isOneToOne: false
            referencedRelation: "space_launch"
            referencedColumns: ["id"]
          },
        ]
      }
      launch_facts: {
        Row: {
          created_at: string
          id: string
          launch_id: string
          origin: string
          slot: string
          snippet: string
          source_id: string
          state: string
          value: string
        }
        Insert: {
          created_at?: string
          id?: string
          launch_id: string
          origin: string
          slot: string
          snippet: string
          source_id: string
          state?: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          launch_id?: string
          origin?: string
          slot?: string
          snippet?: string
          source_id?: string
          state?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "launch_facts_launch_id_fkey"
            columns: ["launch_id"]
            isOneToOne: false
            referencedRelation: "space_launch"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "launch_facts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "launch_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      launch_list_attestations: {
        Row: {
          answer: string
          attested_at: string
          id: string
          launch_id: string | null
          launch_ref: string | null
          source_id: string | null
          source_ref: string | null
          wording_version: string
        }
        Insert: {
          answer: string
          attested_at?: string
          id?: string
          launch_id?: string | null
          launch_ref?: string | null
          source_id?: string | null
          source_ref?: string | null
          wording_version: string
        }
        Update: {
          answer?: string
          attested_at?: string
          id?: string
          launch_id?: string | null
          launch_ref?: string | null
          source_id?: string | null
          source_ref?: string | null
          wording_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "launch_list_attestations_launch_id_fkey"
            columns: ["launch_id"]
            isOneToOne: false
            referencedRelation: "space_launch"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "launch_list_attestations_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "launch_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      launch_sources: {
        Row: {
          char_count: number
          created_at: string
          expires_at: string | null
          id: string
          kind: string
          label: string
          launch_id: string
          size_bytes: number
        }
        Insert: {
          char_count?: number
          created_at?: string
          expires_at?: string | null
          id?: string
          kind: string
          label: string
          launch_id: string
          size_bytes?: number
        }
        Update: {
          char_count?: number
          created_at?: string
          expires_at?: string | null
          id?: string
          kind?: string
          label?: string
          launch_id?: string
          size_bytes?: number
        }
        Relationships: [
          {
            foreignKeyName: "launch_sources_launch_id_fkey"
            columns: ["launch_id"]
            isOneToOne: false
            referencedRelation: "space_launch"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_entry_points: {
        Row: {
          captured_at: string
          captured_by_profile_id: string | null
          captured_where: string | null
          code_id: string | null
          contact_id: string
          created_at: string
          id: string
          kind: string
          label: string | null
          metadata: Json
          space_id: string
        }
        Insert: {
          captured_at?: string
          captured_by_profile_id?: string | null
          captured_where?: string | null
          code_id?: string | null
          contact_id: string
          created_at?: string
          id?: string
          kind: string
          label?: string | null
          metadata?: Json
          space_id: string
        }
        Update: {
          captured_at?: string
          captured_by_profile_id?: string | null
          captured_where?: string | null
          code_id?: string | null
          contact_id?: string
          created_at?: string
          id?: string
          kind?: string
          label?: string | null
          metadata?: Json
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_entry_points_captured_by_profile_id_fkey"
            columns: ["captured_by_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_entry_points_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "qr_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_entry_points_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_entry_points_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_touchpoints: {
        Row: {
          actor_profile_id: string | null
          channel: string | null
          contact_id: string
          created_at: string
          id: string
          kind: string
          metadata: Json
          note: string | null
          space_id: string
        }
        Insert: {
          actor_profile_id?: string | null
          channel?: string | null
          contact_id: string
          created_at?: string
          id?: string
          kind: string
          metadata?: Json
          note?: string | null
          space_id: string
        }
        Update: {
          actor_profile_id?: string | null
          channel?: string | null
          contact_id?: string
          created_at?: string
          id?: string
          kind?: string
          metadata?: Json
          note?: string | null
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_touchpoints_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_touchpoints_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_touchpoints_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      library_assets: {
        Row: {
          alt: string | null
          attribution: string | null
          blurhash: string | null
          bytes: number | null
          category: string | null
          colors: string[]
          config: Json | null
          created_at: string
          created_by: string | null
          description: string | null
          download_policy: string
          embedding: string | null
          embedding_hash: string | null
          expires_at: string | null
          focal_x: number | null
          focal_y: number | null
          height: number | null
          id: string
          is_protected: boolean
          kind: string
          license: string | null
          mime: string | null
          orig_height: number | null
          orig_width: number | null
          parent_id: string | null
          search_tsv: unknown
          sha256: string | null
          slug: string
          source: string | null
          space_id: string
          status: string
          storage_bucket: string | null
          storage_path: string | null
          tags: string[]
          title: string
          updated_at: string
          url: string | null
          usage_count: number
          version: number
          visibility: string
          width: number | null
        }
        Insert: {
          alt?: string | null
          attribution?: string | null
          blurhash?: string | null
          bytes?: number | null
          category?: string | null
          colors?: string[]
          config?: Json | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          download_policy?: string
          embedding?: string | null
          embedding_hash?: string | null
          expires_at?: string | null
          focal_x?: number | null
          focal_y?: number | null
          height?: number | null
          id?: string
          is_protected?: boolean
          kind: string
          license?: string | null
          mime?: string | null
          orig_height?: number | null
          orig_width?: number | null
          parent_id?: string | null
          search_tsv?: unknown
          sha256?: string | null
          slug: string
          source?: string | null
          space_id: string
          status?: string
          storage_bucket?: string | null
          storage_path?: string | null
          tags?: string[]
          title: string
          updated_at?: string
          url?: string | null
          usage_count?: number
          version?: number
          visibility?: string
          width?: number | null
        }
        Update: {
          alt?: string | null
          attribution?: string | null
          blurhash?: string | null
          bytes?: number | null
          category?: string | null
          colors?: string[]
          config?: Json | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          download_policy?: string
          embedding?: string | null
          embedding_hash?: string | null
          expires_at?: string | null
          focal_x?: number | null
          focal_y?: number | null
          height?: number | null
          id?: string
          is_protected?: boolean
          kind?: string
          license?: string | null
          mime?: string | null
          orig_height?: number | null
          orig_width?: number | null
          parent_id?: string | null
          search_tsv?: unknown
          sha256?: string | null
          slug?: string
          source?: string | null
          space_id?: string
          status?: string
          storage_bucket?: string | null
          storage_path?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
          url?: string | null
          usage_count?: number
          version?: number
          visibility?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "library_assets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_assets_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_assets_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      library_collection_items: {
        Row: {
          asset_id: string
          collection_id: string
          sort: number
        }
        Insert: {
          asset_id: string
          collection_id: string
          sort?: number
        }
        Update: {
          asset_id?: string
          collection_id?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "library_collection_items_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "library_collections"
            referencedColumns: ["id"]
          },
        ]
      }
      library_collections: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          slug: string
          space_id: string
          title: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          slug: string
          space_id: string
          title: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          slug?: string
          space_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_collections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_collections_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      library_downloads: {
        Row: {
          asset_id: string
          created_at: string
          id: string
          policy: string
          profile_id: string | null
        }
        Insert: {
          asset_id: string
          created_at?: string
          id?: string
          policy: string
          profile_id?: string | null
        }
        Update: {
          asset_id?: string
          created_at?: string
          id?: string
          policy?: string
          profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "library_downloads_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_downloads_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      library_styles: {
        Row: {
          base_style: string | null
          created_at: string
          created_by: string | null
          id: string
          lane: string
          name: string
          recraft_style_id: string
          ref_count: number
          space_id: string
        }
        Insert: {
          base_style?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          lane?: string
          name: string
          recraft_style_id: string
          ref_count?: number
          space_id: string
        }
        Update: {
          base_style?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          lane?: string
          name?: string
          recraft_style_id?: string
          ref_count?: number
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_styles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_styles_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      library_versions: {
        Row: {
          asset_id: string
          created_at: string
          created_by: string | null
          id: string
          is_current: boolean
          note: string | null
          recipe: Json | null
          storage_bucket: string | null
          storage_path: string | null
          version: number
        }
        Insert: {
          asset_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_current?: boolean
          note?: string | null
          recipe?: Json | null
          storage_bucket?: string | null
          storage_path?: string | null
          version: number
        }
        Update: {
          asset_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_current?: boolean
          note?: string | null
          recipe?: Json | null
          storage_bucket?: string | null
          storage_path?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "library_versions_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lifecycle_send_log: {
        Row: {
          dedupe_key: string
          id: string
          kind: string
          profile_id: string | null
          recipient: string
          sent_at: string
        }
        Insert: {
          dedupe_key: string
          id?: string
          kind: string
          profile_id?: string | null
          recipient: string
          sent_at?: string
        }
        Update: {
          dedupe_key?: string
          id?: string
          kind?: string
          profile_id?: string | null
          recipient?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lifecycle_send_log_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      link_previews: {
        Row: {
          description: string | null
          fetched_at: string
          image_url: string | null
          ok: boolean
          site_name: string | null
          title: string | null
          url: string
        }
        Insert: {
          description?: string | null
          fetched_at?: string
          image_url?: string | null
          ok?: boolean
          site_name?: string | null
          title?: string | null
          url: string
        }
        Update: {
          description?: string | null
          fetched_at?: string
          image_url?: string | null
          ok?: boolean
          site_name?: string | null
          title?: string | null
          url?: string
        }
        Relationships: []
      }
      listing_comments: {
        Row: {
          body: string
          created_at: string
          id: string
          image_url: string | null
          profile_id: string
          target_id: string
          target_kind: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          image_url?: string | null
          profile_id: string
          target_id: string
          target_kind: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          image_url?: string | null
          profile_id?: string
          target_id?: string
          target_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_comments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_intake: {
        Row: {
          applied_listing_id: string | null
          created_at: string
          created_by: string | null
          draft: Json
          error: string | null
          id: string
          inputs: Json
          kind: string
          ledger: Json
          status: string
          updated_at: string
        }
        Insert: {
          applied_listing_id?: string | null
          created_at?: string
          created_by?: string | null
          draft?: Json
          error?: string | null
          id?: string
          inputs?: Json
          kind: string
          ledger?: Json
          status?: string
          updated_at?: string
        }
        Update: {
          applied_listing_id?: string | null
          created_at?: string
          created_by?: string | null
          draft?: Json
          error?: string | null
          id?: string
          inputs?: Json
          kind?: string
          ledger?: Json
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_intake_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_offers: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          message: string | null
          profile_id: string
          status: string
          target_id: string
          target_kind: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          message?: string | null
          profile_id: string
          status?: string
          target_id: string
          target_kind: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          message?: string | null
          profile_id?: string
          status?: string
          target_id?: string
          target_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_offers_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_saves: {
        Row: {
          created_at: string
          listing_id: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          listing_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_saves_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_saves_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      listings: {
        Row: {
          category: string | null
          circle_id: string | null
          city: string | null
          claim_token: string | null
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          description: string | null
          entity_id: string
          geocell_lat: number | null
          geocell_lng: number | null
          id: string
          images: string[]
          latitude: number | null
          longitude: number | null
          neighborhood: string | null
          owner_profile_id: string | null
          price_note: string | null
          status: string
          taken_down_at: string | null
          taken_down_from: string | null
          title: string
          updated_at: string
          vertical: string
        }
        Insert: {
          category?: string | null
          circle_id?: string | null
          city?: string | null
          claim_token?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          description?: string | null
          entity_id: string
          geocell_lat?: number | null
          geocell_lng?: number | null
          id?: string
          images?: string[]
          latitude?: number | null
          longitude?: number | null
          neighborhood?: string | null
          owner_profile_id?: string | null
          price_note?: string | null
          status?: string
          taken_down_at?: string | null
          taken_down_from?: string | null
          title: string
          updated_at?: string
          vertical: string
        }
        Update: {
          category?: string | null
          circle_id?: string | null
          city?: string | null
          claim_token?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          description?: string | null
          entity_id?: string
          geocell_lat?: number | null
          geocell_lng?: number | null
          id?: string
          images?: string[]
          latitude?: number | null
          longitude?: number | null
          neighborhood?: string | null
          owner_profile_id?: string | null
          price_note?: string | null
          status?: string
          taken_down_at?: string | null
          taken_down_from?: string | null
          title?: string
          updated_at?: string
          vertical?: string
        }
        Relationships: [
          {
            foreignKeyName: "listings_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listings_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listings_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listings_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      loom_functions: {
        Row: {
          created_at: string
          created_by: string | null
          declaration: Json
          id: string
          slug: string
          space_id: string
          surface: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          declaration: Json
          id?: string
          slug: string
          space_id: string
          surface: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          declaration?: Json
          id?: string
          slug?: string
          space_id?: string
          surface?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "loom_functions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loom_functions_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loom_functions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_hunt_completions: {
        Row: {
          completed_on: string
          created_at: string
          hunt_id: string
          profile_id: string
          reward_id: string | null
        }
        Insert: {
          completed_on: string
          created_at?: string
          hunt_id: string
          profile_id: string
          reward_id?: string | null
        }
        Update: {
          completed_on?: string
          created_at?: string
          hunt_id?: string
          profile_id?: string
          reward_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_hunt_completions_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "loyalty_hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_hunt_completions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_hunt_completions_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "loyalty_rewards"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_hunt_stops: {
        Row: {
          hunt_id: string
          invited_at: string
          position: number
          responded_at: string | null
          responded_by: string | null
          space_id: string
          status: string
        }
        Insert: {
          hunt_id: string
          invited_at?: string
          position?: number
          responded_at?: string | null
          responded_by?: string | null
          space_id: string
          status?: string
        }
        Update: {
          hunt_id?: string
          invited_at?: string
          position?: number
          responded_at?: string | null
          responded_by?: string | null
          space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_hunt_stops_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "loyalty_hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_hunt_stops_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_hunt_stops_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_hunts: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          ends_on: string
          host_space_id: string
          id: string
          reward_note: string | null
          reward_title: string
          reward_value_cents: number
          slug: string
          starts_on: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on: string
          host_space_id: string
          id?: string
          reward_note?: string | null
          reward_title: string
          reward_value_cents?: number
          slug: string
          starts_on: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string
          host_space_id?: string
          id?: string
          reward_note?: string | null
          reward_title?: string
          reward_value_cents?: number
          slug?: string
          starts_on?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_hunts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_hunts_host_space_id_fkey"
            columns: ["host_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_rewards: {
        Row: {
          code: string
          earned_at: string
          hunt_id: string | null
          id: string
          profile_id: string
          redeemed_at: string | null
          redeemed_by: string | null
          reward_title: string
          reward_value_cents: number
          space_id: string
        }
        Insert: {
          code: string
          earned_at?: string
          hunt_id?: string | null
          id?: string
          profile_id: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          reward_title: string
          reward_value_cents?: number
          space_id: string
        }
        Update: {
          code?: string
          earned_at?: string
          hunt_id?: string | null
          id?: string
          profile_id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          reward_title?: string
          reward_value_cents?: number
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_rewards_hunt_id_fkey"
            columns: ["hunt_id"]
            isOneToOne: false
            referencedRelation: "loyalty_hunts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_rewards_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_rewards_redeemed_by_fkey"
            columns: ["redeemed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_rewards_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_stamps: {
        Row: {
          created_at: string
          id: string
          kind: string
          profile_id: string
          reward_id: string | null
          space_id: string
          visit_day: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          profile_id: string
          reward_id?: string | null
          space_id: string
          visit_day: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          profile_id?: string
          reward_id?: string | null
          space_id?: string
          visit_day?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_stamps_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_stamps_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "loyalty_rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_stamps_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      market_listing_saves: {
        Row: {
          created_at: string
          listing_id: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          listing_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_listing_saves_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "market_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_listing_saves_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      market_listings: {
        Row: {
          author_id: string | null
          category: string | null
          circle_id: string | null
          city: string | null
          claim_token: string | null
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          description: string | null
          details: Json
          id: string
          images: string[]
          kind: string
          latitude: number | null
          longitude: number | null
          neighborhood: string | null
          pickup_address: string | null
          pickup_precision: string
          price_note: string | null
          status: string
          taken_down_at: string | null
          taken_down_from: string | null
          title: string
          updated_at: string
        }
        Insert: {
          author_id?: string | null
          category?: string | null
          circle_id?: string | null
          city?: string | null
          claim_token?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          description?: string | null
          details?: Json
          id?: string
          images?: string[]
          kind?: string
          latitude?: number | null
          longitude?: number | null
          neighborhood?: string | null
          pickup_address?: string | null
          pickup_precision?: string
          price_note?: string | null
          status?: string
          taken_down_at?: string | null
          taken_down_from?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          category?: string | null
          circle_id?: string | null
          city?: string | null
          claim_token?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          description?: string | null
          details?: Json
          id?: string
          images?: string[]
          kind?: string
          latitude?: number | null
          longitude?: number | null
          neighborhood?: string | null
          pickup_address?: string | null
          pickup_precision?: string
          price_note?: string | null
          status?: string
          taken_down_at?: string | null
          taken_down_from?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_listings_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_listings_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_listings_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_reports: {
        Row: {
          created_at: string
          detail: string | null
          id: string
          reason: string
          reporter_id: string | null
          status: string
          target_id: string
          target_kind: string
        }
        Insert: {
          created_at?: string
          detail?: string | null
          id?: string
          reason: string
          reporter_id?: string | null
          status?: string
          target_id: string
          target_kind: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          id?: string
          reason?: string
          reporter_id?: string | null
          status?: string
          target_id?: string
          target_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meet_codes: {
        Row: {
          code: string
          created_at: string
          expires_at: string
          id: string
          profile_id: string
        }
        Insert: {
          code: string
          created_at?: string
          expires_at: string
          id?: string
          profile_id: string
        }
        Update: {
          code?: string
          created_at?: string
          expires_at?: string
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meet_codes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meet_taps: {
        Row: {
          a_profile_id: string
          b_profile_id: string
          code_id: string | null
          created_at: string
          id: string
          met_day: string
          via: string
          week_start: string
        }
        Insert: {
          a_profile_id: string
          b_profile_id: string
          code_id?: string | null
          created_at?: string
          id?: string
          met_day: string
          via?: string
          week_start: string
        }
        Update: {
          a_profile_id?: string
          b_profile_id?: string
          code_id?: string | null
          created_at?: string
          id?: string
          met_day?: string
          via?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "meet_taps_a_profile_id_fkey"
            columns: ["a_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meet_taps_b_profile_id_fkey"
            columns: ["b_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meet_taps_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "meet_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      member_card_prints: {
        Row: {
          created_at: string
          design: string
          id: string
          member_card_id: string | null
          meta: Json
          ordered_by: string | null
          price_cents: number
          profile_id: string | null
          reason: string
          ship_to: Json | null
          space_id: string | null
          status: string
          updated_at: string
          vendor_card_id: string | null
          vendor_print_job_id: string | null
        }
        Insert: {
          created_at?: string
          design: string
          id?: string
          member_card_id?: string | null
          meta?: Json
          ordered_by?: string | null
          price_cents?: number
          profile_id?: string | null
          reason: string
          ship_to?: Json | null
          space_id?: string | null
          status?: string
          updated_at?: string
          vendor_card_id?: string | null
          vendor_print_job_id?: string | null
        }
        Update: {
          created_at?: string
          design?: string
          id?: string
          member_card_id?: string | null
          meta?: Json
          ordered_by?: string | null
          price_cents?: number
          profile_id?: string | null
          reason?: string
          ship_to?: Json | null
          space_id?: string | null
          status?: string
          updated_at?: string
          vendor_card_id?: string | null
          vendor_print_job_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_card_prints_member_card_id_fkey"
            columns: ["member_card_id"]
            isOneToOne: false
            referencedRelation: "member_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_card_prints_ordered_by_fkey"
            columns: ["ordered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_card_prints_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_card_prints_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      member_cards: {
        Row: {
          active: boolean
          card_number: number | null
          created_at: string
          face_space_id: string | null
          id: string
          issued_by: string | null
          last_used_at: string | null
          profile_id: string
          revoked_at: string | null
          space_id: string | null
          token_hash: string
          uid_hash: string | null
        }
        Insert: {
          active?: boolean
          card_number?: number | null
          created_at?: string
          face_space_id?: string | null
          id?: string
          issued_by?: string | null
          last_used_at?: string | null
          profile_id: string
          revoked_at?: string | null
          space_id?: string | null
          token_hash: string
          uid_hash?: string | null
        }
        Update: {
          active?: boolean
          card_number?: number | null
          created_at?: string
          face_space_id?: string | null
          id?: string
          issued_by?: string | null
          last_used_at?: string | null
          profile_id?: string
          revoked_at?: string | null
          space_id?: string | null
          token_hash?: string
          uid_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_cards_face_space_id_fkey"
            columns: ["face_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_cards_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "scanner_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_cards_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_cards_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      member_match_prefs: {
        Row: {
          astrology_opt_in: boolean
          birth_data: Json | null
          birth_sky: Json | null
          chart_public: boolean
          chart_resonance_opt_in: boolean
          connect_intent: string[]
          housing_chart_opt_in: boolean
          natal_chart: Json | null
          profile_id: string
          romance_mode: boolean
          updated_at: string
        }
        Insert: {
          astrology_opt_in?: boolean
          birth_data?: Json | null
          birth_sky?: Json | null
          chart_public?: boolean
          chart_resonance_opt_in?: boolean
          connect_intent?: string[]
          housing_chart_opt_in?: boolean
          natal_chart?: Json | null
          profile_id: string
          romance_mode?: boolean
          updated_at?: string
        }
        Update: {
          astrology_opt_in?: boolean
          birth_data?: Json | null
          birth_sky?: Json | null
          chart_public?: boolean
          chart_resonance_opt_in?: boolean
          connect_intent?: string[]
          housing_chart_opt_in?: boolean
          natal_chart?: Json | null
          profile_id?: string
          romance_mode?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_match_prefs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_practices: {
        Row: {
          active: boolean
          created_at: string
          cue: string | null
          ends_on: string | null
          id: string
          journey_plan_id: string | null
          practice_id: string
          profile_id: string
          retired_at: string | null
          retired_reason: string | null
          source: string
          starts_on: string | null
          term_weeks: number | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          cue?: string | null
          ends_on?: string | null
          id?: string
          journey_plan_id?: string | null
          practice_id: string
          profile_id: string
          retired_at?: string | null
          retired_reason?: string | null
          source?: string
          starts_on?: string | null
          term_weeks?: number | null
        }
        Update: {
          active?: boolean
          created_at?: string
          cue?: string | null
          ends_on?: string | null
          id?: string
          journey_plan_id?: string | null
          practice_id?: string
          profile_id?: string
          retired_at?: string | null
          retired_reason?: string | null
          source?: string
          starts_on?: string | null
          term_weeks?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "member_practices_journey_plan_id_fkey"
            columns: ["journey_plan_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_practices_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_practices_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_practices_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_spotlight_link_clicks: {
        Row: {
          clicked_at: string
          id: number
          link_id: string
          profile_id: string
        }
        Insert: {
          clicked_at?: string
          id?: never
          link_id: string
          profile_id: string
        }
        Update: {
          clicked_at?: string
          id?: never
          link_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_spotlight_link_clicks_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_tags: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          context: Json
          created_at: string
          expires_at: string | null
          id: string
          profile_id: string
          source: string
          tag_key: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          context?: Json
          created_at?: string
          expires_at?: string | null
          id?: string
          profile_id: string
          source?: string
          tag_key: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          context?: Json
          created_at?: string
          expires_at?: string | null
          id?: string
          profile_id?: string
          source?: string
          tag_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_tags_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_tags_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_traits: {
        Row: {
          computed_at: string
          profile_id: string
          trait_key: string
          value_bool: boolean | null
          value_json: Json | null
          value_num: number | null
          value_text: string | null
          value_ts: string | null
        }
        Insert: {
          computed_at?: string
          profile_id: string
          trait_key: string
          value_bool?: boolean | null
          value_json?: Json | null
          value_num?: number | null
          value_text?: string | null
          value_ts?: string | null
        }
        Update: {
          computed_at?: string
          profile_id?: string
          trait_key?: string
          value_bool?: boolean | null
          value_json?: Json | null
          value_num?: number | null
          value_text?: string | null
          value_ts?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_traits_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_billing_reviews: {
        Row: {
          created_at: string
          dedupe_key: string
          linked_subscription: string
          member_profile_id: string
          other_subscription: string
          resolved_at: string | null
          space_id: string
        }
        Insert: {
          created_at?: string
          dedupe_key: string
          linked_subscription: string
          member_profile_id: string
          other_subscription: string
          resolved_at?: string | null
          space_id: string
        }
        Update: {
          created_at?: string
          dedupe_key?: string
          linked_subscription?: string
          member_profile_id?: string
          other_subscription?: string
          resolved_at?: string | null
          space_id?: string
        }
        Relationships: []
      }
      memberships: {
        Row: {
          circle_id: string
          granted_by_tier_id: string | null
          id: string
          joined_at: string | null
          lifecycle_day1_sent: boolean
          lifecycle_day3_sent: boolean
          lifecycle_day7_sent: boolean
          profile_id: string
          status: Database["public"]["Enums"]["membership_status"]
          volunteer_role: Database["public"]["Enums"]["community_role"] | null
        }
        Insert: {
          circle_id: string
          granted_by_tier_id?: string | null
          id?: string
          joined_at?: string | null
          lifecycle_day1_sent?: boolean
          lifecycle_day3_sent?: boolean
          lifecycle_day7_sent?: boolean
          profile_id: string
          status?: Database["public"]["Enums"]["membership_status"]
          volunteer_role?: Database["public"]["Enums"]["community_role"] | null
        }
        Update: {
          circle_id?: string
          granted_by_tier_id?: string | null
          id?: string
          joined_at?: string | null
          lifecycle_day1_sent?: boolean
          lifecycle_day3_sent?: boolean
          lifecycle_day7_sent?: boolean
          profile_id?: string
          status?: Database["public"]["Enums"]["membership_status"]
          volunteer_role?: Database["public"]["Enums"]["community_role"] | null
        }
        Relationships: [
          {
            foreignKeyName: "memberships_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_granted_by_tier_id_fkey"
            columns: ["granted_by_tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mentions: {
        Row: {
          created_at: string
          created_by: string
          id: string
          source_id: string
          source_type: string
          space_id: string | null
          target_id: string
          target_type: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          source_id: string
          source_type: string
          space_id?: string | null
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          source_id?: string
          source_type?: string
          space_id?: string | null
          target_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "mentions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentions_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_categories: {
        Row: {
          blurb: string | null
          col_span: number
          created_at: string
          grid_col: number | null
          grid_row: number | null
          icon: string | null
          id: string
          label: string | null
          menu_id: string
          min_access: string
          parent_id: string | null
          position: number
          staff_domain: string | null
          staff_level: string | null
          updated_at: string
        }
        Insert: {
          blurb?: string | null
          col_span?: number
          created_at?: string
          grid_col?: number | null
          grid_row?: number | null
          icon?: string | null
          id?: string
          label?: string | null
          menu_id: string
          min_access?: string
          parent_id?: string | null
          position?: number
          staff_domain?: string | null
          staff_level?: string | null
          updated_at?: string
        }
        Update: {
          blurb?: string | null
          col_span?: number
          created_at?: string
          grid_col?: number | null
          grid_row?: number | null
          icon?: string | null
          id?: string
          label?: string | null
          menu_id?: string
          min_access?: string
          parent_id?: string | null
          position?: number
          staff_domain?: string | null
          staff_level?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_categories_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "menus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          category_id: string | null
          col_span: number
          created_at: string
          ghost_message: string | null
          ghost_tier: string | null
          grid_col: number | null
          grid_row: number | null
          href: string
          icon: string | null
          id: string
          label: string
          menu_id: string
          min_access: string
          mode: string
          position: number
          role_modes: Json
          staff_domain: string | null
          staff_level: string | null
          subheading: string | null
          updated_at: string
        }
        Insert: {
          category_id?: string | null
          col_span?: number
          created_at?: string
          ghost_message?: string | null
          ghost_tier?: string | null
          grid_col?: number | null
          grid_row?: number | null
          href: string
          icon?: string | null
          id?: string
          label: string
          menu_id: string
          min_access?: string
          mode?: string
          position?: number
          role_modes?: Json
          staff_domain?: string | null
          staff_level?: string | null
          subheading?: string | null
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          col_span?: number
          created_at?: string
          ghost_message?: string | null
          ghost_tier?: string | null
          grid_col?: number | null
          grid_row?: number | null
          href?: string
          icon?: string | null
          id?: string
          label?: string
          menu_id?: string
          min_access?: string
          mode?: string
          position?: number
          role_modes?: Json
          staff_domain?: string | null
          staff_level?: string | null
          subheading?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "menus"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_rail_cards: {
        Row: {
          body: string
          created_at: string
          cta: string | null
          href: string
          id: string
          menu_id: string
          mode: string
          position: number
          role_modes: Json
          side: string
          title: string
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          cta?: string | null
          href: string
          id?: string
          menu_id: string
          mode?: string
          position?: number
          role_modes?: Json
          side: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          cta?: string | null
          href?: string
          id?: string
          menu_id?: string
          mode?: string
          position?: number
          role_modes?: Json
          side?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_rail_cards_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "menus"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_settings: {
        Row: {
          dwell_ms: number
          fade_ms: number
          id: number
          open_delay_ms: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          dwell_ms?: number
          fade_ms?: number
          id?: number
          open_delay_ms?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          dwell_ms?: number
          fade_ms?: number
          id?: number
          open_delay_ms?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "menu_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      menus: {
        Row: {
          columns: number
          created_at: string
          id: string
          label: string
          space_id: string | null
          surface_key: string
          synced_default_keys: Json
          updated_at: string
        }
        Insert: {
          columns?: number
          created_at?: string
          id?: string
          label: string
          space_id?: string | null
          surface_key: string
          synced_default_keys?: Json
          updated_at?: string
        }
        Update: {
          columns?: number
          created_at?: string
          id?: string
          label?: string
          space_id?: string | null
          surface_key?: string
          synced_default_keys?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menus_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mindmap_task_handoffs: {
        Row: {
          created_at: string
          detached_at: string | null
          handoff_key: string
          profile_id: string | null
          source_ref: string | null
          space_id: string
          task_id: string
        }
        Insert: {
          created_at?: string
          detached_at?: string | null
          handoff_key: string
          profile_id?: string | null
          source_ref?: string | null
          space_id: string
          task_id: string
        }
        Update: {
          created_at?: string
          detached_at?: string | null
          handoff_key?: string
          profile_id?: string | null
          source_ref?: string | null
          space_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mindmap_task_handoffs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mindmap_task_handoffs_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mindmap_task_handoffs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "crm_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      network_central_admins: {
        Row: {
          added_by: string | null
          created_at: string
          parent_space_id: string
          profile_id: string
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          parent_space_id: string
          profile_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          parent_space_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "network_central_admins_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_central_admins_parent_space_id_fkey"
            columns: ["parent_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_central_admins_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      network_contact_notes: {
        Row: {
          author_id: string | null
          body: string
          contact_id: string
          created_at: string
          id: string
          kind: string
        }
        Insert: {
          author_id?: string | null
          body: string
          contact_id: string
          created_at?: string
          id?: string
          kind?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          contact_id?: string
          created_at?: string
          id?: string
          kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "network_contact_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_contact_notes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "network_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      network_contact_reminders: {
        Row: {
          contact_id: string
          created_at: string
          done_at: string | null
          due_at: string
          id: string
          note: string | null
          owner_id: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          done_at?: string | null
          due_at: string
          id?: string
          note?: string | null
          owner_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          done_at?: string | null
          due_at?: string
          id?: string
          note?: string | null
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "network_contact_reminders_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "network_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_contact_reminders_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      network_contact_tags: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          source: string
          tag: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          source?: string
          tag: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          source?: string
          tag?: string
        }
        Relationships: [
          {
            foreignKeyName: "network_contact_tags_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "network_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      network_contacts: {
        Row: {
          avatar_path: string | null
          card_back_path: string | null
          card_front_path: string | null
          city: string | null
          company: string | null
          created_at: string
          details: Json
          display_name: string | null
          email: string | null
          extraction: Json
          id: string
          invited_at: string | null
          last_contacted_at: string | null
          linked_contact_id: string | null
          linked_profile_id: string | null
          logo_path: string | null
          match_dismissed: boolean
          owner_id: string
          phone: string | null
          shared_space_id: string | null
          socials: Json
          source: string
          status: string
          title: string | null
          updated_at: string
          visibility: string
          website: string | null
        }
        Insert: {
          avatar_path?: string | null
          card_back_path?: string | null
          card_front_path?: string | null
          city?: string | null
          company?: string | null
          created_at?: string
          details?: Json
          display_name?: string | null
          email?: string | null
          extraction?: Json
          id?: string
          invited_at?: string | null
          last_contacted_at?: string | null
          linked_contact_id?: string | null
          linked_profile_id?: string | null
          logo_path?: string | null
          match_dismissed?: boolean
          owner_id: string
          phone?: string | null
          shared_space_id?: string | null
          socials?: Json
          source?: string
          status?: string
          title?: string | null
          updated_at?: string
          visibility?: string
          website?: string | null
        }
        Update: {
          avatar_path?: string | null
          card_back_path?: string | null
          card_front_path?: string | null
          city?: string | null
          company?: string | null
          created_at?: string
          details?: Json
          display_name?: string | null
          email?: string | null
          extraction?: Json
          id?: string
          invited_at?: string | null
          last_contacted_at?: string | null
          linked_contact_id?: string | null
          linked_profile_id?: string | null
          logo_path?: string | null
          match_dismissed?: boolean
          owner_id?: string
          phone?: string | null
          shared_space_id?: string | null
          socials?: Json
          source?: string
          status?: string
          title?: string | null
          updated_at?: string
          visibility?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "network_contacts_linked_contact_id_fkey"
            columns: ["linked_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_contacts_linked_profile_id_fkey"
            columns: ["linked_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_contacts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_contacts_shared_space_id_fkey"
            columns: ["shared_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      network_event_approvals: {
        Row: {
          chapter_space_id: string
          decided_at: string
          decided_by: string | null
          event_id: string
          parent_space_id: string
          status: string
        }
        Insert: {
          chapter_space_id: string
          decided_at?: string
          decided_by?: string | null
          event_id: string
          parent_space_id: string
          status: string
        }
        Update: {
          chapter_space_id?: string
          decided_at?: string
          decided_by?: string | null
          event_id?: string
          parent_space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "network_event_approvals_chapter_space_id_fkey"
            columns: ["chapter_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_event_approvals_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_event_approvals_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_event_approvals_parent_space_id_fkey"
            columns: ["parent_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      nexus_regions: {
        Row: {
          created_at: string | null
          depth: number | null
          full_path: string | null
          id: string
          mentor_id: string | null
          meta: Json | null
          name: string
          parent_id: string | null
          slug: string
        }
        Insert: {
          created_at?: string | null
          depth?: number | null
          full_path?: string | null
          id?: string
          mentor_id?: string | null
          meta?: Json | null
          name: string
          parent_id?: string | null
          slug: string
        }
        Update: {
          created_at?: string | null
          depth?: number | null
          full_path?: string | null
          id?: string
          mentor_id?: string | null
          meta?: Json | null
          name?: string
          parent_id?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "nexus_regions_mentor_id_fkey"
            columns: ["mentor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nexus_regions_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "nexus_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      nexuses: {
        Row: {
          created_at: string | null
          id: string
          member_cap: number
          mentor_id: string | null
          name: string
          outpost_id: string
          slug: string
          space_id: string | null
          status: Database["public"]["Enums"]["group_status"]
        }
        Insert: {
          created_at?: string | null
          id?: string
          member_cap?: number
          mentor_id?: string | null
          name: string
          outpost_id: string
          slug: string
          space_id?: string | null
          status?: Database["public"]["Enums"]["group_status"]
        }
        Update: {
          created_at?: string | null
          id?: string
          member_cap?: number
          mentor_id?: string | null
          name?: string
          outpost_id?: string
          slug?: string
          space_id?: string | null
          status?: Database["public"]["Enums"]["group_status"]
        }
        Relationships: [
          {
            foreignKeyName: "nexuses_mentor_id_fkey"
            columns: ["mentor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nexuses_outpost_id_fkey"
            columns: ["outpost_id"]
            isOneToOne: false
            referencedRelation: "outposts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nexuses_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      nodes: {
        Row: {
          active: boolean
          capture_rule: string
          city: string | null
          created_at: string
          id: string
          kind: string
          label: string | null
          location: unknown
          max_claims: number | null
          owner_profile_id: string | null
          partner_id: string | null
          proximity_m: number | null
          reward_event_type: string | null
          secret: string | null
          space_id: string | null
          style: Json
          type: string
          valid_from: string | null
          valid_until: string | null
          zaps_value: number
        }
        Insert: {
          active?: boolean
          capture_rule?: string
          city?: string | null
          created_at?: string
          id?: string
          kind?: string
          label?: string | null
          location?: unknown
          max_claims?: number | null
          owner_profile_id?: string | null
          partner_id?: string | null
          proximity_m?: number | null
          reward_event_type?: string | null
          secret?: string | null
          space_id?: string | null
          style?: Json
          type: string
          valid_from?: string | null
          valid_until?: string | null
          zaps_value?: number
        }
        Update: {
          active?: boolean
          capture_rule?: string
          city?: string | null
          created_at?: string
          id?: string
          kind?: string
          label?: string | null
          location?: unknown
          max_claims?: number | null
          owner_profile_id?: string | null
          partner_id?: string | null
          proximity_m?: number | null
          reward_event_type?: string | null
          secret?: string | null
          space_id?: string | null
          style?: Json
          type?: string
          valid_from?: string | null
          valid_until?: string | null
          zaps_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "nodes_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nodes_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nodes_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          created_at: string
          email_comments: boolean
          email_dispatches: boolean
          email_events: boolean
          email_lifecycle: boolean
          email_matches: boolean
          email_mentions: boolean
          email_practice: boolean
          freq_comments: string
          freq_dispatches: string
          freq_events: string
          freq_lifecycle: string
          freq_matches: string
          freq_mentions: string
          freq_practice: string
          inapp_comments: boolean
          inapp_dispatches: boolean
          inapp_events: boolean
          inapp_lifecycle: boolean
          inapp_matches: boolean
          inapp_mentions: boolean
          inapp_practice: boolean
          profile_id: string
          push_comments: boolean
          push_dispatches: boolean
          push_events: boolean
          push_lifecycle: boolean
          push_matches: boolean
          push_mentions: boolean
          push_practice: boolean
          quiet_hours_end: number | null
          quiet_hours_start: number | null
          sms_dispatches: boolean
          sms_enabled: boolean
          sms_events: boolean
          sms_quiet_end_hour: number
          sms_quiet_start_hour: number
          space_event_reminders: boolean
          updated_at: string
        }
        Insert: {
          created_at?: string
          email_comments?: boolean
          email_dispatches?: boolean
          email_events?: boolean
          email_lifecycle?: boolean
          email_matches?: boolean
          email_mentions?: boolean
          email_practice?: boolean
          freq_comments?: string
          freq_dispatches?: string
          freq_events?: string
          freq_lifecycle?: string
          freq_matches?: string
          freq_mentions?: string
          freq_practice?: string
          inapp_comments?: boolean
          inapp_dispatches?: boolean
          inapp_events?: boolean
          inapp_lifecycle?: boolean
          inapp_matches?: boolean
          inapp_mentions?: boolean
          inapp_practice?: boolean
          profile_id: string
          push_comments?: boolean
          push_dispatches?: boolean
          push_events?: boolean
          push_lifecycle?: boolean
          push_matches?: boolean
          push_mentions?: boolean
          push_practice?: boolean
          quiet_hours_end?: number | null
          quiet_hours_start?: number | null
          sms_dispatches?: boolean
          sms_enabled?: boolean
          sms_events?: boolean
          sms_quiet_end_hour?: number
          sms_quiet_start_hour?: number
          space_event_reminders?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          email_comments?: boolean
          email_dispatches?: boolean
          email_events?: boolean
          email_lifecycle?: boolean
          email_matches?: boolean
          email_mentions?: boolean
          email_practice?: boolean
          freq_comments?: string
          freq_dispatches?: string
          freq_events?: string
          freq_lifecycle?: string
          freq_matches?: string
          freq_mentions?: string
          freq_practice?: string
          inapp_comments?: boolean
          inapp_dispatches?: boolean
          inapp_events?: boolean
          inapp_lifecycle?: boolean
          inapp_matches?: boolean
          inapp_mentions?: boolean
          inapp_practice?: boolean
          profile_id?: string
          push_comments?: boolean
          push_dispatches?: boolean
          push_events?: boolean
          push_lifecycle?: boolean
          push_matches?: boolean
          push_mentions?: boolean
          push_practice?: boolean
          quiet_hours_end?: number | null
          quiet_hours_start?: number | null
          sms_dispatches?: boolean
          sms_enabled?: boolean
          sms_events?: boolean
          sms_quiet_end_hour?: number
          sms_quiet_start_hour?: number
          space_event_reminders?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_queue: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string | null
          id: string
          kind: string
          last_error: string | null
          max_attempts: number
          payload: Json
          run_after: string
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key?: string | null
          id?: string
          kind: string
          last_error?: string | null
          max_attempts?: number
          payload?: Json
          run_after?: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string | null
          id?: string
          kind?: string
          last_error?: string | null
          max_attempts?: number
          payload?: Json
          run_after?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          archived_at: string | null
          actor_id: string | null
          body: string | null
          created_at: string | null
          dedupe_key: string | null
          id: string
          read_at: string | null
          recipient_id: string
          reference_id: string | null
          reference_type: string | null
          type: string
          snoozed_until: string | null
        }
        Insert: {
          archived_at?: string | null
          actor_id?: string | null
          body?: string | null
          created_at?: string | null
          dedupe_key?: string | null
          id?: string
          read_at?: string | null
          recipient_id: string
          reference_id?: string | null
          reference_type?: string | null
          type: string
          snoozed_until?: string | null
        }
        Update: {
          archived_at?: string | null
          actor_id?: string | null
          body?: string | null
          created_at?: string | null
          dedupe_key?: string | null
          id?: string
          read_at?: string | null
          recipient_id?: string
          reference_id?: string | null
          reference_type?: string | null
          type?: string
          snoozed_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      nurture_enrollments: {
        Row: {
          contact_id: string
          created_at: string
          email: string
          enrolled_at: string
          id: string
          last_sent_at: string | null
          next_run_at: string
          next_step_order: number
          persona: string
          sequence_id: string
          status: string
          updated_at: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          email: string
          enrolled_at?: string
          id?: string
          last_sent_at?: string | null
          next_run_at?: string
          next_step_order?: number
          persona: string
          sequence_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          email?: string
          enrolled_at?: string
          id?: string
          last_sent_at?: string | null
          next_run_at?: string
          next_step_order?: number
          persona?: string
          sequence_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nurture_enrollments_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "nurture_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      nurture_sequences: {
        Row: {
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          name: string
          persona: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name: string
          persona: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name?: string
          persona?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nurture_sequences_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      nurture_steps: {
        Row: {
          block_json: Json | null
          body: string
          created_at: string
          delay_hours: number
          enabled: boolean
          id: string
          sequence_id: string
          step_order: number
          subject: string
          updated_at: string
        }
        Insert: {
          block_json?: Json | null
          body: string
          created_at?: string
          delay_hours?: number
          enabled?: boolean
          id?: string
          sequence_id: string
          step_order?: number
          subject: string
          updated_at?: string
        }
        Update: {
          block_json?: Json | null
          body?: string
          created_at?: string
          delay_hours?: number
          enabled?: boolean
          id?: string
          sequence_id?: string
          step_order?: number
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nurture_steps_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "nurture_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_budget_entries: {
        Row: {
          amount_cents: number
          category: string
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          spent_on: string
          updated_at: string | null
          updated_by: string | null
          vendor: string
        }
        Insert: {
          amount_cents: number
          category: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          spent_on: string
          updated_at?: string | null
          updated_by?: string | null
          vendor: string
        }
        Update: {
          amount_cents?: number
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          spent_on?: string
          updated_at?: string | null
          updated_by?: string | null
          vendor?: string
        }
        Relationships: [
          {
            foreignKeyName: "ops_budget_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_budget_entries_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_budget_months: {
        Row: {
          amount_cents: number
          category: string
          entered_at: string
          entered_by: string | null
          month: string
          note: string | null
        }
        Insert: {
          amount_cents: number
          category: string
          entered_at?: string
          entered_by?: string | null
          month: string
          note?: string | null
        }
        Update: {
          amount_cents?: number
          category?: string
          entered_at?: string
          entered_by?: string | null
          month?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ops_budget_months_entered_by_fkey"
            columns: ["entered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_checkin_items: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_on: string | null
          id: string
          owner_profile_id: string | null
          sort: number
          week_start: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_on?: string | null
          id?: string
          owner_profile_id?: string | null
          sort?: number
          week_start: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_on?: string | null
          id?: string
          owner_profile_id?: string | null
          sort?: number
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ops_checkin_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_checkin_items_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_checkin_items_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_checkin_items_week_start_fkey"
            columns: ["week_start"]
            isOneToOne: false
            referencedRelation: "ops_checkins"
            referencedColumns: ["week_start"]
          },
        ]
      }
      ops_checkins: {
        Row: {
          attendee_ids: string[]
          blockers: string[]
          build_next: string[]
          created_at: string
          created_by: string | null
          notes: string | null
          priorities: string[]
          snapshot: Json
          updated_at: string
          updated_by: string | null
          week_start: string
        }
        Insert: {
          attendee_ids?: string[]
          blockers?: string[]
          build_next?: string[]
          created_at?: string
          created_by?: string | null
          notes?: string | null
          priorities?: string[]
          snapshot?: Json
          updated_at?: string
          updated_by?: string | null
          week_start: string
        }
        Update: {
          attendee_ids?: string[]
          blockers?: string[]
          build_next?: string[]
          created_at?: string
          created_by?: string | null
          notes?: string | null
          priorities?: string[]
          snapshot?: Json
          updated_at?: string
          updated_by?: string | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ops_checkins_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_checkins_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_decisions: {
        Row: {
          amount_cents: number | null
          area: string
          created_at: string
          created_by: string | null
          decided_by: string[]
          decided_on: string | null
          decision: string
          id: string
          level: number
          links: Json
          reversal_note: string | null
          reversed_by: string | null
          reversed_on: string | null
          review_on: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          why: string | null
        }
        Insert: {
          amount_cents?: number | null
          area: string
          created_at?: string
          created_by?: string | null
          decided_by?: string[]
          decided_on?: string | null
          decision: string
          id?: string
          level: number
          links?: Json
          reversal_note?: string | null
          reversed_by?: string | null
          reversed_on?: string | null
          review_on?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          why?: string | null
        }
        Update: {
          amount_cents?: number | null
          area?: string
          created_at?: string
          created_by?: string | null
          decided_by?: string[]
          decided_on?: string | null
          decision?: string
          id?: string
          level?: number
          links?: Json
          reversal_note?: string | null
          reversed_by?: string | null
          reversed_on?: string | null
          review_on?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ops_decisions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_decisions_reversed_by_fkey"
            columns: ["reversed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_decisions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_grant_details: {
        Row: {
          awarded_cents: number | null
          created_at: string
          deal_id: string
          decision_expected: string | null
          entity: string | null
          funder: string | null
          links: Json
          note: string | null
          reports: Json
          restricted: boolean | null
          stage: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          awarded_cents?: number | null
          created_at?: string
          deal_id: string
          decision_expected?: string | null
          entity?: string | null
          funder?: string | null
          links?: Json
          note?: string | null
          reports?: Json
          restricted?: boolean | null
          stage?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          awarded_cents?: number | null
          created_at?: string
          deal_id?: string
          decision_expected?: string | null
          entity?: string | null
          funder?: string | null
          links?: Json
          note?: string | null
          reports?: Json
          restricted?: boolean | null
          stage?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ops_grant_details_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: true
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_grant_details_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_vendors: {
        Row: {
          access: Json
          account_ref: string | null
          archived_at: string | null
          archived_by: string | null
          billing_day: number | null
          category: string
          created_at: string
          created_by: string | null
          dashboard_url: string | null
          id: string
          last_reviewed_on: string | null
          login_method: string | null
          monthly_cost_cents: number | null
          name: string
          notes: string | null
          owner_profile_id: string | null
          plan: string | null
          purpose: string | null
          renews_on: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          access?: Json
          account_ref?: string | null
          archived_at?: string | null
          archived_by?: string | null
          billing_day?: number | null
          category?: string
          created_at?: string
          created_by?: string | null
          dashboard_url?: string | null
          id?: string
          last_reviewed_on?: string | null
          login_method?: string | null
          monthly_cost_cents?: number | null
          name: string
          notes?: string | null
          owner_profile_id?: string | null
          plan?: string | null
          purpose?: string | null
          renews_on?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          access?: Json
          account_ref?: string | null
          archived_at?: string | null
          archived_by?: string | null
          billing_day?: number | null
          category?: string
          created_at?: string
          created_by?: string | null
          dashboard_url?: string | null
          id?: string
          last_reviewed_on?: string | null
          login_method?: string | null
          monthly_cost_cents?: number | null
          name?: string
          notes?: string | null
          owner_profile_id?: string | null
          plan?: string | null
          purpose?: string | null
          renews_on?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ops_vendors_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_vendors_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_vendors_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ops_vendors_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      outposts: {
        Row: {
          created_at: string | null
          id: string
          name: string
          region_id: string | null
          slug: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          name: string
          region_id?: string | null
          slug: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          region_id?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "outposts_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "nexus_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_sends: {
        Row: {
          campaign_id: string | null
          contact_id: string | null
          created_at: string
          email: string
          error: string | null
          id: string
          resend_id: string | null
          space_id: string
          status: string
          updated_at: string
        }
        Insert: {
          campaign_id?: string | null
          contact_id?: string | null
          created_at?: string
          email: string
          error?: string | null
          id?: string
          resend_id?: string | null
          space_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string | null
          contact_id?: string | null
          created_at?: string
          email?: string
          error?: string | null
          id?: string
          resend_id?: string | null
          space_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_sends_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_sends_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_sends_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      page_chrome_overrides: {
        Row: {
          note: string | null
          rail: string
          route: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          note?: string | null
          rail: string
          route: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          note?: string | null
          rail?: string
          route?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "page_chrome_overrides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      page_content: {
        Row: {
          body: string | null
          cta_href: string | null
          cta_label: string | null
          description: string | null
          hero_image: string | null
          hero_image_asset_id: string | null
          route: string
          title: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body?: string | null
          cta_href?: string | null
          cta_label?: string | null
          description?: string | null
          hero_image?: string | null
          hero_image_asset_id?: string | null
          route: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string | null
          cta_href?: string | null
          cta_label?: string | null
          description?: string | null
          hero_image?: string | null
          hero_image_asset_id?: string | null
          route?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "page_content_hero_image_asset_id_fkey"
            columns: ["hero_image_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_content_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      page_settings: {
        Row: {
          header_image_asset_id: string | null
          header_image_focal: string | null
          header_image_url: string | null
          layout: Json | null
          og_image_asset_id: string | null
          og_image_url: string | null
          route: string
          seo_description: string | null
          seo_title: string | null
          space_id: string
          status: string
          updated_at: string
          updated_by: string | null
          visibility_role: string | null
        }
        Insert: {
          header_image_asset_id?: string | null
          header_image_focal?: string | null
          header_image_url?: string | null
          layout?: Json | null
          og_image_asset_id?: string | null
          og_image_url?: string | null
          route: string
          seo_description?: string | null
          seo_title?: string | null
          space_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          visibility_role?: string | null
        }
        Update: {
          header_image_asset_id?: string | null
          header_image_focal?: string | null
          header_image_url?: string | null
          layout?: Json | null
          og_image_asset_id?: string | null
          og_image_url?: string | null
          route?: string
          seo_description?: string | null
          seo_title?: string | null
          space_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          visibility_role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "page_settings_header_image_asset_id_fkey"
            columns: ["header_image_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_settings_og_image_asset_id_fkey"
            columns: ["og_image_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_settings_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      page_versions: {
        Row: {
          created_at: string
          created_by: string | null
          data: Json
          id: string
          note: string | null
          page_id: string
          revision: number
          space_id: string
          title: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          data: Json
          id?: string
          note?: string | null
          page_id: string
          revision: number
          space_id: string
          title?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: Json
          id?: string
          note?: string | null
          page_id?: string
          revision?: number
          space_id?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "page_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_versions_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_versions_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      pages: {
        Row: {
          data: Json
          id: string
          og_image_url: string | null
          published_at: string | null
          published_data: Json | null
          published_version_id: string | null
          seo_description: string | null
          seo_title: string | null
          slug: string
          space_id: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          data?: Json
          id?: string
          og_image_url?: string | null
          published_at?: string | null
          published_data?: Json | null
          published_version_id?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          space_id: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: Json
          id?: string
          og_image_url?: string | null
          published_at?: string | null
          published_data?: Json | null
          published_version_id?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          space_id?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pages_published_version_id_fkey"
            columns: ["published_version_id"]
            isOneToOne: false
            referencedRelation: "page_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pages_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pages_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_offers: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          member_terms: string | null
          partner_id: string
          quest_id: string | null
          title: string
          valid_until: string | null
          visits_required: number | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          member_terms?: string | null
          partner_id: string
          quest_id?: string | null
          title: string
          valid_until?: string | null
          visits_required?: number | null
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          member_terms?: string | null
          partner_id?: string
          quest_id?: string | null
          title?: string
          valid_until?: string | null
          visits_required?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_offers_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_offers_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_redemptions: {
        Row: {
          engagement_event_id: string | null
          id: string
          offer_id: string | null
          partner_id: string
          profile_id: string
          redeemed_at: string
          source: string | null
        }
        Insert: {
          engagement_event_id?: string | null
          id?: string
          offer_id?: string | null
          partner_id: string
          profile_id: string
          redeemed_at?: string
          source?: string | null
        }
        Update: {
          engagement_event_id?: string | null
          id?: string
          offer_id?: string | null
          partner_id?: string
          profile_id?: string
          redeemed_at?: string
          source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_redemptions_engagement_event_id_fkey"
            columns: ["engagement_event_id"]
            isOneToOne: false
            referencedRelation: "engagement_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_redemptions_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "partner_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_redemptions_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_redemptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      partners: {
        Row: {
          address: string | null
          category: string | null
          city: string | null
          contact_profile_id: string | null
          created_at: string
          description: string | null
          id: string
          location: unknown
          name: string
          slug: string
          status: string
          website: string | null
        }
        Insert: {
          address?: string | null
          category?: string | null
          city?: string | null
          contact_profile_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          location?: unknown
          name: string
          slug: string
          status?: string
          website?: string | null
        }
        Update: {
          address?: string | null
          category?: string | null
          city?: string | null
          contact_profile_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          location?: unknown
          name?: string
          slug?: string
          status?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partners_contact_profile_id_fkey"
            columns: ["contact_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pillars: {
        Row: {
          accent: string | null
          cover_image: string | null
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          name: string
          slug: string
        }
        Insert: {
          accent?: string | null
          cover_image?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          name: string
          slug: string
        }
        Update: {
          accent?: string | null
          cover_image?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
        }
        Relationships: []
      }
      platform_flag_events: {
        Row: {
          changed_by: string | null
          created_at: string
          flag_key: string
          id: string
          previous: boolean | null
          source: string
          value: boolean
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          flag_key: string
          id?: string
          previous?: boolean | null
          source?: string
          value: boolean
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          flag_key?: string
          id?: string
          previous?: boolean | null
          source?: string
          value?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "platform_flag_events_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_flags: {
        Row: {
          key: string
          updated_at: string | null
          value: boolean
        }
        Insert: {
          key: string
          updated_at?: string | null
          value?: boolean
        }
        Update: {
          key?: string
          updated_at?: string | null
          value?: boolean
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: string
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      playbook_runs: {
        Row: {
          actor_profile_id: string | null
          ended_at: string | null
          id: string
          outcome: string | null
          playbook_id: string
          space_id: string | null
          started_at: string
          status: string
          subject_id: string
          subject_kind: string
        }
        Insert: {
          actor_profile_id?: string | null
          ended_at?: string | null
          id?: string
          outcome?: string | null
          playbook_id: string
          space_id?: string | null
          started_at?: string
          status?: string
          subject_id: string
          subject_kind: string
        }
        Update: {
          actor_profile_id?: string | null
          ended_at?: string | null
          id?: string
          outcome?: string | null
          playbook_id?: string
          space_id?: string | null
          started_at?: string
          status?: string
          subject_id?: string
          subject_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "playbook_runs_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_runs_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      playbooks: {
        Row: {
          action_sequence: Json
          autonomy_tier: string
          created_at: string
          id: string
          slug: string
          space_id: string | null
          trigger_signal: string
          updated_at: string
        }
        Insert: {
          action_sequence?: Json
          autonomy_tier?: string
          created_at?: string
          id?: string
          slug: string
          space_id?: string | null
          trigger_signal: string
          updated_at?: string
        }
        Update: {
          action_sequence?: Json
          autonomy_tier?: string
          created_at?: string
          id?: string
          slug?: string
          space_id?: string | null
          trigger_signal?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "playbooks_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      podcast_shows: {
        Row: {
          author: string | null
          cover_asset_id: string | null
          created_at: string
          description: string | null
          explicit: boolean
          feed_visibility: string
          id: string
          itunes_category: string
          language: string
          owner_email: string | null
          owner_name: string | null
          slug: string
          space_id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          author?: string | null
          cover_asset_id?: string | null
          created_at?: string
          description?: string | null
          explicit?: boolean
          feed_visibility?: string
          id?: string
          itunes_category: string
          language?: string
          owner_email?: string | null
          owner_name?: string | null
          slug: string
          space_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          author?: string | null
          cover_asset_id?: string | null
          created_at?: string
          description?: string | null
          explicit?: boolean
          feed_visibility?: string
          id?: string
          itunes_category?: string
          language?: string
          owner_email?: string | null
          owner_name?: string | null
          slug?: string
          space_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_shows_cover_asset_id_fkey"
            columns: ["cover_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_shows_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      post_embeddings: {
        Row: {
          embedding: string | null
          post_id: string
          updated_at: string
        }
        Insert: {
          embedding?: string | null
          post_id: string
          updated_at?: string
        }
        Update: {
          embedding?: string | null
          post_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_embeddings_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: true
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_mentions: {
        Row: {
          created_at: string | null
          id: string
          post_id: string
          profile_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          post_id: string
          profile_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          post_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_mentions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_mentions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_poll_options: {
        Row: {
          created_at: string
          id: string
          label: string
          position: number
          post_id: string
          vote_count: number
        }
        Insert: {
          created_at?: string
          id?: string
          label: string
          position: number
          post_id: string
          vote_count?: number
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          position?: number
          post_id?: string
          vote_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "post_poll_options_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_poll_votes: {
        Row: {
          created_at: string
          option_id: string
          post_id: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          option_id: string
          post_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          option_id?: string
          post_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_poll_votes_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "post_poll_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_poll_votes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_poll_votes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_reactions: {
        Row: {
          created_at: string | null
          id: string
          post_id: string
          profile_id: string
          reaction_type: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          post_id: string
          profile_id: string
          reaction_type: string
        }
        Update: {
          created_at?: string | null
          id?: string
          post_id?: string
          profile_id?: string
          reaction_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_reactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          author_id: string
          body: string | null
          comment_count: number
          created_at: string | null
          engagement_score: number
          featured_at: string | null
          hidden_at: string | null
          hidden_by: string | null
          id: string
          is_pinned: boolean | null
          media_urls: string[] | null
          parent_id: string | null
          post_type: Database["public"]["Enums"]["post_type"] | null
          reaction_count: number
          reply_count: number
          scope_circle_id: string | null
          scope_event_id: string | null
          scope_id: string | null
          scope_profile_id: string | null
          scope_space_id: string | null
          updated_at: string | null
          visibility: Database["public"]["Enums"]["post_visibility"] | null
        }
        Insert: {
          author_id: string
          body?: string | null
          comment_count?: number
          created_at?: string | null
          engagement_score?: number
          featured_at?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          is_pinned?: boolean | null
          media_urls?: string[] | null
          parent_id?: string | null
          post_type?: Database["public"]["Enums"]["post_type"] | null
          reaction_count?: number
          reply_count?: number
          scope_circle_id?: string | null
          scope_event_id?: string | null
          scope_id?: string | null
          scope_profile_id?: string | null
          scope_space_id?: string | null
          updated_at?: string | null
          visibility?: Database["public"]["Enums"]["post_visibility"] | null
        }
        Update: {
          author_id?: string
          body?: string | null
          comment_count?: number
          created_at?: string | null
          engagement_score?: number
          featured_at?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          is_pinned?: boolean | null
          media_urls?: string[] | null
          parent_id?: string | null
          post_type?: Database["public"]["Enums"]["post_type"] | null
          reaction_count?: number
          reply_count?: number
          scope_circle_id?: string | null
          scope_event_id?: string | null
          scope_id?: string | null
          scope_profile_id?: string | null
          scope_space_id?: string | null
          updated_at?: string | null
          visibility?: Database["public"]["Enums"]["post_visibility"] | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_hidden_by_fkey"
            columns: ["hidden_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_scope_circle_id_fkey"
            columns: ["scope_circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_scope_event_id_fkey"
            columns: ["scope_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_scope_profile_id_fkey"
            columns: ["scope_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_scope_space_id_fkey"
            columns: ["scope_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_logs: {
        Row: {
          circle_id: string | null
          completed: boolean
          created_at: string
          id: string
          logged_for: string
          pillar_id: string | null
          practice_id: string | null
          primary_pct: number | null
          profile_id: string
          secondary_pillar_id: string | null
          seconds_done: number | null
          seconds_target: number | null
          support_evidence_version: number | null
          support_pillar_ids: string[] | null
          zaps_awarded: number | null
        }
        Insert: {
          circle_id?: string | null
          completed?: boolean
          created_at?: string
          id?: string
          logged_for?: string
          pillar_id?: string | null
          practice_id?: string | null
          primary_pct?: number | null
          profile_id: string
          secondary_pillar_id?: string | null
          seconds_done?: number | null
          seconds_target?: number | null
          support_evidence_version?: number | null
          support_pillar_ids?: string[] | null
          zaps_awarded?: number | null
        }
        Update: {
          circle_id?: string | null
          completed?: boolean
          created_at?: string
          id?: string
          logged_for?: string
          pillar_id?: string | null
          practice_id?: string | null
          primary_pct?: number | null
          profile_id?: string
          secondary_pillar_id?: string | null
          seconds_done?: number | null
          seconds_target?: number | null
          support_evidence_version?: number | null
          support_pillar_ids?: string[] | null
          zaps_awarded?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "practice_logs_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_logs_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_logs_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_logs_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_logs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_logs_secondary_pillar_id_fkey"
            columns: ["secondary_pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_sessions: {
        Row: {
          ended_at: string
          id: string
          mode: string
          note: string | null
          pattern: string | null
          practice_id: string | null
          profile_id: string
          seconds: number
          started_at: string | null
        }
        Insert: {
          ended_at?: string
          id?: string
          mode?: string
          note?: string | null
          pattern?: string | null
          practice_id?: string | null
          profile_id: string
          seconds?: number
          started_at?: string | null
        }
        Update: {
          ended_at?: string
          id?: string
          mode?: string
          note?: string | null
          pattern?: string | null
          practice_id?: string | null
          profile_id?: string
          seconds?: number
          started_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "practice_sessions_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_sessions_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_sessions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_slug_redirects: {
        Row: {
          created_at: string
          old_slug: string
          practice_id: string
        }
        Insert: {
          created_at?: string
          old_slug: string
          practice_id: string
        }
        Update: {
          created_at?: string
          old_slug?: string
          practice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_slug_redirects_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_slug_redirects_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_subcategories: {
        Row: {
          created_at: string
          description: string | null
          display_order: number
          domain_id: string
          id: string
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number
          domain_id: string
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number
          domain_id?: string
          id?: string
          name?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_subcategories_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_tag_defs: {
        Row: {
          created_at: string
          created_by: string | null
          domain_id: string | null
          id: string
          is_canonical: boolean
          label: string
          slug: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          domain_id?: string | null
          id?: string
          is_canonical?: boolean
          label: string
          slug: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          domain_id?: string | null
          id?: string
          is_canonical?: boolean
          label?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_tag_defs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_tag_defs_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_tags: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          practice_id: string
          source: string
          tag_id: string
        }
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          practice_id: string
          source?: string
          tag_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          practice_id?: string
          source?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_tags_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_tags_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_tags_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "practice_tag_defs"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_timer_sessions: {
        Row: {
          created_at: string
          id: string
          mode: string
          paused_at: string | null
          practice_id: string | null
          profile_id: string
          seconds_target: number | null
          setup: Json
          started_at: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          mode: string
          paused_at?: string | null
          practice_id?: string | null
          profile_id: string
          seconds_target?: number | null
          setup?: Json
          started_at: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          mode?: string
          paused_at?: string | null
          practice_id?: string | null
          profile_id?: string
          seconds_target?: number | null
          setup?: Json
          started_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_timer_sessions_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_timer_sessions_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_timer_sessions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      practices: {
        Row: {
          body: string | null
          breath_pattern: string | null
          cadence: string | null
          category: string | null
          created_at: string
          created_by: string | null
          description: string | null
          domain_id: string | null
          duration_locked: boolean
          duration_min: number | null
          embedding: string | null
          featured_at: string | null
          focus_details: Json
          header_image: string | null
          icon: string
          id: string
          is_public: boolean
          is_template: boolean
          merged_into: string | null
          mindless_mode:
            | Database["public"]["Enums"]["practice_mindless_mode"]
            | null
          movement_config: Json | null
          primary_pct: number
          remixed_from: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reward_note: string | null
          reward_zaps: number | null
          root_practice_id: string | null
          search_vector: unknown
          secondary_domain_id: string | null
          slug: string | null
          space_id: string | null
          status: string
          subcategory_id: string | null
          summary: string | null
          timer_kind: Database["public"]["Enums"]["practice_timer_kind"]
          title: string
          updated_at: string
          uses_timer: boolean | null
          warmup_message: string | null
          warmup_sec: number | null
          weight_class: string
        }
        Insert: {
          body?: string | null
          breath_pattern?: string | null
          cadence?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          domain_id?: string | null
          duration_locked?: boolean
          duration_min?: number | null
          embedding?: string | null
          featured_at?: string | null
          focus_details?: Json
          header_image?: string | null
          icon?: string
          id?: string
          is_public?: boolean
          is_template?: boolean
          merged_into?: string | null
          mindless_mode?:
            | Database["public"]["Enums"]["practice_mindless_mode"]
            | null
          movement_config?: Json | null
          primary_pct?: number
          remixed_from?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reward_note?: string | null
          reward_zaps?: number | null
          root_practice_id?: string | null
          search_vector?: unknown
          secondary_domain_id?: string | null
          slug?: string | null
          space_id?: string | null
          status?: string
          subcategory_id?: string | null
          summary?: string | null
          timer_kind?: Database["public"]["Enums"]["practice_timer_kind"]
          title: string
          updated_at?: string
          uses_timer?: boolean | null
          warmup_message?: string | null
          warmup_sec?: number | null
          weight_class?: string
        }
        Update: {
          body?: string | null
          breath_pattern?: string | null
          cadence?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          domain_id?: string | null
          duration_locked?: boolean
          duration_min?: number | null
          embedding?: string | null
          featured_at?: string | null
          focus_details?: Json
          header_image?: string | null
          icon?: string
          id?: string
          is_public?: boolean
          is_template?: boolean
          merged_into?: string | null
          mindless_mode?:
            | Database["public"]["Enums"]["practice_mindless_mode"]
            | null
          movement_config?: Json | null
          primary_pct?: number
          remixed_from?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reward_note?: string | null
          reward_zaps?: number | null
          root_practice_id?: string | null
          search_vector?: unknown
          secondary_domain_id?: string | null
          slug?: string | null
          space_id?: string | null
          status?: string
          subcategory_id?: string | null
          summary?: string | null
          timer_kind?: Database["public"]["Enums"]["practice_timer_kind"]
          title?: string
          updated_at?: string
          uses_timer?: boolean | null
          warmup_message?: string | null
          warmup_sec?: number | null
          weight_class?: string
        }
        Relationships: [
          {
            foreignKeyName: "practices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_remixed_from_fkey"
            columns: ["remixed_from"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_remixed_from_fkey"
            columns: ["remixed_from"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_root_practice_id_fkey"
            columns: ["root_practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_root_practice_id_fkey"
            columns: ["root_practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_secondary_domain_id_fkey"
            columns: ["secondary_domain_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "practice_subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_feature_gates: {
        Row: {
          enabled: boolean
          feature: string
          min_entitlement: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          enabled?: boolean
          feature: string
          min_entitlement?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          feature?: string
          min_entitlement?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pricing_feature_gates_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "pricing_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_stripe_prices: {
        Row: {
          archived: boolean
          key: string
          livemode: boolean | null
          stripe_account_id: string | null
          stripe_price_id: string | null
          stripe_product_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived?: boolean
          key: string
          livemode?: boolean | null
          stripe_account_id?: string | null
          stripe_price_id?: string | null
          stripe_product_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived?: boolean
          key?: string
          livemode?: boolean | null
          stripe_account_id?: string | null
          stripe_price_id?: string | null
          stripe_product_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pricing_stripe_prices_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_handle_history: {
        Row: {
          old_handle: string
          profile_id: string | null
          released_at: string
          reserved_until: string
        }
        Insert: {
          old_handle: string
          profile_id?: string | null
          released_at?: string
          reserved_until: string
        }
        Update: {
          old_handle?: string
          profile_id?: string | null
          released_at?: string
          reserved_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_handle_history_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_personas: {
        Row: {
          created_at: string
          entity_id: string | null
          id: string
          notes: string | null
          persona: string
          profile_id: string
          state: string
          stripe_account_id: string | null
          updated_at: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          created_at?: string
          entity_id?: string | null
          id?: string
          notes?: string | null
          persona: string
          profile_id: string
          state?: string
          stripe_account_id?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          entity_id?: string | null
          id?: string
          notes?: string | null
          persona?: string
          profile_id?: string
          state?: string
          stripe_account_id?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_personas_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_personas_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_personas_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_sender_aliases: {
        Row: {
          created_at: string
          email: string
          note: string | null
          profile_id: string
        }
        Insert: {
          created_at?: string
          email: string
          note?: string | null
          profile_id: string
        }
        Update: {
          created_at?: string
          email?: string
          note?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_sender_aliases_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          achievement_count: number
          acquisition: Json | null
          amplitude: number
          auth_user_id: string | null
          avatar_url: string | null
          bio: string | null
          city: string | null
          community_level: string
          community_role: Database["public"]["Enums"]["community_role"] | null
          created_at: string | null
          current_season_rank: Database["public"]["Enums"]["season_rank_enum"]
          current_season_zaps: number
          current_streak: number
          custom_title: string | null
          directory_visible: boolean
          discoverable_by: string
          discovery_radius_m: number
          display_name: string
          email_signature: string | null
          embedding: string | null
          entity_types: string[] | null
          feed_radius_m: number
          gamification_access_override: string | null
          ghost_mode: boolean
          handle: string
          header_image_asset_id: string | null
          header_image_url: string | null
          home_geocell_lat: number | null
          home_geocell_lng: number | null
          home_geog: unknown
          home_label: string | null
          home_lat: number | null
          home_lng: number | null
          home_timezone: string | null
          household_bundle_event_at: string | null
          household_bundle_id: string | null
          household_bundle_prior_tier: string | null
          household_bundle_seats: number | null
          household_bundle_tier: string | null
          id: string
          is_active: boolean | null
          is_crew_lead: boolean | null
          is_founding_member: boolean
          is_supporter: boolean
          is_system: boolean
          last_seen_at: string | null
          last_stripe_event_at: string | null
          lifetime_gems: number
          lifetime_rank: Database["public"]["Enums"]["season_rank_enum"]
          lifetime_zaps: number
          live_lat: number | null
          live_lng: number | null
          live_updated_at: string | null
          location_band: string
          location_mode: string
          locked_price_id: string | null
          longest_streak: number
          meetup_safety_ack_at: string | null
          membership_payment_status: string | null
          membership_tier: string
          meta: Json | null
          nexus_region_id: string | null
          phone: string | null
          profile_border: string | null
          profile_flair: string | null
          profile_theme: string | null
          referred_by_profile_id: string | null
          stripe_account_id: string | null
          stripe_charges_enabled: boolean
          stripe_customer_id: string | null
          stripe_details_submitted: boolean
          stripe_payouts_enabled: boolean
          suspended_at: string | null
          suspended_by: string | null
          suspended_reason: string | null
          suspended_until: string | null
          updated_at: string | null
          vcard: Json
          verification_method: string | null
          verified_at: string | null
          web_role: string
          website: string | null
        }
        Insert: {
          achievement_count?: number
          acquisition?: Json | null
          amplitude?: number
          auth_user_id?: string | null
          avatar_url?: string | null
          bio?: string | null
          city?: string | null
          community_level?: string
          community_role?: Database["public"]["Enums"]["community_role"] | null
          created_at?: string | null
          current_season_rank?: Database["public"]["Enums"]["season_rank_enum"]
          current_season_zaps?: number
          current_streak?: number
          custom_title?: string | null
          directory_visible?: boolean
          discoverable_by?: string
          discovery_radius_m?: number
          display_name: string
          email_signature?: string | null
          embedding?: string | null
          entity_types?: string[] | null
          feed_radius_m?: number
          gamification_access_override?: string | null
          ghost_mode?: boolean
          handle: string
          header_image_asset_id?: string | null
          header_image_url?: string | null
          home_geocell_lat?: number | null
          home_geocell_lng?: number | null
          home_geog?: unknown
          home_label?: string | null
          home_lat?: number | null
          home_lng?: number | null
          home_timezone?: string | null
          household_bundle_event_at?: string | null
          household_bundle_id?: string | null
          household_bundle_prior_tier?: string | null
          household_bundle_seats?: number | null
          household_bundle_tier?: string | null
          id?: string
          is_active?: boolean | null
          is_crew_lead?: boolean | null
          is_founding_member?: boolean
          is_supporter?: boolean
          is_system?: boolean
          last_seen_at?: string | null
          last_stripe_event_at?: string | null
          lifetime_gems?: number
          lifetime_rank?: Database["public"]["Enums"]["season_rank_enum"]
          lifetime_zaps?: number
          live_lat?: number | null
          live_lng?: number | null
          live_updated_at?: string | null
          location_band?: string
          location_mode?: string
          locked_price_id?: string | null
          longest_streak?: number
          meetup_safety_ack_at?: string | null
          membership_payment_status?: string | null
          membership_tier?: string
          meta?: Json | null
          nexus_region_id?: string | null
          phone?: string | null
          profile_border?: string | null
          profile_flair?: string | null
          profile_theme?: string | null
          referred_by_profile_id?: string | null
          stripe_account_id?: string | null
          stripe_charges_enabled?: boolean
          stripe_customer_id?: string | null
          stripe_details_submitted?: boolean
          stripe_payouts_enabled?: boolean
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string | null
          suspended_until?: string | null
          updated_at?: string | null
          vcard?: Json
          verification_method?: string | null
          verified_at?: string | null
          web_role?: string
          website?: string | null
        }
        Update: {
          achievement_count?: number
          acquisition?: Json | null
          amplitude?: number
          auth_user_id?: string | null
          avatar_url?: string | null
          bio?: string | null
          city?: string | null
          community_level?: string
          community_role?: Database["public"]["Enums"]["community_role"] | null
          created_at?: string | null
          current_season_rank?: Database["public"]["Enums"]["season_rank_enum"]
          current_season_zaps?: number
          current_streak?: number
          custom_title?: string | null
          directory_visible?: boolean
          discoverable_by?: string
          discovery_radius_m?: number
          display_name?: string
          email_signature?: string | null
          embedding?: string | null
          entity_types?: string[] | null
          feed_radius_m?: number
          gamification_access_override?: string | null
          ghost_mode?: boolean
          handle?: string
          header_image_asset_id?: string | null
          header_image_url?: string | null
          home_geocell_lat?: number | null
          home_geocell_lng?: number | null
          home_geog?: unknown
          home_label?: string | null
          home_lat?: number | null
          home_lng?: number | null
          home_timezone?: string | null
          household_bundle_event_at?: string | null
          household_bundle_id?: string | null
          household_bundle_prior_tier?: string | null
          household_bundle_seats?: number | null
          household_bundle_tier?: string | null
          id?: string
          is_active?: boolean | null
          is_crew_lead?: boolean | null
          is_founding_member?: boolean
          is_supporter?: boolean
          is_system?: boolean
          last_seen_at?: string | null
          last_stripe_event_at?: string | null
          lifetime_gems?: number
          lifetime_rank?: Database["public"]["Enums"]["season_rank_enum"]
          lifetime_zaps?: number
          live_lat?: number | null
          live_lng?: number | null
          live_updated_at?: string | null
          location_band?: string
          location_mode?: string
          locked_price_id?: string | null
          longest_streak?: number
          meetup_safety_ack_at?: string | null
          membership_payment_status?: string | null
          membership_tier?: string
          meta?: Json | null
          nexus_region_id?: string | null
          phone?: string | null
          profile_border?: string | null
          profile_flair?: string | null
          profile_theme?: string | null
          referred_by_profile_id?: string | null
          stripe_account_id?: string | null
          stripe_charges_enabled?: boolean
          stripe_customer_id?: string | null
          stripe_details_submitted?: boolean
          stripe_payouts_enabled?: boolean
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string | null
          suspended_until?: string | null
          updated_at?: string | null
          vcard?: Json
          verification_method?: string | null
          verified_at?: string | null
          web_role?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_header_image_asset_id_fkey"
            columns: ["header_image_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_household_bundle_id_fkey"
            columns: ["household_bundle_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_nexus_region_id_fkey"
            columns: ["nexus_region_id"]
            isOneToOne: false
            referencedRelation: "nexus_regions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_referred_by_profile_id_fkey"
            columns: ["referred_by_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_suspended_by_fkey"
            columns: ["suspended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_devices: {
        Row: {
          app_version: string | null
          created_at: string
          id: string
          last_seen_at: string
          platform: string
          profile_id: string
          provider: string
          token: string
        }
        Insert: {
          app_version?: string | null
          created_at?: string
          id?: string
          last_seen_at?: string
          platform: string
          profile_id: string
          provider: string
          token: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          id?: string
          last_seen_at?: string
          platform?: string
          profile_id?: string
          provider?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_devices_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          p256dh: string
          profile_id: string
          user_agent: string | null
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          profile_id: string
          user_agent?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          profile_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_codes: {
        Row: {
          active: boolean
          alt_target_url: string | null
          campaign_id: string | null
          circle_id: string | null
          created_at: string
          created_by: string | null
          destination_type: string
          event_id: string | null
          flyer: Json
          id: string
          node_id: string | null
          owner_profile_id: string | null
          page_path: string | null
          partner_id: string | null
          purpose: string | null
          scan_count: number
          slug: string
          source_tag: string | null
          space_id: string | null
          splash: Json | null
          style: Json
          switch_at: string | null
          target_url: string | null
          template_id: string | null
          title: string
          updated_at: string
          valid_from: string | null
          valid_until: string | null
        }
        Insert: {
          active?: boolean
          alt_target_url?: string | null
          campaign_id?: string | null
          circle_id?: string | null
          created_at?: string
          created_by?: string | null
          destination_type?: string
          event_id?: string | null
          flyer?: Json
          id?: string
          node_id?: string | null
          owner_profile_id?: string | null
          page_path?: string | null
          partner_id?: string | null
          purpose?: string | null
          scan_count?: number
          slug: string
          source_tag?: string | null
          space_id?: string | null
          splash?: Json | null
          style?: Json
          switch_at?: string | null
          target_url?: string | null
          template_id?: string | null
          title: string
          updated_at?: string
          valid_from?: string | null
          valid_until?: string | null
        }
        Update: {
          active?: boolean
          alt_target_url?: string | null
          campaign_id?: string | null
          circle_id?: string | null
          created_at?: string
          created_by?: string | null
          destination_type?: string
          event_id?: string | null
          flyer?: Json
          id?: string
          node_id?: string | null
          owner_profile_id?: string | null
          page_path?: string | null
          partner_id?: string | null
          purpose?: string | null
          scan_count?: number
          slug?: string
          source_tag?: string | null
          space_id?: string | null
          splash?: Json | null
          style?: Json
          switch_at?: string | null
          target_url?: string | null
          template_id?: string | null
          title?: string
          updated_at?: string
          valid_from?: string | null
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qr_codes_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "entry_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_codes_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_codes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_codes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_codes_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_codes_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_codes_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_codes_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_scans: {
        Row: {
          city: string | null
          country: string | null
          id: string
          lat: number | null
          lng: number | null
          medium: string
          profile_id: string | null
          qr_code_id: string
          scanned_at: string
          variant_key: string | null
        }
        Insert: {
          city?: string | null
          country?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          medium?: string
          profile_id?: string | null
          qr_code_id: string
          scanned_at?: string
          variant_key?: string | null
        }
        Update: {
          city?: string | null
          country?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          medium?: string
          profile_id?: string | null
          qr_code_id?: string
          scanned_at?: string
          variant_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qr_scans_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_scans_qr_code_id_fkey"
            columns: ["qr_code_id"]
            isOneToOne: false
            referencedRelation: "qr_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      quests: {
        Row: {
          accent: string | null
          created_at: string
          description: string | null
          emoji: string | null
          id: string
          name: string
          season: number | null
          slug: string
          sort_order: number
          status: string
        }
        Insert: {
          accent?: string | null
          created_at?: string
          description?: string | null
          emoji?: string | null
          id?: string
          name: string
          season?: number | null
          slug: string
          sort_order?: number
          status?: string
        }
        Update: {
          accent?: string | null
          created_at?: string
          description?: string | null
          emoji?: string | null
          id?: string
          name?: string
          season?: number | null
          slug?: string
          sort_order?: number
          status?: string
        }
        Relationships: []
      }
      recording_attachments: {
        Row: {
          created_at: string
          host_id: string
          host_kind: string
          id: string
          price: Json | null
          recording_id: string
          required_entitlement: string | null
          sort_order: number
        }
        Insert: {
          created_at?: string
          host_id: string
          host_kind: string
          id?: string
          price?: Json | null
          recording_id: string
          required_entitlement?: string | null
          sort_order?: number
        }
        Update: {
          created_at?: string
          host_id?: string
          host_kind?: string
          id?: string
          price?: Json | null
          recording_id?: string
          required_entitlement?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "recording_attachments_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      recording_reviews: {
        Row: {
          body: string
          created_at: string
          id: string
          rating: number
          recording_id: string
          reviewer_profile_id: string
          status: string
          updated_at: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          rating: number
          recording_id: string
          reviewer_profile_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          rating?: number
          recording_id?: string
          reviewer_profile_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recording_reviews_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recording_reviews_reviewer_profile_id_fkey"
            columns: ["reviewer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recordings: {
        Row: {
          chapters: Json | null
          created_at: string
          description: string | null
          duration_seconds: number | null
          id: string
          loom_asset_id: string
          media_kind: string
          price: Json | null
          published_at: string | null
          required_entitlement: string | null
          show_id: string | null
          slug: string | null
          sort_order: number
          space_id: string
          title: string
          transcript: string | null
          updated_at: string
          visibility: string
        }
        Insert: {
          chapters?: Json | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          id?: string
          loom_asset_id: string
          media_kind: string
          price?: Json | null
          published_at?: string | null
          required_entitlement?: string | null
          show_id?: string | null
          slug?: string | null
          sort_order?: number
          space_id: string
          title: string
          transcript?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          chapters?: Json | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          id?: string
          loom_asset_id?: string
          media_kind?: string
          price?: Json | null
          published_at?: string | null
          required_entitlement?: string | null
          show_id?: string | null
          slug?: string | null
          sort_order?: number
          space_id?: string
          title?: string
          transcript?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "recordings_loom_asset_id_fkey"
            columns: ["loom_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordings_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "podcast_shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordings_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      relay_pending_inquiries: {
        Row: {
          contact_id: string
          email: string
          inquiry_id: string
          question: string
          retry_at: string
          space_id: string
        }
        Insert: {
          contact_id: string
          email: string
          inquiry_id: string
          question: string
          retry_at?: string
          space_id: string
        }
        Update: {
          contact_id?: string
          email?: string
          inquiry_id?: string
          question?: string
          retry_at?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "relay_pending_inquiries_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "relay_pending_inquiries_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          created_at: string | null
          details: string | null
          id: string
          reason: string
          reporter_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          target_id: string
          target_type: string
        }
        Insert: {
          created_at?: string | null
          details?: string | null
          id?: string
          reason: string
          reporter_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string | null
          details?: string | null
          id?: string
          reason?: string
          reporter_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      resonance_consent: {
        Row: {
          created_at: string
          opted_in: boolean
          opted_out_as_target: boolean
          profile_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          opted_in?: boolean
          opted_out_as_target?: boolean
          profile_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          opted_in?: boolean
          opted_out_as_target?: boolean
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "resonance_consent_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      resonance_density_cells: {
        Row: {
          active_members: number
          computed_at: string
          density_score: number
          geocell_lat: number
          geocell_lng: number
          nexus_region_id: string | null
          recent_circles: number
          recent_events: number
          recent_posts: number
        }
        Insert: {
          active_members?: number
          computed_at?: string
          density_score?: number
          geocell_lat: number
          geocell_lng: number
          nexus_region_id?: string | null
          recent_circles?: number
          recent_events?: number
          recent_posts?: number
        }
        Update: {
          active_members?: number
          computed_at?: string
          density_score?: number
          geocell_lat?: number
          geocell_lng?: number
          nexus_region_id?: string | null
          recent_circles?: number
          recent_events?: number
          recent_posts?: number
        }
        Relationships: [
          {
            foreignKeyName: "resonance_density_cells_nexus_region_id_fkey"
            columns: ["nexus_region_id"]
            isOneToOne: false
            referencedRelation: "nexus_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      resonance_edges: {
        Row: {
          a_pid: string
          affinity: Json
          b_pid: string
          created_at: string
          expires_at: string
          reasons: Json
          score: number
          updated_at: string
        }
        Insert: {
          a_pid: string
          affinity?: Json
          b_pid: string
          created_at?: string
          expires_at: string
          reasons?: Json
          score?: number
          updated_at?: string
        }
        Update: {
          a_pid?: string
          affinity?: Json
          b_pid?: string
          created_at?: string
          expires_at?: string
          reasons?: Json
          score?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "resonance_edges_a_pid_fkey"
            columns: ["a_pid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resonance_edges_b_pid_fkey"
            columns: ["b_pid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      resonance_embeddings: {
        Row: {
          embedding: string | null
          profile_id: string
          updated_at: string
        }
        Insert: {
          embedding?: string | null
          profile_id: string
          updated_at?: string
        }
        Update: {
          embedding?: string | null
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "resonance_embeddings_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      resonance_matches: {
        Row: {
          a_optin: boolean
          a_pid: string
          accepted_at: string | null
          b_optin: boolean
          b_pid: string
          created_at: string
          updated_at: string
        }
        Insert: {
          a_optin?: boolean
          a_pid: string
          accepted_at?: string | null
          b_optin?: boolean
          b_pid: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          a_optin?: boolean
          a_pid?: string
          accepted_at?: string | null
          b_optin?: boolean
          b_pid?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "resonance_matches_a_pid_fkey"
            columns: ["a_pid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resonance_matches_b_pid_fkey"
            columns: ["b_pid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      retired_space_circles: {
        Row: {
          circle_id: string
          retired_at: string
          slug: string
          space_id: string
        }
        Insert: {
          circle_id: string
          retired_at?: string
          slug: string
          space_id: string
        }
        Update: {
          circle_id?: string
          retired_at?: string
          slug?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "retired_space_circles_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: true
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "retired_space_circles_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      reward_grants: {
        Row: {
          amount: number
          detail: string | null
          granted_at: string
          id: string
          profile_id: string
          reward_kind: string
          rule_key: string
        }
        Insert: {
          amount?: number
          detail?: string | null
          granted_at?: string
          id?: string
          profile_id: string
          reward_kind: string
          rule_key: string
        }
        Update: {
          amount?: number
          detail?: string | null
          granted_at?: string
          id?: string
          profile_id?: string
          reward_kind?: string
          rule_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "reward_grants_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      room_members: {
        Row: {
          is_admin: boolean
          joined_at: string
          last_read_at: string | null
          profile_id: string
          room_id: string
        }
        Insert: {
          is_admin?: boolean
          joined_at?: string
          last_read_at?: string | null
          profile_id: string
          room_id: string
        }
        Update: {
          is_admin?: boolean
          joined_at?: string
          last_read_at?: string | null
          profile_id?: string
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_members_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      room_messages: {
        Row: {
          author_id: string
          body: string
          created_at: string
          embedding: string | null
          id: string
          media_url: string | null
          parent_id: string | null
          room_id: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          embedding?: string | null
          id?: string
          media_url?: string | null
          parent_id?: string | null
          room_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          embedding?: string | null
          id?: string
          media_url?: string | null
          parent_id?: string | null
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_messages_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "room_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_messages_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          created_at: string
          creator_id: string | null
          description: string | null
          id: string
          last_message_at: string | null
          member_count: number
          name: string
          scope_id: string | null
          visibility: string
        }
        Insert: {
          created_at?: string
          creator_id?: string | null
          description?: string | null
          id?: string
          last_message_at?: string | null
          member_count?: number
          name: string
          scope_id?: string | null
          visibility?: string
        }
        Update: {
          created_at?: string
          creator_id?: string | null
          description?: string | null
          id?: string
          last_message_at?: string | null
          member_count?: number
          name?: string
          scope_id?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_disputes: {
        Row: {
          amount_cents: number
          decided_at: string | null
          dispute_id: string
          opened_at: string
          outcome: string
          stripe_payment_intent_id: string
        }
        Insert: {
          amount_cents: number
          decided_at?: string | null
          dispute_id: string
          opened_at?: string
          outcome: string
          stripe_payment_intent_id: string
        }
        Update: {
          amount_cents?: number
          decided_at?: string | null
          dispute_id?: string
          opened_at?: string
          outcome?: string
          stripe_payment_intent_id?: string
        }
        Relationships: []
      }
      scanner_devices: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          id: string
          label: string
          last_seen_at: string | null
          revoked_at: string | null
          secret_hash: string
          space_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          label: string
          last_seen_at?: string | null
          revoked_at?: string | null
          secret_hash: string
          space_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string
          last_seen_at?: string | null
          revoked_at?: string | null
          secret_hash?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scanner_devices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scanner_devices_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      season_challenges: {
        Row: {
          category: Database["public"]["Enums"]["achievement_category"]
          created_at: string
          criteria: Json
          description: string
          difficulty: Database["public"]["Enums"]["challenge_difficulty"]
          id: string
          is_active: boolean
          journey_id: string | null
          name: string
          season: number
          slug: string
          sort_order: number
          target: number
          valid_from: string | null
          valid_until: string | null
          zaps_reward: number
        }
        Insert: {
          category: Database["public"]["Enums"]["achievement_category"]
          created_at?: string
          criteria?: Json
          description: string
          difficulty?: Database["public"]["Enums"]["challenge_difficulty"]
          id?: string
          is_active?: boolean
          journey_id?: string | null
          name: string
          season?: number
          slug: string
          sort_order?: number
          target?: number
          valid_from?: string | null
          valid_until?: string | null
          zaps_reward?: number
        }
        Update: {
          category?: Database["public"]["Enums"]["achievement_category"]
          created_at?: string
          criteria?: Json
          description?: string
          difficulty?: Database["public"]["Enums"]["challenge_difficulty"]
          id?: string
          is_active?: boolean
          journey_id?: string | null
          name?: string
          season?: number
          slug?: string
          sort_order?: number
          target?: number
          valid_from?: string | null
          valid_until?: string | null
          zaps_reward?: number
        }
        Relationships: [
          {
            foreignKeyName: "season_challenges_journey_id_fkey"
            columns: ["journey_id"]
            isOneToOne: false
            referencedRelation: "journey_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      season_trophies: {
        Row: {
          challenges_completed: number
          created_at: string
          final_rank: string
          final_zaps: number
          gems_converted: number
          id: string
          profile_id: string
          season: number
        }
        Insert: {
          challenges_completed?: number
          created_at?: string
          final_rank: string
          final_zaps?: number
          gems_converted?: number
          id?: string
          profile_id: string
          season: number
        }
        Update: {
          challenges_completed?: number
          created_at?: string
          final_rank?: string
          final_zaps?: number
          gems_converted?: number
          id?: string
          profile_id?: string
          season?: number
        }
        Relationships: [
          {
            foreignKeyName: "season_trophies_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seasons: {
        Row: {
          created_at: string
          ends_at: string | null
          id: string
          name: string
          season_number: number
          starts_at: string
          status: string
          theme: string | null
        }
        Insert: {
          created_at?: string
          ends_at?: string | null
          id?: string
          name: string
          season_number: number
          starts_at?: string
          status?: string
          theme?: string | null
        }
        Update: {
          created_at?: string
          ends_at?: string | null
          id?: string
          name?: string
          season_number?: number
          starts_at?: string
          status?: string
          theme?: string | null
        }
        Relationships: []
      }
      segments: {
        Row: {
          created_at: string
          created_by: string | null
          definition: Json
          description: string | null
          id: string
          is_system: boolean
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          definition: Json
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          definition?: Json
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "segments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seo_competitors: {
        Row: {
          created_at: string
          domain: string
          id: string
          label: string
        }
        Insert: {
          created_at?: string
          domain: string
          id?: string
          label: string
        }
        Update: {
          created_at?: string
          domain?: string
          id?: string
          label?: string
        }
        Relationships: []
      }
      seo_keywords: {
        Row: {
          active: boolean
          created_at: string
          id: string
          intent: string
          keyword: string
          location: string
          source: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          intent?: string
          keyword: string
          location?: string
          source?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          intent?: string
          keyword?: string
          location?: string
          source?: string
        }
        Relationships: []
      }
      seo_rank_checks: {
        Row: {
          checked_on: string
          completed_at: string | null
          created_at: string
          error: string | null
          id: string
          keyword_id: string
          our_position: number | null
          our_url: string | null
          provider: string
          results: Json
          status: string
          task_id: string | null
        }
        Insert: {
          checked_on: string
          completed_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          keyword_id: string
          our_position?: number | null
          our_url?: string | null
          provider: string
          results?: Json
          status?: string
          task_id?: string | null
        }
        Update: {
          checked_on?: string
          completed_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          keyword_id?: string
          our_position?: number | null
          our_url?: string | null
          provider?: string
          results?: Json
          status?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "seo_rank_checks_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "seo_keywords"
            referencedColumns: ["id"]
          },
        ]
      }
      sequence_overrides: {
        Row: {
          audience: string | null
          created_at: string
          data: Json
          slug: string
          splash: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          audience?: string | null
          created_at?: string
          data?: Json
          slug: string
          splash?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          audience?: string | null
          created_at?: string
          data?: Json
          slug?: string
          splash?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sequence_overrides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      share_link_opens: {
        Row: {
          day: string
          link_id: string
          opens: number
        }
        Insert: {
          day: string
          link_id: string
          opens?: number
        }
        Update: {
          day?: string
          link_id?: string
          opens?: number
        }
        Relationships: [
          {
            foreignKeyName: "share_link_opens_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "share_links"
            referencedColumns: ["id"]
          },
        ]
      }
      share_links: {
        Row: {
          created_at: string
          id: string
          path: string
          sharer_profile_id: string | null
          slug: string
        }
        Insert: {
          created_at?: string
          id?: string
          path: string
          sharer_profile_id?: string | null
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          path?: string
          sharer_profile_id?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "share_links_sharer_profile_id_fkey"
            columns: ["sharer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      signup_leads: {
        Row: {
          attribution: Json
          claim_token_hash: string | null
          converted_at: string | null
          converted_profile_id: string | null
          created_at: string
          display_name: string | null
          email: string
          first_name: string | null
          handle: string | null
          id: string
          last_name: string | null
          payload: Json
          recovery_sent_at: string | null
          source: string
          step_reached: number
          updated_at: string
        }
        Insert: {
          attribution?: Json
          claim_token_hash?: string | null
          converted_at?: string | null
          converted_profile_id?: string | null
          created_at?: string
          display_name?: string | null
          email: string
          first_name?: string | null
          handle?: string | null
          id?: string
          last_name?: string | null
          payload?: Json
          recovery_sent_at?: string | null
          source: string
          step_reached?: number
          updated_at?: string
        }
        Update: {
          attribution?: Json
          claim_token_hash?: string | null
          converted_at?: string | null
          converted_profile_id?: string | null
          created_at?: string
          display_name?: string | null
          email?: string
          first_name?: string | null
          handle?: string | null
          id?: string
          last_name?: string | null
          payload?: Json
          recovery_sent_at?: string | null
          source?: string
          step_reached?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "signup_leads_converted_profile_id_fkey"
            columns: ["converted_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_consent: {
        Row: {
          consent_text: string | null
          created_at: string
          id: string
          ip_address: unknown
          note: string | null
          phone: string
          profile_id: string
          source: string
          status: string
          user_agent: string | null
        }
        Insert: {
          consent_text?: string | null
          created_at?: string
          id?: string
          ip_address?: unknown
          note?: string | null
          phone: string
          profile_id: string
          source?: string
          status: string
          user_agent?: string | null
        }
        Update: {
          consent_text?: string | null
          created_at?: string
          id?: string
          ip_address?: unknown
          note?: string | null
          phone?: string
          profile_id?: string
          source?: string
          status?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sms_consent_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_automation_rules: {
        Row: {
          action_config: Json
          action_type: string
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          name: string
          space_id: string
          trigger_event: string
          updated_at: string
        }
        Insert: {
          action_config?: Json
          action_type?: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name: string
          space_id: string
          trigger_event: string
          updated_at?: string
        }
        Update: {
          action_config?: Json
          action_type?: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name?: string
          space_id?: string
          trigger_event?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_automation_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_automation_rules_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_availability: {
        Row: {
          created_at: string
          end_minute: number
          id: string
          schedule_id: string | null
          service_type_id: string | null
          slot_minutes: number
          space_id: string
          start_minute: number
          timezone: string
          weekday: number
        }
        Insert: {
          created_at?: string
          end_minute: number
          id?: string
          schedule_id?: string | null
          service_type_id?: string | null
          slot_minutes?: number
          space_id: string
          start_minute: number
          timezone?: string
          weekday: number
        }
        Update: {
          created_at?: string
          end_minute?: number
          id?: string
          schedule_id?: string | null
          service_type_id?: string | null
          slot_minutes?: number
          space_id?: string
          start_minute?: number
          timezone?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_availability_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "space_availability_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_availability_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "space_service_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_availability_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_availability_overrides: {
        Row: {
          created_at: string
          end_minute: number | null
          id: string
          is_blackout: boolean
          on_date: string
          schedule_id: string
          start_minute: number | null
        }
        Insert: {
          created_at?: string
          end_minute?: number | null
          id?: string
          is_blackout?: boolean
          on_date: string
          schedule_id: string
          start_minute?: number | null
        }
        Update: {
          created_at?: string
          end_minute?: number | null
          id?: string
          is_blackout?: boolean
          on_date?: string
          schedule_id?: string
          start_minute?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "space_availability_overrides_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "space_availability_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      space_availability_schedules: {
        Row: {
          active: boolean
          booking_window_days: number
          buffer_after_minutes: number
          buffer_before_minutes: number
          created_at: string
          id: string
          min_notice_minutes: number
          name: string
          space_id: string
          timezone: string
        }
        Insert: {
          active?: boolean
          booking_window_days?: number
          buffer_after_minutes?: number
          buffer_before_minutes?: number
          created_at?: string
          id?: string
          min_notice_minutes?: number
          name?: string
          space_id: string
          timezone?: string
        }
        Update: {
          active?: boolean
          booking_window_days?: number
          buffer_after_minutes?: number
          buffer_before_minutes?: number
          created_at?: string
          id?: string
          min_notice_minutes?: number
          name?: string
          space_id?: string
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_availability_schedules_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_benefit_redemptions: {
        Row: {
          amount_cents: number
          benefit_id: string
          created_at: string
          held_until: string | null
          id: string
          member_profile_id: string
          period_key: string
          released_at: string | null
          source_key: string | null
        }
        Insert: {
          amount_cents?: number
          benefit_id: string
          created_at?: string
          held_until?: string | null
          id?: string
          member_profile_id: string
          period_key?: string
          released_at?: string | null
          source_key?: string | null
        }
        Update: {
          amount_cents?: number
          benefit_id?: string
          created_at?: string
          held_until?: string | null
          id?: string
          member_profile_id?: string
          period_key?: string
          released_at?: string | null
          source_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_benefit_redemptions_benefit_id_fkey"
            columns: ["benefit_id"]
            isOneToOne: false
            referencedRelation: "space_member_benefits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_benefit_redemptions_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_billing_agreements: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          interval: string
          label: string | null
          method: string
          note: string | null
          overdue_notice_sent_at: string | null
          paid_through: string
          plan: string
          reminder_30_sent_at: string | null
          reminder_7_sent_at: string | null
          space_id: string
          started_at: string
          status: string
          updated_at: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          interval?: string
          label?: string | null
          method?: string
          note?: string | null
          overdue_notice_sent_at?: string | null
          paid_through: string
          plan: string
          reminder_30_sent_at?: string | null
          reminder_7_sent_at?: string | null
          space_id: string
          started_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          interval?: string
          label?: string | null
          method?: string
          note?: string | null
          overdue_notice_sent_at?: string | null
          paid_through?: string
          plan?: string
          reminder_30_sent_at?: string | null
          reminder_7_sent_at?: string | null
          space_id?: string
          started_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_billing_agreements_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_bookings: {
        Row: {
          answers: Json | null
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          ends_at: string
          guest_confirm_expires_at: string | null
          guest_confirm_token: string | null
          guest_confirmed_at: string | null
          guest_email: string | null
          guest_name: string | null
          guest_opt_in: boolean
          id: string
          member_profile_id: string | null
          note: string | null
          order_id: string | null
          product_id: string | null
          refund_by_space: boolean | null
          rescheduled_from: string | null
          room_key: string | null
          service_type_id: string | null
          space_id: string
          starts_at: string
          status: string
          visit_event_id: string | null
        }
        Insert: {
          answers?: Json | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          ends_at: string
          guest_confirm_expires_at?: string | null
          guest_confirm_token?: string | null
          guest_confirmed_at?: string | null
          guest_email?: string | null
          guest_name?: string | null
          guest_opt_in?: boolean
          id?: string
          member_profile_id?: string | null
          note?: string | null
          order_id?: string | null
          product_id?: string | null
          refund_by_space?: boolean | null
          rescheduled_from?: string | null
          room_key?: string | null
          service_type_id?: string | null
          space_id: string
          starts_at: string
          status?: string
          visit_event_id?: string | null
        }
        Update: {
          answers?: Json | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          ends_at?: string
          guest_confirm_expires_at?: string | null
          guest_confirm_token?: string | null
          guest_confirmed_at?: string | null
          guest_email?: string | null
          guest_name?: string | null
          guest_opt_in?: boolean
          id?: string
          member_profile_id?: string | null
          note?: string | null
          order_id?: string | null
          product_id?: string | null
          refund_by_space?: boolean | null
          rescheduled_from?: string | null
          room_key?: string | null
          service_type_id?: string | null
          space_id?: string
          starts_at?: string
          status?: string
          visit_event_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_bookings_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_bookings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_bookings_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_bookings_rescheduled_from_fkey"
            columns: ["rescheduled_from"]
            isOneToOne: false
            referencedRelation: "space_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_bookings_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "space_service_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_bookings_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_calendar_day_notes: {
        Row: {
          created_at: string
          created_by: string | null
          ends_on: string | null
          id: string
          label: string
          sort: number
          space_id: string
          starts_on: string | null
          updated_at: string
          visibility: string
          weekdays: number[] | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          id?: string
          label: string
          sort?: number
          space_id: string
          starts_on?: string | null
          updated_at?: string
          visibility?: string
          weekdays?: number[] | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          id?: string
          label?: string
          sort?: number
          space_id?: string
          starts_on?: string | null
          updated_at?: string
          visibility?: string
          weekdays?: number[] | null
        }
        Relationships: [
          {
            foreignKeyName: "space_calendar_day_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_calendar_day_notes_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_calendar_entries: {
        Row: {
          all_day: boolean
          blocks_time: boolean
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string
          exception_dates: string[]
          hold_expires_at: string | null
          id: string
          kind: string
          location: string | null
          metadata: Json
          notes: string | null
          option_group: string | null
          plan_id: string | null
          published_event_id: string | null
          recurrence_rule: string | null
          removed_at: string | null
          removed_by: string | null
          source_id: string | null
          source_kind: string | null
          space_id: string
          stage: string | null
          starts_at: string
          status: string
          time_zone: string
          title: string
          updated_at: string
          visibility: string
        }
        Insert: {
          all_day?: boolean
          blocks_time?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at: string
          exception_dates?: string[]
          hold_expires_at?: string | null
          id?: string
          kind: string
          location?: string | null
          metadata?: Json
          notes?: string | null
          option_group?: string | null
          plan_id?: string | null
          published_event_id?: string | null
          recurrence_rule?: string | null
          removed_at?: string | null
          removed_by?: string | null
          source_id?: string | null
          source_kind?: string | null
          space_id: string
          stage?: string | null
          starts_at: string
          status?: string
          time_zone?: string
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          all_day?: boolean
          blocks_time?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string
          exception_dates?: string[]
          hold_expires_at?: string | null
          id?: string
          kind?: string
          location?: string | null
          metadata?: Json
          notes?: string | null
          option_group?: string | null
          plan_id?: string | null
          published_event_id?: string | null
          recurrence_rule?: string | null
          removed_at?: string | null
          removed_by?: string | null
          source_id?: string | null
          source_kind?: string | null
          space_id?: string
          stage?: string | null
          starts_at?: string
          status?: string
          time_zone?: string
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_calendar_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_calendar_entries_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_calendar_entries_published_event_id_fkey"
            columns: ["published_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_calendar_entries_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_calendar_entries_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_calendar_private_feeds: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          revoked_at: string | null
          space_id: string
          token: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          revoked_at?: string | null
          space_id: string
          token: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          revoked_at?: string | null
          space_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_calendar_private_feeds_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_calendar_private_feeds_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_calendar_sync_connections: {
        Row: {
          calendar_id: string
          calendar_label: string | null
          conflicts: Json
          connected_by: string | null
          created_at: string
          id: string
          last_error: string | null
          last_synced_at: string | null
          nonce_expires_at: string | null
          nonce_hash: string | null
          pending_ciphertext: string | null
          provider: string
          space_id: string
          state: string
          tokens_ciphertext: string | null
          updated_at: string
        }
        Insert: {
          calendar_id?: string
          calendar_label?: string | null
          conflicts?: Json
          connected_by?: string | null
          created_at?: string
          id: string
          last_error?: string | null
          last_synced_at?: string | null
          nonce_expires_at?: string | null
          nonce_hash?: string | null
          pending_ciphertext?: string | null
          provider: string
          space_id: string
          state: string
          tokens_ciphertext?: string | null
          updated_at?: string
        }
        Update: {
          calendar_id?: string
          calendar_label?: string | null
          conflicts?: Json
          connected_by?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          nonce_expires_at?: string | null
          nonce_hash?: string | null
          pending_ciphertext?: string | null
          provider?: string
          space_id?: string
          state?: string
          tokens_ciphertext?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_calendar_sync_connections_connected_by_fkey"
            columns: ["connected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_calendar_sync_connections_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_collaborations: {
        Row: {
          collaborator_space_id: string
          created_at: string
          host_space_id: string
          id: string
          invited_by_space_id: string
          requested_by: string | null
          responded_at: string | null
          responded_by: string | null
          status: string
        }
        Insert: {
          collaborator_space_id: string
          created_at?: string
          host_space_id: string
          id?: string
          invited_by_space_id: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
        }
        Update: {
          collaborator_space_id?: string
          created_at?: string
          host_space_id?: string
          id?: string
          invited_by_space_id?: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_collaborations_collaborator_space_id_fkey"
            columns: ["collaborator_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_collaborations_host_space_id_fkey"
            columns: ["host_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_collaborations_invited_by_space_id_fkey"
            columns: ["invited_by_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_collaborations_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_collaborations_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_discovery_connections: {
        Row: {
          actor_profile_id: string
          consent_id: string
          expires_at: string | null
          id: string
          nonce_expires_at: string | null
          nonce_hash: string | null
          pending_ciphertext: string | null
          property_scope: string
          property_url: string
          provider: string
          revision: number
          scopes: string[]
          space_id: string
          state: string
          tokens_ciphertext: string | null
          updated_at: string
        }
        Insert: {
          actor_profile_id: string
          consent_id: string
          expires_at?: string | null
          id: string
          nonce_expires_at?: string | null
          nonce_hash?: string | null
          pending_ciphertext?: string | null
          property_scope: string
          property_url: string
          provider: string
          revision?: number
          scopes?: string[]
          space_id: string
          state: string
          tokens_ciphertext?: string | null
          updated_at?: string
        }
        Update: {
          actor_profile_id?: string
          consent_id?: string
          expires_at?: string | null
          id?: string
          nonce_expires_at?: string | null
          nonce_hash?: string | null
          pending_ciphertext?: string | null
          property_scope?: string
          property_url?: string
          provider?: string
          revision?: number
          scopes?: string[]
          space_id?: string
          state?: string
          tokens_ciphertext?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_discovery_connections_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_discovery_connections_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_domain_purchases: {
        Row: {
          auto_renew: boolean
          created_at: string
          currency: string
          domain: string
          failure_reason: string | null
          id: string
          markup_cents: number
          paid_at: string | null
          price_cents: number
          purchased_at: string | null
          refunded_at: string | null
          registrant: Json | null
          renewal_due_at: string | null
          renewal_intent_id: string | null
          renewal_order_id: string | null
          renewal_price_cents: number | null
          renewal_state: string | null
          renewal_vercel_cents: number | null
          renews_at: string | null
          space_id: string
          status: string
          stripe_checkout_session_id: string
          stripe_customer_id: string | null
          stripe_payment_intent_id: string | null
          updated_at: string
          vercel_order_id: string | null
          vercel_price_cents: number
          years: number
        }
        Insert: {
          auto_renew?: boolean
          created_at?: string
          currency?: string
          domain: string
          failure_reason?: string | null
          id?: string
          markup_cents: number
          paid_at?: string | null
          price_cents: number
          purchased_at?: string | null
          refunded_at?: string | null
          registrant?: Json | null
          renewal_due_at?: string | null
          renewal_intent_id?: string | null
          renewal_order_id?: string | null
          renewal_price_cents?: number | null
          renewal_state?: string | null
          renewal_vercel_cents?: number | null
          renews_at?: string | null
          space_id: string
          status?: string
          stripe_checkout_session_id: string
          stripe_customer_id?: string | null
          stripe_payment_intent_id?: string | null
          updated_at?: string
          vercel_order_id?: string | null
          vercel_price_cents: number
          years?: number
        }
        Update: {
          auto_renew?: boolean
          created_at?: string
          currency?: string
          domain?: string
          failure_reason?: string | null
          id?: string
          markup_cents?: number
          paid_at?: string | null
          price_cents?: number
          purchased_at?: string | null
          refunded_at?: string | null
          registrant?: Json | null
          renewal_due_at?: string | null
          renewal_intent_id?: string | null
          renewal_order_id?: string | null
          renewal_price_cents?: number | null
          renewal_state?: string | null
          renewal_vercel_cents?: number | null
          renews_at?: string | null
          space_id?: string
          status?: string
          stripe_checkout_session_id?: string
          stripe_customer_id?: string | null
          stripe_payment_intent_id?: string | null
          updated_at?: string
          vercel_order_id?: string | null
          vercel_price_cents?: number
          years?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_domain_purchases_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_donation_asks: {
        Row: {
          created_at: string
          description: string | null
          fund_label: string
          id: string
          is_active: boolean
          space_id: string
          suggested_amounts_cents: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          fund_label: string
          id?: string
          is_active?: boolean
          space_id: string
          suggested_amounts_cents?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          fund_label?: string
          id?: string
          is_active?: boolean
          space_id?: string
          suggested_amounts_cents?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_donation_asks_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_donations: {
        Row: {
          amount_cents: number
          ask_id: string | null
          created_at: string
          currency: string
          disputed_at: string | null
          donor_profile_id: string | null
          id: string
          message: string | null
          platform_fee_cents: number
          receipt_state: string | null
          refund_ledger_pending: boolean
          refunded_at: string | null
          source: string
          space_id: string
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          succeeded_at: string | null
          updated_at: string
        }
        Insert: {
          amount_cents: number
          ask_id?: string | null
          created_at?: string
          currency?: string
          disputed_at?: string | null
          donor_profile_id?: string | null
          id?: string
          message?: string | null
          platform_fee_cents?: number
          receipt_state?: string | null
          refund_ledger_pending?: boolean
          refunded_at?: string | null
          source?: string
          space_id: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          succeeded_at?: string | null
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          ask_id?: string | null
          created_at?: string
          currency?: string
          disputed_at?: string | null
          donor_profile_id?: string | null
          id?: string
          message?: string | null
          platform_fee_cents?: number
          receipt_state?: string | null
          refund_ledger_pending?: boolean
          refunded_at?: string | null
          source?: string
          space_id?: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          succeeded_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_donations_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "space_donation_asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_donations_donor_profile_id_fkey"
            columns: ["donor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_donations_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_drip_enrollments: {
        Row: {
          contact_id: string
          created_at: string
          current_step: number
          email: string
          id: string
          last_sent_at: string | null
          next_run_at: string
          sending_started_at: string | null
          sequence_id: string
          space_id: string
          status: string
          updated_at: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          current_step?: number
          email: string
          id?: string
          last_sent_at?: string | null
          next_run_at: string
          sending_started_at?: string | null
          sequence_id: string
          space_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          current_step?: number
          email?: string
          id?: string
          last_sent_at?: string | null
          next_run_at?: string
          sending_started_at?: string | null
          sequence_id?: string
          space_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_drip_enrollments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_drip_enrollments_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "space_drip_sequences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_drip_enrollments_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_drip_sequences: {
        Row: {
          audience: Json
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          name: string
          space_id: string
          updated_at: string
        }
        Insert: {
          audience?: Json
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name: string
          space_id: string
          updated_at?: string
        }
        Update: {
          audience?: Json
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name?: string
          space_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_drip_sequences_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_drip_sequences_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_drip_steps: {
        Row: {
          block_json: Json | null
          body: string
          created_at: string
          delay_hours: number
          enabled: boolean
          id: string
          kind: string
          preheader: string | null
          sequence_id: string
          skip_to: number | null
          space_id: string
          step_order: number
          subject: string
          updated_at: string
        }
        Insert: {
          block_json?: Json | null
          body: string
          created_at?: string
          delay_hours?: number
          enabled?: boolean
          id?: string
          kind?: string
          preheader?: string | null
          sequence_id: string
          skip_to?: number | null
          space_id: string
          step_order?: number
          subject: string
          updated_at?: string
        }
        Update: {
          block_json?: Json | null
          body?: string
          created_at?: string
          delay_hours?: number
          enabled?: boolean
          id?: string
          kind?: string
          preheader?: string | null
          sequence_id?: string
          skip_to?: number | null
          space_id?: string
          step_order?: number
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_drip_steps_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "space_drip_sequences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_drip_steps_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_email_domain_operations: {
        Row: {
          created_at: string
          domain: string
          id: string
          lease_until: string | null
          nonce: string
          owner_profile_id: string | null
          provider_domain_id: string | null
          space_id: string
          started_at: string | null
          state: string
        }
        Insert: {
          created_at?: string
          domain: string
          id?: string
          lease_until?: string | null
          nonce?: string
          owner_profile_id?: string | null
          provider_domain_id?: string | null
          space_id: string
          started_at?: string | null
          state?: string
        }
        Update: {
          created_at?: string
          domain?: string
          id?: string
          lease_until?: string | null
          nonce?: string
          owner_profile_id?: string | null
          provider_domain_id?: string | null
          space_id?: string
          started_at?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_email_domain_operations_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_email_domain_operations_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_email_domains: {
        Row: {
          created_at: string
          domain: string
          id: string
          last_verified_at: string | null
          paused_at: string | null
          provider_domain_id: string
          sending_verified: boolean
          space_id: string
        }
        Insert: {
          created_at?: string
          domain: string
          id?: string
          last_verified_at?: string | null
          paused_at?: string | null
          provider_domain_id: string
          sending_verified?: boolean
          space_id: string
        }
        Update: {
          created_at?: string
          domain?: string
          id?: string
          last_verified_at?: string | null
          paused_at?: string | null
          provider_domain_id?: string
          sending_verified?: boolean
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_email_domains_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_email_events: {
        Row: {
          contact_email: string | null
          created_at: string
          id: string
          kind: string
          send_id: string | null
          space_id: string
          url: string | null
        }
        Insert: {
          contact_email?: string | null
          created_at?: string
          id?: string
          kind: string
          send_id?: string | null
          space_id: string
          url?: string | null
        }
        Update: {
          contact_email?: string | null
          created_at?: string
          id?: string
          kind?: string
          send_id?: string | null
          space_id?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_email_events_send_id_fkey"
            columns: ["send_id"]
            isOneToOne: false
            referencedRelation: "outreach_sends"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_email_events_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_email_identities: {
        Row: {
          created_at: string
          display_name: string
          domain_id: string
          id: string
          local_part: string
          paused_at: string | null
          space_id: string
        }
        Insert: {
          created_at?: string
          display_name: string
          domain_id: string
          id?: string
          local_part: string
          paused_at?: string | null
          space_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          domain_id?: string
          id?: string
          local_part?: string
          paused_at?: string | null
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_email_identities_domain_id_space_id_fkey"
            columns: ["domain_id", "space_id"]
            isOneToOne: false
            referencedRelation: "space_email_domains"
            referencedColumns: ["id", "space_id"]
          },
          {
            foreignKeyName: "space_email_identities_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_email_identity_defaults: {
        Row: {
          identity_id: string
          purpose: string
          space_id: string
        }
        Insert: {
          identity_id: string
          purpose: string
          space_id: string
        }
        Update: {
          identity_id?: string
          purpose?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_email_identity_defaults_identity_id_space_id_fkey"
            columns: ["identity_id", "space_id"]
            isOneToOne: false
            referencedRelation: "space_email_identities"
            referencedColumns: ["id", "space_id"]
          },
          {
            foreignKeyName: "space_email_identity_defaults_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_email_reply_aliases: {
        Row: {
          alias_key: string
          conversation_id: string
          conversation_ref: string
          created_at: string
          local_prefix: string
          receiving_domain: string
          revoked_at: string | null
          space_id: string
          version: number
        }
        Insert: {
          alias_key: string
          conversation_id: string
          conversation_ref: string
          created_at?: string
          local_prefix: string
          receiving_domain: string
          revoked_at?: string | null
          space_id: string
          version?: number
        }
        Update: {
          alias_key?: string
          conversation_id?: string
          conversation_ref?: string
          created_at?: string
          local_prefix?: string
          receiving_domain?: string
          revoked_at?: string | null
          space_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_email_reply_aliases_conversation_id_space_id_fkey"
            columns: ["conversation_id", "space_id"]
            isOneToOne: false
            referencedRelation: "comms_conversations"
            referencedColumns: ["id", "space_id"]
          },
          {
            foreignKeyName: "space_email_reply_aliases_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_email_reply_quarantine: {
        Row: {
          created_at: string
          id: string
          message_fingerprint: string
          reason: string
          recipient_fingerprint: string
        }
        Insert: {
          created_at?: string
          id?: string
          message_fingerprint: string
          reason: string
          recipient_fingerprint: string
        }
        Update: {
          created_at?: string
          id?: string
          message_fingerprint?: string
          reason?: string
          recipient_fingerprint?: string
        }
        Relationships: []
      }
      space_email_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          name: string
          space_id: string
          subject: string
          updated_at: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          name: string
          space_id: string
          subject?: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          name?: string
          space_id?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_email_templates_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_enrollments: {
        Row: {
          created_at: string
          enrolled_at: string
          id: string
          member_profile_id: string
          program_id: string
          space_id: string
          status: string
        }
        Insert: {
          created_at?: string
          enrolled_at?: string
          id?: string
          member_profile_id: string
          program_id: string
          space_id: string
          status?: string
        }
        Update: {
          created_at?: string
          enrolled_at?: string
          id?: string
          member_profile_id?: string
          program_id?: string
          space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_enrollments_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_enrollments_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "space_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_enrollments_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_faqs: {
        Row: {
          answer: string
          created_at: string
          id: string
          position: number
          question: string
          space_id: string
          updated_at: string
        }
        Insert: {
          answer?: string
          created_at?: string
          id?: string
          position?: number
          question?: string
          space_id: string
          updated_at?: string
        }
        Update: {
          answer?: string
          created_at?: string
          id?: string
          position?: number
          question?: string
          space_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_faqs_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_follower_event_reminders_sent: {
        Row: {
          created_at: string
          event_id: string
          id: string
          lead: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          lead: string
          profile_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          lead?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_follower_event_reminders_sent_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_follower_event_reminders_sent_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_follows: {
        Row: {
          created_at: string
          follower_profile_id: string
          id: string
          space_id: string
        }
        Insert: {
          created_at?: string
          follower_profile_id: string
          id?: string
          space_id: string
        }
        Update: {
          created_at?: string
          follower_profile_id?: string
          id?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_follows_follower_profile_id_fkey"
            columns: ["follower_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_follows_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_function_type_defaults: {
        Row: {
          enabled: boolean
          fn: string
          min_role: string
          type: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          enabled?: boolean
          fn: string
          min_role?: string
          type: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          fn?: string
          min_role?: string
          type?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_function_type_defaults_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_guest_memberships: {
        Row: {
          billing_interval: string
          claimed_at: string | null
          claimed_membership_id: string | null
          claimed_profile_id: string | null
          created_at: string
          guest_email: string
          id: string
          payment_status: string | null
          space_id: string
          status: string
          stripe_subscription_id: string
          tier_id: string
          updated_at: string
        }
        Insert: {
          billing_interval?: string
          claimed_at?: string | null
          claimed_membership_id?: string | null
          claimed_profile_id?: string | null
          created_at?: string
          guest_email: string
          id?: string
          payment_status?: string | null
          space_id: string
          status?: string
          stripe_subscription_id: string
          tier_id: string
          updated_at?: string
        }
        Update: {
          billing_interval?: string
          claimed_at?: string | null
          claimed_membership_id?: string | null
          claimed_profile_id?: string | null
          created_at?: string
          guest_email?: string
          id?: string
          payment_status?: string | null
          space_id?: string
          status?: string
          stripe_subscription_id?: string
          tier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_guest_memberships_claimed_membership_id_fkey"
            columns: ["claimed_membership_id"]
            isOneToOne: false
            referencedRelation: "space_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_guest_memberships_claimed_profile_id_fkey"
            columns: ["claimed_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_guest_memberships_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_guest_memberships_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      space_inbox_addresses: {
        Row: {
          created_at: string
          dns_records: Json
          dns_written_at: string | null
          domain: string
          id: string
          local_part: string
          provider_domain_id: string | null
          space_id: string
          state: string
          updated_at: string
          verified_at: string | null
        }
        Insert: {
          created_at?: string
          dns_records?: Json
          dns_written_at?: string | null
          domain: string
          id?: string
          local_part?: string
          provider_domain_id?: string | null
          space_id: string
          state?: string
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          dns_records?: Json
          dns_written_at?: string | null
          domain?: string
          id?: string
          local_part?: string
          provider_domain_id?: string | null
          space_id?: string
          state?: string
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_inbox_addresses_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: true
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          invited_profile_id: string | null
          role: string
          space_id: string
          status: string
          token: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          invited_profile_id?: string | null
          role?: string
          space_id: string
          status?: string
          token: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          invited_profile_id?: string | null
          role?: string
          space_id?: string
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_invites_invited_profile_id_fkey"
            columns: ["invited_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_invites_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_launch: {
        Row: {
          buildout: Json | null
          cancel_requested_at: string | null
          cancelled_at: string | null
          clock_active_ms: number
          clock_last_beat_at: string | null
          completed_at: string | null
          current_step: string
          id: string
          intents: string[]
          minimized: boolean
          niche: string | null
          owner_id: string
          space_id: string | null
          stage: string
          started_at: string
          steps: Json
          updated_at: string
        }
        Insert: {
          buildout?: Json | null
          cancel_requested_at?: string | null
          cancelled_at?: string | null
          clock_active_ms?: number
          clock_last_beat_at?: string | null
          completed_at?: string | null
          current_step?: string
          id?: string
          intents?: string[]
          minimized?: boolean
          niche?: string | null
          owner_id: string
          space_id?: string | null
          stage?: string
          started_at?: string
          steps?: Json
          updated_at?: string
        }
        Update: {
          buildout?: Json | null
          cancel_requested_at?: string | null
          cancelled_at?: string | null
          clock_active_ms?: number
          clock_last_beat_at?: string | null
          completed_at?: string | null
          current_step?: string
          id?: string
          intents?: string[]
          minimized?: boolean
          niche?: string | null
          owner_id?: string
          space_id?: string | null
          stage?: string
          started_at?: string
          steps?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_launch_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_launch_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_loyalty_programs: {
        Row: {
          created_at: string
          geofence: boolean
          reward_note: string | null
          reward_title: string
          reward_value_cents: number
          space_id: string
          stamps_required: number
          status: string
          surprise_odds: number
          updated_at: string
          updated_by: string | null
          welcome_stamps: number
        }
        Insert: {
          created_at?: string
          geofence?: boolean
          reward_note?: string | null
          reward_title?: string
          reward_value_cents?: number
          space_id: string
          stamps_required?: number
          status?: string
          surprise_odds?: number
          updated_at?: string
          updated_by?: string | null
          welcome_stamps?: number
        }
        Update: {
          created_at?: string
          geofence?: boolean
          reward_note?: string | null
          reward_title?: string
          reward_value_cents?: number
          space_id?: string
          stamps_required?: number
          status?: string
          surprise_odds?: number
          updated_at?: string
          updated_by?: string | null
          welcome_stamps?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_loyalty_programs_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: true
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_loyalty_programs_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_member_benefits: {
        Row: {
          created_at: string
          ends_at: string | null
          id: string
          is_active: boolean
          kind: string
          label: string
          max_uses: number | null
          period: string | null
          scope: string
          space_id: string
          starts_at: string | null
          value: number
        }
        Insert: {
          created_at?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          kind: string
          label: string
          max_uses?: number | null
          period?: string | null
          scope?: string
          space_id: string
          starts_at?: string | null
          value?: number
        }
        Update: {
          created_at?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          label?: string
          max_uses?: number | null
          period?: string | null
          scope?: string
          space_id?: string
          starts_at?: string | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_member_benefits_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_members: {
        Row: {
          created_at: string
          id: string
          invited_by: string | null
          profile_id: string
          role: string
          space_id: string
          status: string
        }
        Insert: {
          created_at?: string
          id?: string
          invited_by?: string | null
          profile_id: string
          role?: string
          space_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by?: string | null
          profile_id?: string
          role?: string
          space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_members_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_members_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_membership_tiers: {
        Row: {
          annual_price_cents: number | null
          benefits: Json
          capacity: number | null
          circle_id: string | null
          created_at: string
          description: string | null
          id: string
          interval: string
          is_active: boolean
          name: string
          price_cents: number
          sort: number
          space_id: string
          stripe_product_id: string | null
          waitlist: boolean
        }
        Insert: {
          annual_price_cents?: number | null
          benefits?: Json
          capacity?: number | null
          circle_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          interval?: string
          is_active?: boolean
          name: string
          price_cents?: number
          sort?: number
          space_id: string
          stripe_product_id?: string | null
          waitlist?: boolean
        }
        Update: {
          annual_price_cents?: number | null
          benefits?: Json
          capacity?: number | null
          circle_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          interval?: string
          is_active?: boolean
          name?: string
          price_cents?: number
          sort?: number
          space_id?: string
          stripe_product_id?: string | null
          waitlist?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "space_membership_tiers_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_membership_tiers_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_memberships: {
        Row: {
          billing_interval: string
          created_at: string
          id: string
          member_profile_id: string
          payment_status: string | null
          place_offered_at: string | null
          space_id: string
          started_at: string
          status: string
          stripe_subscription_id: string | null
          tier_id: string
        }
        Insert: {
          billing_interval?: string
          created_at?: string
          id?: string
          member_profile_id: string
          payment_status?: string | null
          place_offered_at?: string | null
          space_id: string
          started_at?: string
          status?: string
          stripe_subscription_id?: string | null
          tier_id: string
        }
        Update: {
          billing_interval?: string
          created_at?: string
          id?: string
          member_profile_id?: string
          payment_status?: string | null
          place_offered_at?: string | null
          space_id?: string
          started_at?: string
          status?: string
          stripe_subscription_id?: string | null
          tier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_memberships_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_memberships_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_memberships_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      space_nonprofit_verifications: {
        Row: {
          created_at: string
          ein: string | null
          id: string
          note: string | null
          org_legal_name: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          space_id: string
          status: string
          submitted_at: string
          submitted_by: string | null
        }
        Insert: {
          created_at?: string
          ein?: string | null
          id?: string
          note?: string | null
          org_legal_name?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          space_id: string
          status?: string
          submitted_at?: string
          submitted_by?: string | null
        }
        Update: {
          created_at?: string
          ein?: string | null
          id?: string
          note?: string | null
          org_legal_name?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          space_id?: string
          status?: string
          submitted_at?: string
          submitted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_nonprofit_verifications_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_nonprofit_verifications_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_nonprofit_verifications_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_plan_activity: {
        Row: {
          actor_profile_id: string | null
          actor_space_id: string
          created_at: string
          entry_id: string | null
          id: string
          kind: string
          plan_id: string | null
          summary: string
        }
        Insert: {
          actor_profile_id?: string | null
          actor_space_id: string
          created_at?: string
          entry_id?: string | null
          id?: string
          kind: string
          plan_id?: string | null
          summary: string
        }
        Update: {
          actor_profile_id?: string | null
          actor_space_id?: string
          created_at?: string
          entry_id?: string | null
          id?: string
          kind?: string
          plan_id?: string | null
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_plan_activity_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_activity_actor_space_id_fkey"
            columns: ["actor_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_activity_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "space_calendar_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_activity_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      space_plan_members: {
        Row: {
          added_by: string | null
          created_at: string
          plan_id: string
          profile_id: string
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          plan_id: string
          profile_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          plan_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_plan_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_members_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_plan_allocations: {
        Row: {
          billing_interval: string | null
          closed_at: string | null
          closed_by_event_id: string | null
          created_at: string
          effective_from: string
          effective_to: string | null
          feature_key: string
          id: string
          period_end: string | null
          period_start: string | null
          plan_code: string | null
          quantity: number
          source_event_id: string
          source_kind: string
          space_id: string
          stripe_subscription_id: string
          version: number
        }
        Insert: {
          billing_interval?: string | null
          closed_at?: string | null
          closed_by_event_id?: string | null
          created_at?: string
          effective_from: string
          effective_to?: string | null
          feature_key: string
          id?: string
          period_end?: string | null
          period_start?: string | null
          plan_code?: string | null
          quantity: number
          source_event_id: string
          source_kind: string
          space_id: string
          stripe_subscription_id: string
          version: number
        }
        Update: {
          billing_interval?: string | null
          closed_at?: string | null
          closed_by_event_id?: string | null
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          feature_key?: string
          id?: string
          period_end?: string | null
          period_start?: string | null
          plan_code?: string | null
          quantity?: number
          source_event_id?: string
          source_kind?: string
          space_id?: string
          stripe_subscription_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_plan_allocations_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_plan_comments: {
        Row: {
          author_profile_id: string | null
          body: string
          created_at: string
          entry_id: string | null
          id: string
          plan_id: string | null
          removed_at: string | null
          removed_by: string | null
          space_id: string
          task_id: string | null
        }
        Insert: {
          author_profile_id?: string | null
          body: string
          created_at?: string
          entry_id?: string | null
          id?: string
          plan_id?: string | null
          removed_at?: string | null
          removed_by?: string | null
          space_id: string
          task_id?: string | null
        }
        Update: {
          author_profile_id?: string | null
          body?: string
          created_at?: string
          entry_id?: string | null
          id?: string
          plan_id?: string | null
          removed_at?: string | null
          removed_by?: string | null
          space_id?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_plan_comments_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_comments_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "space_calendar_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_comments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_comments_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_comments_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "crm_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      space_plan_playbooks: {
        Row: {
          created_at: string
          created_by: string | null
          event_defaults: Json
          event_type: string
          id: string
          notes: string | null
          role_holders: Json
          runs_on: string
          slug: string | null
          space_id: string
          steps: Json
          task_titles: string[]
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          event_defaults?: Json
          event_type?: string
          id?: string
          notes?: string | null
          role_holders?: Json
          runs_on?: string
          slug?: string | null
          space_id: string
          steps?: Json
          task_titles?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          event_defaults?: Json
          event_type?: string
          id?: string
          notes?: string | null
          role_holders?: Json
          runs_on?: string
          slug?: string | null
          space_id?: string
          steps?: Json
          task_titles?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_plan_playbooks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_playbooks_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_plan_shares: {
        Row: {
          created_at: string
          guest_space_id: string
          id: string
          plan_id: string
          requested_by: string | null
          responded_at: string | null
          responded_by: string | null
          status: string
        }
        Insert: {
          created_at?: string
          guest_space_id: string
          id?: string
          plan_id: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          guest_space_id?: string
          id?: string
          plan_id?: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_plan_shares_guest_space_id_fkey"
            columns: ["guest_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_shares_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_shares_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plan_shares_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_plans: {
        Row: {
          accepted_at: string | null
          archived_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          due_on: string | null
          files: Json
          hold_until: string | null
          id: string
          labels: string[]
          links: Json
          notes: string | null
          owner_profile_id: string | null
          playbook_id: string | null
          space_id: string
          stage: string
          start_on: string | null
          status: string
          target_kind: string
          title: string
          updated_at: string
          visibility: string
        }
        Insert: {
          accepted_at?: string | null
          archived_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          due_on?: string | null
          files?: Json
          hold_until?: string | null
          id?: string
          labels?: string[]
          links?: Json
          notes?: string | null
          owner_profile_id?: string | null
          playbook_id?: string | null
          space_id: string
          stage?: string
          start_on?: string | null
          status?: string
          target_kind?: string
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          accepted_at?: string | null
          archived_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          due_on?: string | null
          files?: Json
          hold_until?: string | null
          id?: string
          labels?: string[]
          links?: Json
          notes?: string | null
          owner_profile_id?: string | null
          playbook_id?: string | null
          space_id?: string
          stage?: string
          start_on?: string | null
          status?: string
          target_kind?: string
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_plans_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plans_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plans_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plans_playbook_id_fkey"
            columns: ["playbook_id"]
            isOneToOne: false
            referencedRelation: "space_plan_playbooks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_plans_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_private_state: {
        Row: {
          coach_profile: Json | null
          discovery_consent: Json | null
          program_overview: string | null
          space_id: string
          updated_at: string
          website_editor: Json | null
        }
        Insert: {
          coach_profile?: Json | null
          discovery_consent?: Json | null
          program_overview?: string | null
          space_id: string
          updated_at?: string
          website_editor?: Json | null
        }
        Update: {
          coach_profile?: Json | null
          discovery_consent?: Json | null
          program_overview?: string | null
          space_id?: string
          updated_at?: string
          website_editor?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "space_private_state_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: true
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_programs: {
        Row: {
          capacity: number
          created_at: string
          description: string | null
          ends_on: string | null
          id: string
          is_published: boolean
          name: string
          schedule: string | null
          space_id: string
          starts_on: string | null
          updated_at: string
        }
        Insert: {
          capacity?: number
          created_at?: string
          description?: string | null
          ends_on?: string | null
          id?: string
          is_published?: boolean
          name: string
          schedule?: string | null
          space_id: string
          starts_on?: string | null
          updated_at?: string
        }
        Update: {
          capacity?: number
          created_at?: string
          description?: string | null
          ends_on?: string | null
          id?: string
          is_published?: boolean
          name?: string
          schedule?: string | null
          space_id?: string
          starts_on?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_programs_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_reviews: {
        Row: {
          author_profile_id: string
          body: string
          created_at: string
          id: string
          rating: number
          response_at: string | null
          response_author_profile_id: string | null
          response_body: string | null
          space_id: string
          status: string
        }
        Insert: {
          author_profile_id: string
          body?: string
          created_at?: string
          id?: string
          rating: number
          response_at?: string | null
          response_author_profile_id?: string | null
          response_body?: string | null
          space_id: string
          status?: string
        }
        Update: {
          author_profile_id?: string
          body?: string
          created_at?: string
          id?: string
          rating?: number
          response_at?: string | null
          response_author_profile_id?: string | null
          response_body?: string | null
          space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_reviews_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_reviews_response_author_profile_id_fkey"
            columns: ["response_author_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_reviews_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_segments: {
        Row: {
          created_at: string
          definition: Json
          field_keys: string[]
          id: string
          name: string
          space_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          definition?: Json
          field_keys?: string[]
          id?: string
          name: string
          space_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          definition?: Json
          field_keys?: string[]
          id?: string
          name?: string
          space_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_segments_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_service_types: {
        Row: {
          active: boolean
          cancellation_fee_cents: number | null
          created_at: string
          deposit_cents: number | null
          description: string | null
          duration_minutes: number
          id: string
          name: string
          price_cents: number | null
          product_id: string | null
          questions: Json
          room_key: string | null
          sort_order: number
          space_id: string
        }
        Insert: {
          active?: boolean
          cancellation_fee_cents?: number | null
          created_at?: string
          deposit_cents?: number | null
          description?: string | null
          duration_minutes?: number
          id?: string
          name: string
          price_cents?: number | null
          product_id?: string | null
          questions?: Json
          room_key?: string | null
          sort_order?: number
          space_id: string
        }
        Update: {
          active?: boolean
          cancellation_fee_cents?: number | null
          created_at?: string
          deposit_cents?: number | null
          description?: string | null
          duration_minutes?: number
          id?: string
          name?: string
          price_cents?: number | null
          product_id?: string | null
          questions?: Json
          room_key?: string | null
          sort_order?: number
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_service_types_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_service_types_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_spotlight_clicks: {
        Row: {
          clicked_at: string
          id: number
          space_id: string
          target: string
        }
        Insert: {
          clicked_at?: string
          id?: never
          space_id: string
          target: string
        }
        Update: {
          clicked_at?: string
          id?: never
          space_id?: string
          target?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_spotlight_clicks_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_standing: {
        Row: {
          attendance: number
          audience: number
          care: number
          commons: number
          computed_at: string
          gatherings_held: number
          programs: number
          rooms: number
          space_id: string
          standing_score: number
          upcoming_gatherings: number
        }
        Insert: {
          attendance?: number
          audience?: number
          care?: number
          commons?: number
          computed_at?: string
          gatherings_held?: number
          programs?: number
          rooms?: number
          space_id: string
          standing_score?: number
          upcoming_gatherings?: number
        }
        Update: {
          attendance?: number
          audience?: number
          care?: number
          commons?: number
          computed_at?: string
          gatherings_held?: number
          programs?: number
          rooms?: number
          space_id?: string
          standing_score?: number
          upcoming_gatherings?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_standing_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: true
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_subscription_items: {
        Row: {
          created_at: string
          id: string
          interval: string
          item_key: string
          locked_price_id: string | null
          quantity: number
          space_id: string
          status: string
          stripe_subscription_item_id: string | null
          trial_ends_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          interval?: string
          item_key: string
          locked_price_id?: string | null
          quantity?: number
          space_id: string
          status?: string
          stripe_subscription_item_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          interval?: string
          item_key?: string
          locked_price_id?: string | null
          quantity?: number
          space_id?: string
          status?: string
          stripe_subscription_item_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_subscription_items_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_tags: {
        Row: {
          chip_type: string | null
          created_at: string
          id: string
          label: string
          node_id: string | null
          removed_at: string | null
          space_id: string
          uid: string | null
          written_by: string | null
        }
        Insert: {
          chip_type?: string | null
          created_at?: string
          id?: string
          label?: string
          node_id?: string | null
          removed_at?: string | null
          space_id: string
          uid?: string | null
          written_by?: string | null
        }
        Update: {
          chip_type?: string | null
          created_at?: string
          id?: string
          label?: string
          node_id?: string | null
          removed_at?: string | null
          space_id?: string
          uid?: string | null
          written_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_tags_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_tags_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_tags_written_by_fkey"
            columns: ["written_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      space_ticket_rsvps: {
        Row: {
          created_at: string
          id: string
          member_profile_id: string
          reserved_at: string
          space_id: string
          status: string
          tier_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          member_profile_id: string
          reserved_at?: string
          space_id: string
          status?: string
          tier_id: string
        }
        Update: {
          created_at?: string
          id?: string
          member_profile_id?: string
          reserved_at?: string
          space_id?: string
          status?: string
          tier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_ticket_rsvps_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_ticket_rsvps_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_ticket_rsvps_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "space_ticket_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      space_ticket_tiers: {
        Row: {
          capacity: number | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          kind: string
          name: string
          sort: number
          space_id: string
        }
        Insert: {
          capacity?: number | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          sort?: number
          space_id: string
        }
        Update: {
          capacity?: number | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          sort?: number
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_ticket_tiers_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_tier_benefits: {
        Row: {
          benefit_id: string
          created_at: string
          tier_id: string
        }
        Insert: {
          benefit_id: string
          created_at?: string
          tier_id: string
        }
        Update: {
          benefit_id?: string
          created_at?: string
          tier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_tier_benefits_benefit_id_fkey"
            columns: ["benefit_id"]
            isOneToOne: false
            referencedRelation: "space_member_benefits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_tier_benefits_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "space_membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      space_updates: {
        Row: {
          author_profile_id: string | null
          body: string
          created_at: string
          id: string
          image_url: string | null
          post_id: string | null
          published_at: string | null
          space_id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          author_profile_id?: string | null
          body?: string
          created_at?: string
          id?: string
          image_url?: string | null
          post_id?: string | null
          published_at?: string | null
          space_id: string
          status?: string
          title?: string
          updated_at?: string
        }
        Update: {
          author_profile_id?: string | null
          body?: string
          created_at?: string
          id?: string
          image_url?: string | null
          post_id?: string | null
          published_at?: string | null
          space_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_updates_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_updates_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_updates_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_venue_holds: {
        Row: {
          created_at: string
          ends_at: string
          id: string
          requested_by: string | null
          requester_space_id: string
          responded_at: string | null
          responded_by: string | null
          starts_at: string
          status: string
          title: string
          venue_space_id: string
        }
        Insert: {
          created_at?: string
          ends_at: string
          id?: string
          requested_by?: string | null
          requester_space_id: string
          responded_at?: string | null
          responded_by?: string | null
          starts_at: string
          status?: string
          title: string
          venue_space_id: string
        }
        Update: {
          created_at?: string
          ends_at?: string
          id?: string
          requested_by?: string | null
          requester_space_id?: string
          responded_at?: string | null
          responded_by?: string | null
          starts_at?: string
          status?: string
          title?: string
          venue_space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_venue_holds_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_venue_holds_requester_space_id_fkey"
            columns: ["requester_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_venue_holds_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_venue_holds_venue_space_id_fkey"
            columns: ["venue_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_vera_changes: {
        Row: {
          applied_by: string | null
          created_at: string
          id: string
          space_id: string
          steps: Json
          undo_of: string | null
        }
        Insert: {
          applied_by?: string | null
          created_at?: string
          id?: string
          space_id: string
          steps?: Json
          undo_of?: string | null
        }
        Update: {
          applied_by?: string | null
          created_at?: string
          id?: string
          space_id?: string
          steps?: Json
          undo_of?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_vera_changes_applied_by_fkey"
            columns: ["applied_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_vera_changes_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_vera_changes_undo_of_fkey"
            columns: ["undo_of"]
            isOneToOne: false
            referencedRelation: "space_vera_changes"
            referencedColumns: ["id"]
          },
        ]
      }
      space_wall_bans: {
        Row: {
          banned_by: string | null
          created_at: string
          profile_id: string
          reason: string | null
          space_id: string
        }
        Insert: {
          banned_by?: string | null
          created_at?: string
          profile_id: string
          reason?: string | null
          space_id: string
        }
        Update: {
          banned_by?: string | null
          created_at?: string
          profile_id?: string
          reason?: string | null
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_wall_bans_banned_by_fkey"
            columns: ["banned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_wall_bans_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_wall_bans_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_wall_settings: {
        Row: {
          followers_interact: boolean
          post_access: string
          read_access: string
          space_id: string
          updated_at: string
        }
        Insert: {
          followers_interact?: boolean
          post_access?: string
          read_access?: string
          space_id: string
          updated_at?: string
        }
        Update: {
          followers_interact?: boolean
          post_access?: string
          read_access?: string
          space_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_wall_settings_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: true
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_work_views: {
        Row: {
          config: Json
          created_at: string
          id: string
          name: string
          owner_profile_id: string
          position: number
          screen: string
          shared: boolean
          space_id: string
          updated_at: string
        }
        Insert: {
          config?: Json
          created_at?: string
          id?: string
          name: string
          owner_profile_id: string
          position?: number
          screen: string
          shared?: boolean
          space_id: string
          updated_at?: string
        }
        Update: {
          config?: Json
          created_at?: string
          id?: string
          name?: string
          owner_profile_id?: string
          position?: number
          screen?: string
          shared?: boolean
          space_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_work_views_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_work_views_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      spaces: {
        Row: {
          about: string | null
          beta_price_grant: boolean
          beta_price_granted_at: string | null
          beta_price_granted_by: string | null
          brand_accent: string | null
          brand_logo_asset_id: string | null
          brand_logo_url: string | null
          brand_name: string | null
          city: string | null
          claim_token: string | null
          claimed_at: string | null
          claimed_by: string | null
          collective_space_change_target: number | null
          collective_space_change_token: string | null
          collective_space_change_until: string | null
          country: string | null
          cover_image_asset_id: string | null
          cover_image_url: string | null
          created_at: string
          domain: string | null
          email_enabled: boolean
          enabled_verticals: string[]
          entitlements: Json
          entity_id: string
          feature_roles: Json
          generation: string | null
          geog: unknown
          id: string
          is_comped: boolean
          is_sandbox: boolean
          last_plan_event_at: string | null
          last_plan_event_id: string | null
          last_plan_event_rank: number | null
          latitude: number | null
          limits_waived: boolean
          location_precision: string
          longitude: number | null
          mode_variant: string | null
          name: string
          network_connected: boolean
          owner_profile_id: string | null
          parent_id: string | null
          plan: string | null
          postal_code: string | null
          preferences: Json
          region: string | null
          reseller_network_id: string | null
          seat_quantity: number
          skin: string
          slug: string
          status: string
          street: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          tagline: string | null
          time_zone: string | null
          type: string
          updated_at: string
          visibility: string
        }
        Insert: {
          about?: string | null
          beta_price_grant?: boolean
          beta_price_granted_at?: string | null
          beta_price_granted_by?: string | null
          brand_accent?: string | null
          brand_logo_asset_id?: string | null
          brand_logo_url?: string | null
          brand_name?: string | null
          city?: string | null
          claim_token?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          collective_space_change_target?: number | null
          collective_space_change_token?: string | null
          collective_space_change_until?: string | null
          country?: string | null
          cover_image_asset_id?: string | null
          cover_image_url?: string | null
          created_at?: string
          domain?: string | null
          email_enabled?: boolean
          enabled_verticals?: string[]
          entitlements?: Json
          entity_id: string
          feature_roles?: Json
          generation?: string | null
          geog?: unknown
          id?: string
          is_comped?: boolean
          is_sandbox?: boolean
          last_plan_event_at?: string | null
          last_plan_event_id?: string | null
          last_plan_event_rank?: number | null
          latitude?: number | null
          limits_waived?: boolean
          location_precision?: string
          longitude?: number | null
          mode_variant?: string | null
          name: string
          network_connected?: boolean
          owner_profile_id?: string | null
          parent_id?: string | null
          plan?: string | null
          postal_code?: string | null
          preferences?: Json
          region?: string | null
          reseller_network_id?: string | null
          seat_quantity?: number
          skin?: string
          slug: string
          status?: string
          street?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tagline?: string | null
          time_zone?: string | null
          type: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          about?: string | null
          beta_price_grant?: boolean
          beta_price_granted_at?: string | null
          beta_price_granted_by?: string | null
          brand_accent?: string | null
          brand_logo_asset_id?: string | null
          brand_logo_url?: string | null
          brand_name?: string | null
          city?: string | null
          claim_token?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          collective_space_change_target?: number | null
          collective_space_change_token?: string | null
          collective_space_change_until?: string | null
          country?: string | null
          cover_image_asset_id?: string | null
          cover_image_url?: string | null
          created_at?: string
          domain?: string | null
          email_enabled?: boolean
          enabled_verticals?: string[]
          entitlements?: Json
          entity_id?: string
          feature_roles?: Json
          generation?: string | null
          geog?: unknown
          id?: string
          is_comped?: boolean
          is_sandbox?: boolean
          last_plan_event_at?: string | null
          last_plan_event_id?: string | null
          last_plan_event_rank?: number | null
          latitude?: number | null
          limits_waived?: boolean
          location_precision?: string
          longitude?: number | null
          mode_variant?: string | null
          name?: string
          network_connected?: boolean
          owner_profile_id?: string | null
          parent_id?: string | null
          plan?: string | null
          postal_code?: string | null
          preferences?: Json
          region?: string | null
          reseller_network_id?: string | null
          seat_quantity?: number
          skin?: string
          slug?: string
          status?: string
          street?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tagline?: string | null
          time_zone?: string | null
          type?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "spaces_beta_price_granted_by_fkey"
            columns: ["beta_price_granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spaces_brand_logo_asset_id_fkey"
            columns: ["brand_logo_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spaces_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spaces_cover_image_asset_id_fkey"
            columns: ["cover_image_asset_id"]
            isOneToOne: false
            referencedRelation: "library_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spaces_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spaces_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spaces_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spaces_reseller_network_id_fkey"
            columns: ["reseller_network_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      spatial_ref_sys: {
        Row: {
          auth_name: string | null
          auth_srid: number | null
          proj4text: string | null
          srid: number
          srtext: string | null
        }
        Insert: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid: number
          srtext?: string | null
        }
        Update: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid?: number
          srtext?: string | null
        }
        Relationships: []
      }
      spotlight_guestbook: {
        Row: {
          created_at: string
          hidden_at: string | null
          id: string
          message: string
          owner_profile_id: string
          signer_profile_id: string
        }
        Insert: {
          created_at?: string
          hidden_at?: string | null
          id?: string
          message: string
          owner_profile_id: string
          signer_profile_id: string
        }
        Update: {
          created_at?: string
          hidden_at?: string | null
          id?: string
          message?: string
          owner_profile_id?: string
          signer_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "spotlight_guestbook_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spotlight_guestbook_signer_profile_id_fkey"
            columns: ["signer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      spotlight_top_friends: {
        Row: {
          created_at: string
          friend_profile_id: string
          id: string
          owner_profile_id: string
          position: number
        }
        Insert: {
          created_at?: string
          friend_profile_id: string
          id?: string
          owner_profile_id: string
          position?: number
        }
        Update: {
          created_at?: string
          friend_profile_id?: string
          id?: string
          owner_profile_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "spotlight_top_friends_friend_profile_id_fkey"
            columns: ["friend_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spotlight_top_friends_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stewardships: {
        Row: {
          created_at: string
          id: string
          profile_id: string
          role: string
          scope_id: string
          scope_type: string
          state: string
        }
        Insert: {
          created_at?: string
          id?: string
          profile_id: string
          role: string
          scope_id: string
          scope_type: string
          state?: string
        }
        Update: {
          created_at?: string
          id?: string
          profile_id?: string
          role?: string
          scope_id?: string
          scope_type?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "stewardships_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      store_items: {
        Row: {
          category: Database["public"]["Enums"]["store_category"]
          created_at: string
          description: string
          expires_at: string | null
          gem_cost: number
          icon: string
          id: string
          is_active: boolean
          metadata: Json
          name: string
          preview: string | null
          season_id: number | null
          slug: string
          sort_order: number
          stock: number | null
        }
        Insert: {
          category: Database["public"]["Enums"]["store_category"]
          created_at?: string
          description: string
          expires_at?: string | null
          gem_cost: number
          icon?: string
          id?: string
          is_active?: boolean
          metadata?: Json
          name: string
          preview?: string | null
          season_id?: number | null
          slug: string
          sort_order?: number
          stock?: number | null
        }
        Update: {
          category?: Database["public"]["Enums"]["store_category"]
          created_at?: string
          description?: string
          expires_at?: string | null
          gem_cost?: number
          icon?: string
          id?: string
          is_active?: boolean
          metadata?: Json
          name?: string
          preview?: string | null
          season_id?: number | null
          slug?: string
          sort_order?: number
          stock?: number | null
        }
        Relationships: []
      }
      store_redemptions: {
        Row: {
          fulfilled_at: string | null
          fulfilled_by: string | null
          gems_spent: number
          id: string
          item_id: string
          metadata: Json | null
          profile_id: string
          redeemed_at: string
        }
        Insert: {
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          gems_spent: number
          id?: string
          item_id: string
          metadata?: Json | null
          profile_id: string
          redeemed_at?: string
        }
        Update: {
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          gems_spent?: number
          id?: string
          item_id?: string
          metadata?: Json | null
          profile_id?: string
          redeemed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_redemptions_fulfilled_by_fkey"
            columns: ["fulfilled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_redemptions_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "store_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_redemptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      streaks: {
        Row: {
          current_count: number
          freeze_tokens: number
          id: string
          last_activity_at: string | null
          longest_count: number
          profile_id: string
          streak_type: Database["public"]["Enums"]["streak_type"]
          updated_at: string
        }
        Insert: {
          current_count?: number
          freeze_tokens?: number
          id?: string
          last_activity_at?: string | null
          longest_count?: number
          profile_id: string
          streak_type: Database["public"]["Enums"]["streak_type"]
          updated_at?: string
        }
        Update: {
          current_count?: number
          freeze_tokens?: number
          id?: string
          last_activity_at?: string | null
          longest_count?: number
          profile_id?: string
          streak_type?: Database["public"]["Enums"]["streak_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "streaks_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_webhook_events: {
        Row: {
          event_id: string
          received_at: string
          type: string
        }
        Insert: {
          event_id: string
          received_at?: string
          type: string
        }
        Update: {
          event_id?: string
          received_at?: string
          type?: string
        }
        Relationships: []
      }
      studio_draft: {
        Row: {
          answers: Json
          created_at: string
          label: string | null
          profile_id: string
          route: string | null
          scope: string
          step: number
          updated_at: string
          version: number
        }
        Insert: {
          answers?: Json
          created_at?: string
          label?: string | null
          profile_id: string
          route?: string | null
          scope: string
          step?: number
          updated_at?: string
          version?: number
        }
        Update: {
          answers?: Json
          created_at?: string
          label?: string | null
          profile_id?: string
          route?: string | null
          scope?: string
          step?: number
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "studio_draft_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_site_changes: {
        Row: {
          action_key: string
          actor_id: string | null
          created_at: string
          detail: string | null
          id: string
          params: Json
          rec_id: string | null
          reverted_at: string | null
          status: string
        }
        Insert: {
          action_key: string
          actor_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          params?: Json
          rec_id?: string | null
          reverted_at?: string | null
          status?: string
        }
        Update: {
          action_key?: string
          actor_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          params?: Json
          rec_id?: string | null
          reverted_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_site_changes_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_steer: {
        Row: {
          created_at: string
          directions: string | null
          entity: string
          entity_id: string
          locked: string[]
          mood: string | null
          profile_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          directions?: string | null
          entity: string
          entity_id: string
          locked?: string[]
          mood?: string | null
          profile_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          directions?: string | null
          entity?: string
          entity_id?: string
          locked?: string[]
          mood?: string | null
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_steer_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subject_topic_preferences: {
        Row: {
          channel: string
          created_at: string
          id: string
          muted: boolean
          profile_id: string
          subject_id: string
          subject_type: string
          topic: string
          updated_at: string
        }
        Insert: {
          channel: string
          created_at?: string
          id?: string
          muted?: boolean
          profile_id: string
          subject_id: string
          subject_type: string
          topic: string
          updated_at?: string
        }
        Update: {
          channel?: string
          created_at?: string
          id?: string
          muted?: boolean
          profile_id?: string
          subject_id?: string
          subject_type?: string
          topic?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subject_topic_preferences_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestion_hidden: {
        Row: {
          created_at: string
          hidden_profile_id: string
          profile_id: string
          reason: string | null
        }
        Insert: {
          created_at?: string
          hidden_profile_id: string
          profile_id: string
          reason?: string | null
        }
        Update: {
          created_at?: string
          hidden_profile_id?: string
          profile_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suggestion_hidden_hidden_profile_id_fkey"
            columns: ["hidden_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestion_hidden_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_messages: {
        Row: {
          author_id: string | null
          author_kind: string
          body: string
          created_at: string
          id: string
          is_internal: boolean
          ticket_id: string
        }
        Insert: {
          author_id?: string | null
          author_kind?: string
          body: string
          created_at?: string
          id?: string
          is_internal?: boolean
          ticket_id: string
        }
        Update: {
          author_id?: string | null
          author_kind?: string
          body?: string
          created_at?: string
          id?: string
          is_internal?: boolean
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          context: Json
          created_at: string
          id: string
          last_activity_at: string
          page_url: string | null
          priority: string
          profile_id: string
          ref: number
          resolved_at: string | null
          screenshot_path: string | null
          status: string
          subject: string
          type: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          context?: Json
          created_at?: string
          id?: string
          last_activity_at?: string
          page_url?: string | null
          priority?: string
          profile_id: string
          ref?: number
          resolved_at?: string | null
          screenshot_path?: string | null
          status?: string
          subject: string
          type?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          context?: Json
          created_at?: string
          id?: string
          last_activity_at?: string
          page_url?: string | null
          priority?: string
          profile_id?: string
          ref?: number
          resolved_at?: string | null
          screenshot_path?: string | null
          status?: string
          subject?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supporter_contributions: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          profile_id: string | null
          refunded_at: string | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          succeeded_at: string | null
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          id?: string
          profile_id?: string | null
          refunded_at?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          succeeded_at?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          profile_id?: string | null
          refunded_at?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          succeeded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supporter_contributions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_checkins: {
        Row: {
          energy: number
          heavy: string
          need: string
          profile_id: string
          updated_at: string
          week_start: string
        }
        Insert: {
          energy: number
          heavy?: string
          need?: string
          profile_id: string
          updated_at?: string
          week_start: string
        }
        Update: {
          energy?: number
          heavy?: string
          need?: string
          profile_id?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_checkins_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          id: string
          profile_id: string
          role: string
        }
        Insert: {
          created_at?: string
          id?: string
          profile_id: string
          role?: string
        }
        Update: {
          created_at?: string
          id?: string
          profile_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_notes: {
        Row: {
          author_profile_id: string
          author_rank: number
          body: string
          created_at: string
          id: string
          subject_id: string
        }
        Insert: {
          author_profile_id: string
          author_rank: number
          body: string
          created_at?: string
          id?: string
          subject_id: string
        }
        Update: {
          author_profile_id?: string
          author_rank?: number
          body?: string
          created_at?: string
          id?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_notes_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_profiles: {
        Row: {
          answers: Json
          profile_id: string
          updated_at: string
        }
        Insert: {
          answers?: Json
          profile_id: string
          updated_at?: string
        }
        Update: {
          answers?: Json
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      theme_exclusives: {
        Row: {
          amount_cents: number
          buyer_profile_id: string | null
          created_at: string
          currency: string
          held_until: string | null
          id: string
          refund_note: string | null
          refunded_at: string | null
          sold_at: string | null
          space_id: string | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          theme_id: string
          updated_at: string
        }
        Insert: {
          amount_cents: number
          buyer_profile_id?: string | null
          created_at?: string
          currency?: string
          held_until?: string | null
          id?: string
          refund_note?: string | null
          refunded_at?: string | null
          sold_at?: string | null
          space_id?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          theme_id: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          buyer_profile_id?: string | null
          created_at?: string
          currency?: string
          held_until?: string | null
          id?: string
          refund_note?: string | null
          refunded_at?: string | null
          sold_at?: string | null
          space_id?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          theme_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "theme_exclusives_buyer_profile_id_fkey"
            columns: ["buyer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "theme_exclusives_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      themes: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_default: boolean
          kind: string
          name: string
          slug: string
          status: string
          tokens: Json
          updated_at: string
          window_end: string | null
          window_start: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_default?: boolean
          kind?: string
          name: string
          slug: string
          status?: string
          tokens?: Json
          updated_at?: string
          window_end?: string | null
          window_start?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_default?: boolean
          kind?: string
          name?: string
          slug?: string
          status?: string
          tokens?: Json
          updated_at?: string
          window_end?: string | null
          window_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "themes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      thread_reads: {
        Row: {
          last_read_at: string
          profile_id: string
          subject_id: string
          subject_type: string
        }
        Insert: {
          last_read_at?: string
          profile_id: string
          subject_id: string
          subject_type: string
        }
        Update: {
          last_read_at?: string
          profile_id?: string
          subject_id?: string
          subject_type?: string
        }
        Relationships: []
      }
      tips: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          from_profile_id: string | null
          id: string
          message: string | null
          platform_fee_cents: number
          refunded_at: string | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          succeeded_at: string | null
          to_profile_id: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          from_profile_id?: string | null
          id?: string
          message?: string | null
          platform_fee_cents?: number
          refunded_at?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          succeeded_at?: string | null
          to_profile_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          from_profile_id?: string | null
          id?: string
          message?: string | null
          platform_fee_cents?: number
          refunded_at?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          succeeded_at?: string | null
          to_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tips_from_profile_id_fkey"
            columns: ["from_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_to_profile_id_fkey"
            columns: ["to_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      topical_channel_memberships: {
        Row: {
          id: string
          joined_at: string
          profile_id: string
          topical_channel_id: string
        }
        Insert: {
          id?: string
          joined_at?: string
          profile_id: string
          topical_channel_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          profile_id?: string
          topical_channel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topical_channel_memberships_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topical_channel_memberships_topical_channel_id_fkey"
            columns: ["topical_channel_id"]
            isOneToOne: false
            referencedRelation: "topical_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      topical_channels: {
        Row: {
          category: string
          cover_image: string | null
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          name: string
          owner_space_id: string | null
          pillar_id: string | null
          slug: string
          space_plan_id: string | null
          template_id: string | null
          theme: Json
        }
        Insert: {
          category: string
          cover_image?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          name: string
          owner_space_id?: string | null
          pillar_id?: string | null
          slug: string
          space_plan_id?: string | null
          template_id?: string | null
          theme?: Json
        }
        Update: {
          category?: string
          cover_image?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          name?: string
          owner_space_id?: string | null
          pillar_id?: string | null
          slug?: string
          space_plan_id?: string | null
          template_id?: string | null
          theme?: Json
        }
        Relationships: [
          {
            foreignKeyName: "topical_channels_domain_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topical_channels_owner_space_id_fkey"
            columns: ["owner_space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topical_channels_space_plan_id_fkey"
            columns: ["space_plan_id"]
            isOneToOne: false
            referencedRelation: "space_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topical_channels_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "circle_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      training_paths: {
        Row: {
          assigned_at: string
          completed_at: string | null
          completed_steps: string[]
          id: string
          profile_id: string
          role: Database["public"]["Enums"]["community_role"]
          started_at: string | null
          status: string
        }
        Insert: {
          assigned_at?: string
          completed_at?: string | null
          completed_steps?: string[]
          id?: string
          profile_id: string
          role: Database["public"]["Enums"]["community_role"]
          started_at?: string | null
          status?: string
        }
        Update: {
          assigned_at?: string
          completed_at?: string | null
          completed_steps?: string[]
          id?: string
          profile_id?: string
          role?: Database["public"]["Enums"]["community_role"]
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_paths_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trust_scores: {
        Row: {
          context: string
          profile_id: string
          score: number
          signal_count: number
          updated_at: string
        }
        Insert: {
          context: string
          profile_id: string
          score?: number
          signal_count?: number
          updated_at?: string
        }
        Update: {
          context?: string
          profile_id?: string
          score?: number
          signal_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trust_scores_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trust_signals: {
        Row: {
          context: string
          created_at: string
          id: string
          idempotency_key: string | null
          meta: Json
          profile_id: string
          signal_type: string
          source: string
          weight: number
        }
        Insert: {
          context?: string
          created_at?: string
          id?: string
          idempotency_key?: string | null
          meta?: Json
          profile_id: string
          signal_type: string
          source: string
          weight?: number
        }
        Update: {
          context?: string
          created_at?: string
          id?: string
          idempotency_key?: string | null
          meta?: Json
          profile_id?: string
          signal_type?: string
          source?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "trust_signals_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tz_zone_lookup: {
        Row: {
          key: string
          name: string
        }
        Insert: {
          key: string
          name: string
        }
        Update: {
          key?: string
          name?: string
        }
        Relationships: []
      }
      user_achievements: {
        Row: {
          achievement_id: string
          id: string
          profile_id: string
          unlocked_at: string
        }
        Insert: {
          achievement_id: string
          id?: string
          profile_id: string
          unlocked_at?: string
        }
        Update: {
          achievement_id?: string
          id?: string
          profile_id?: string
          unlocked_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_achievements_achievement_id_fkey"
            columns: ["achievement_id"]
            isOneToOne: false
            referencedRelation: "achievements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_achievements_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vera_autonomy_decisions: {
        Row: {
          breaker_reason: string | null
          category: string
          created_at: string
          gate_reason: string | null
          id: string
          metadata: Json
          outcome: string
          rationale: string | null
          recipient_email: string | null
          recipient_profile_id: string | null
        }
        Insert: {
          breaker_reason?: string | null
          category: string
          created_at?: string
          gate_reason?: string | null
          id?: string
          metadata?: Json
          outcome: string
          rationale?: string | null
          recipient_email?: string | null
          recipient_profile_id?: string | null
        }
        Update: {
          breaker_reason?: string | null
          category?: string
          created_at?: string
          gate_reason?: string | null
          id?: string
          metadata?: Json
          outcome?: string
          rationale?: string | null
          recipient_email?: string | null
          recipient_profile_id?: string | null
        }
        Relationships: []
      }
      vera_config: {
        Row: {
          config: Json
          id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          config?: Json
          id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: Json
          id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vera_config_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vera_dispatches: {
        Row: {
          action_href: string | null
          copy: string
          created_at: string
          day: string
          id: string
          kind: string
          payload: Json
          profile_id: string
        }
        Insert: {
          action_href?: string | null
          copy: string
          created_at?: string
          day: string
          id?: string
          kind: string
          payload?: Json
          profile_id: string
        }
        Update: {
          action_href?: string | null
          copy?: string
          created_at?: string
          day?: string
          id?: string
          kind?: string
          payload?: Json
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vera_dispatches_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vera_memory_epochs: {
        Row: {
          epoch: string
          profile_id: string
        }
        Insert: {
          epoch?: string
          profile_id: string
        }
        Update: {
          epoch?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vera_memory_epochs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      walkthrough: {
        Row: {
          active: boolean
          audience: string | null
          cadence: string
          created_at: string
          description: string | null
          ends_at: string | null
          id: string
          name: string
          priority: number
          slug: string
          starts_at: string | null
          steps: Json
          trigger: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          audience?: string | null
          cadence?: string
          created_at?: string
          description?: string | null
          ends_at?: string | null
          id?: string
          name: string
          priority?: number
          slug: string
          starts_at?: string | null
          steps?: Json
          trigger?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          audience?: string | null
          cadence?: string
          created_at?: string
          description?: string | null
          ends_at?: string | null
          id?: string
          name?: string
          priority?: number
          slug?: string
          starts_at?: string | null
          steps?: Json
          trigger?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "walkthrough_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      website_editor_presence: {
        Row: {
          cursor: Json | null
          name: string
          profile_id: string
          seen_at: string
          space_id: string
        }
        Insert: {
          cursor?: Json | null
          name: string
          profile_id: string
          seen_at?: string
          space_id: string
        }
        Update: {
          cursor?: Json | null
          name?: string
          profile_id?: string
          seen_at?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "website_editor_presence_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "website_editor_presence_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      welcomes: {
        Row: {
          created_at: string
          id: string
          newcomer_id: string
          welcomer_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          newcomer_id: string
          welcomer_id: string
        }
        Update: {
          created_at?: string
          id?: string
          newcomer_id?: string
          welcomer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "welcomes_newcomer_id_fkey"
            columns: ["newcomer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "welcomes_welcomer_id_fkey"
            columns: ["welcomer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      zap_config: {
        Row: {
          action_type: string
          created_at: string
          daily_cap: number | null
          description: string | null
          id: string
          is_active: boolean
          zaps_amount: number
        }
        Insert: {
          action_type: string
          created_at?: string
          daily_cap?: number | null
          description?: string | null
          id?: string
          is_active?: boolean
          zaps_amount?: number
        }
        Update: {
          action_type?: string
          created_at?: string
          daily_cap?: number | null
          description?: string | null
          id?: string
          is_active?: boolean
          zaps_amount?: number
        }
        Relationships: []
      }
      zap_transactions: {
        Row: {
          action_type: string
          amount: number
          created_at: string
          id: string
          metadata: Json | null
          profile_id: string
        }
        Insert: {
          action_type: string
          amount: number
          created_at?: string
          id?: string
          metadata?: Json | null
          profile_id: string
        }
        Update: {
          action_type?: string
          amount?: number
          created_at?: string
          id?: string
          metadata?: Json | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "zap_transactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      zz_backup_danieltyack_site_20261116: {
        Row: {
          backed_up_at: string | null
          preferences: Json | null
          private_updated_at: string | null
          space_id: string | null
          website_editor: Json | null
        }
        Insert: {
          backed_up_at?: string | null
          preferences?: Json | null
          private_updated_at?: string | null
          space_id?: string | null
          website_editor?: Json | null
        }
        Update: {
          backed_up_at?: string | null
          preferences?: Json | null
          private_updated_at?: string | null
          space_id?: string | null
          website_editor?: Json | null
        }
        Relationships: []
      }
    }
    Views: {
      geography_columns: {
        Row: {
          coord_dimension: number | null
          f_geography_column: unknown
          f_table_catalog: unknown
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        Relationships: []
      }
      geometry_columns: {
        Row: {
          coord_dimension: number | null
          f_geometry_column: unknown
          f_table_catalog: string | null
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        Insert: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Update: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Relationships: []
      }
      member_engagement_scores: {
        Row: {
          activation_propensity: number | null
          churn_risk: string | null
          computed_at: string | null
          join_cohort: string | null
          last_active_at: string | null
          lifecycle_stage: string | null
          next_best_action: string | null
          profile_id: string | null
          resonance_health: number | null
          resonance_tier: string | null
          rfm_score: number | null
          wam_status: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "member_traits_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      practices_ranked: {
        Row: {
          adopters: number | null
          body: string | null
          cadence: string | null
          category: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          domain_id: string | null
          duration_min: number | null
          embedding: string | null
          featured_at: string | null
          focus_details: Json | null
          header_image: string | null
          icon: string | null
          id: string | null
          is_public: boolean | null
          is_template: boolean | null
          logs_30d: number | null
          logs_total: number | null
          primary_pct: number | null
          remixed_from: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reward_note: string | null
          reward_zaps: number | null
          root_practice_id: string | null
          score: number | null
          secondary_domain_id: string | null
          status: string | null
          subcategory_id: string | null
          summary: string | null
          title: string | null
          uses_timer: boolean | null
          weight_class: string | null
        }
        Relationships: [
          {
            foreignKeyName: "practices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_remixed_from_fkey"
            columns: ["remixed_from"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_remixed_from_fkey"
            columns: ["remixed_from"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_root_practice_id_fkey"
            columns: ["root_practice_id"]
            isOneToOne: false
            referencedRelation: "practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_root_practice_id_fkey"
            columns: ["root_practice_id"]
            isOneToOne: false
            referencedRelation: "practices_ranked"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_secondary_domain_id_fkey"
            columns: ["secondary_domain_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practices_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "practice_subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _postgis_deprecate: {
        Args: { newname: string; oldname: string; version: string }
        Returns: undefined
      }
      _postgis_index_extent: {
        Args: { col: string; tbl: unknown }
        Returns: unknown
      }
      _postgis_pgsql_version: { Args: never; Returns: string }
      _postgis_scripts_pgsql_version: { Args: never; Returns: string }
      _postgis_selectivity: {
        Args: { att_name: string; geom: unknown; mode?: string; tbl: unknown }
        Returns: number
      }
      _postgis_stats: {
        Args: { ""?: string; att_name: string; tbl: unknown }
        Returns: string
      }
      _st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_crosses: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      _st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_intersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      _st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      _st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      _st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_sortablehash: { Args: { geom: unknown }; Returns: number }
      _st_touches: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_voronoi: {
        Args: {
          clip?: unknown
          g1: unknown
          return_polygons?: boolean
          tolerance?: number
        }
        Returns: unknown
      }
      _st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      accept_bundle_invite_atomic: {
        Args: {
          _invite: string
          _member: string
          _seats_fallback: number
          _tier_fallback: string
        }
        Returns: Json
      }
      accept_space_team_invite: {
        Args: {
          p_auth_user_id: string
          p_expected: Json
          p_invite_id: string
          p_profile_id: string
          p_role: string
          p_seat_limit: number
          p_space_id: string
          p_token: string
          p_verified_email: string
        }
        Returns: string
      }
      add_network_central_admin: {
        Args: { p_added_by: string; p_parent_id: string; p_profile_id: string }
        Returns: undefined
      }
      addauth: { Args: { "": string }; Returns: boolean }
      addgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              new_dim: number
              new_srid_in: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
      adjust_ticket_sold: {
        Args: { p_delta: number; p_tier_id: string }
        Returns: undefined
      }
      advance_challenge_progress: {
        Args: { _challenge: string; _profile: string; _target: number }
        Returns: Json
      }
      advance_commerce_settlement: {
        Args: { _order: string; _step?: string; _token: string }
        Returns: boolean
      }
      ai_budget_status_today: {
        Args: never
        Returns: {
          feature: string
          pending_ids: string[]
          reserved: number
          spent: number
          uncertain: number
        }[]
      }
      ai_hold_attempt: {
        Args: { p_id: string; p_reason: string }
        Returns: boolean
      }
      ai_member_turns_today: { Args: { p_profile: string }; Returns: number }
      ai_reserve_attempt: {
        Args: {
          p_estimate: number
          p_feature: string
          p_feature_cap: number
          p_global_cap: number
          p_id: string
          p_model: string
          p_operation: string
          p_profile: string
          p_space: string
          p_space_cap: number
        }
        Returns: boolean
      }
      ai_settle_attempt:
        | {
            Args: {
              p_actual: number
              p_id: string
              p_input_tokens: number
              p_output_tokens: number
            }
            Returns: boolean
          }
        | {
            Args: {
              p_actual: number
              p_cache_creation_tokens: number
              p_cache_read_tokens: number
              p_id: string
              p_input_tokens: number
              p_output_tokens: number
            }
            Returns: boolean
          }
      ai_spend_by_feature_today: {
        Args: never
        Returns: {
          feature: string
          spent: number
        }[]
      }
      ai_spend_today: {
        Args: { p_feature?: string; p_space?: string }
        Returns: number
      }
      ai_tokens_today: {
        Args: never
        Returns: {
          cache_creation_tokens: number
          cache_read_tokens: number
          feature: string
          output_tokens: number
          prompt_tokens: number
          split_rows: number
          unsplit_rows: number
        }[]
      }
      airwaves_listener_grant: {
        Args: { _listener: string; _recording: string; _space: string }
        Returns: Json
      }
      analytics_experiment_arm_totals: {
        Args: { _experiment: string; _variant: string }
        Returns: Json
      }
      analytics_experiment_assign: {
        Args: { _key: string; _profile: string }
        Returns: Json
      }
      analytics_experiment_expose: {
        Args: { _experiment: string; _profile: string }
        Returns: undefined
      }
      analytics_experiment_manage: {
        Args: { _actor: string; _command: string; _key: string }
        Returns: string
      }
      analytics_experiment_outcome: {
        Args: { _event: string; _profile: string }
        Returns: undefined
      }
      analytics_experiment_purge: { Args: { _cutoff: string }; Returns: number }
      analytics_experiment_results: { Args: never; Returns: Json }
      analytics_growth_snapshot: { Args: { _days?: number }; Returns: Json }
      apply_bundle_seating_atomic: {
        Args: {
          _active: boolean
          _customer_id?: string
          _event_at: string
          _owner: string
          _seat_ids: string[]
          _seats: number
          _tier: string
        }
        Returns: Json
      }
      apply_membership_event_atomic: {
        Args: {
          _customer_id?: string
          _event_at: string
          _is_supporter?: boolean
          _payment_status?: string
          _profile: string
          _tier: string
        }
        Returns: Json
      }
      apply_space_plan_allocation: {
        Args: {
          _billing_interval?: string
          _close_at?: string
          _event_at: string
          _event_id: string
          _period_end?: string
          _period_start?: string
          _plan_code?: string
          _rows?: Json
          _space_id: string
          _subscription_id: string
        }
        Returns: Json
      }
      auth_email_exists: { Args: { p_email: string }; Returns: boolean }
      award_gems_atomic:
        | {
            Args: {
              _action: string
              _amount: number
              _daily_cap: number
              _metadata?: Json
              _profile: string
            }
            Returns: Json
          }
        | {
            Args: {
              _action: string
              _amount: number
              _daily_cap: number
              _day_key?: string
              _metadata?: Json
              _profile: string
              _timezone?: string
            }
            Returns: Json
          }
      award_zaps_atomic: {
        Args: {
          _action: string
          _amount: number
          _daily_cap: number
          _metadata?: Json
          _profile: string
        }
        Returns: Json
      }
      backup_storage_objects_since: {
        Args: { p_after_at?: string; p_after_id?: string; p_limit?: number }
        Returns: {
          bucket_id: string
          changed_at: string
          id: string
          mimetype: string
          name: string
          size: number
        }[]
      }
      begin_collective_space_change: {
        Args: {
          p_owner_id: string
          p_parent_id: string
          p_target: number
          p_token: string
        }
        Returns: boolean
      }
      block_type_usage: {
        Args: { p_block_type?: string }
        Returns: {
          block_type: string
          documents: number
          placements: number
          store: string
          tenants: number
        }[]
      }
      booking_visit_choices: {
        Args: { p_member: string; p_space: string }
        Returns: {
          event_day: string
          event_id: string
          title: string
        }[]
      }
      capture_guest_rsvp: {
        Args: {
          p_email: string
          p_event_id: string
          p_name?: string
          p_ticket_type_id?: string
        }
        Returns: string
      }
      capture_signup_lead: {
        Args: {
          p_attribution?: Json
          p_display_name?: string
          p_email: string
          p_first_name?: string
          p_handle?: string
          p_last_name?: string
          p_payload?: Json
          p_source?: string
          p_step?: number
        }
        Returns: Json
      }
      card_meet: {
        Args: { _day: string; _owner: string; _tapper: string }
        Returns: Json
      }
      challenge_outcomes: {
        Args: never
        Returns: {
          challenge_id: string
          completed: number
          difficulty: string
          name: string
          started: number
        }[]
      }
      circle_momentum: {
        Args: { _circle: string }
        Returns: {
          members: number
          new_members_7d: number
          new_ties_7d: number
          upcoming_events: number
        }[]
      }
      circles_near: {
        Args: { _lat: number; _limit?: number; _lng: number }
        Returns: {
          about: string
          city: string
          distance_m: number
          id: string
          image_url: string
          latitude: number
          longitude: number
          member_cap: number
          member_count: number
          name: string
          neighborhood: string
          slug: string
          status: string
          type: string
        }[]
      }
      claim_commerce_settlement: {
        Args: {
          _amount: number
          _currency: string
          _order: string
          _payment_intent: string
          _session: string
          _token: string
        }
        Returns: Json
      }
      claim_delivery_jobs: {
        Args: { _limit?: number }
        Returns: {
          attempts: number
          created_at: string
          dedupe_key: string | null
          id: string
          kind: string
          last_error: string | null
          max_attempts: number
          payload: Json
          run_after: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "notification_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_founder_flags: {
        Args: { p_complete?: boolean; p_profile_id: string; p_tasks: string[] }
        Returns: Json
      }
      claim_guest_memberships: {
        Args: never
        Returns: {
          space_id: string
          tier_id: string
        }[]
      }
      claim_guest_orders: { Args: never; Returns: string[] }
      claim_guest_rsvps: { Args: { p_profile_id: string }; Returns: undefined }
      claim_guest_tickets: { Args: never; Returns: number }
      claim_loyalty_reward: {
        Args: { _offer: string; _profile: string }
        Returns: string
      }
      claim_outbox_jobs: {
        Args: { _limit?: number }
        Returns: {
          attempts: number
          created_at: string
          dedupe_key: string | null
          id: string
          kind: string
          last_error: string | null
          max_attempts: number
          payload: Json
          run_after: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "notification_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_season_certificate: {
        Args: { p_profile_id: string; p_season: number }
        Returns: boolean
      }
      claim_space_email_domain_operation: {
        Args: { p_id: string }
        Returns: Json
      }
      claim_space_plan_event: {
        Args: {
          _event_created: string
          _event_id?: string
          _event_rank?: number
          _space_id: string
        }
        Returns: boolean
      }
      collective_listing_space_live: {
        Args: { p_id: string }
        Returns: boolean
      }
      community_library: {
        Args: { _limit?: number; _pillar?: string; _type?: string }
        Returns: {
          adoptions: number
          author_id: string
          cadence: string
          completions: number
          content_type: string
          cover_image: string
          created_at: string
          duration_min: number
          id: string
          pillar: string
          ratings: number
          score: number
          slug: string
          summary: string
          title: string
          unit_count: number
          unit_label: string
        }[]
      }
      comp_ticket_atomic: {
        Args: {
          _by: string
          _email: string
          _event_id: string
          _qty: number
          _tier_id: string
        }
        Returns: Json
      }
      confirm_paid_commerce_booking: {
        Args: { _order: string }
        Returns: boolean
      }
      convert_signup_leads_for_me: { Args: never; Returns: number }
      create_bundle_invite_atomic: {
        Args: {
          _invitee: string
          _owner: string
          _seats_fallback: number
          _ttl_days?: number
        }
        Returns: Json
      }
      create_penciled_plan: {
        Args: {
          p_ends_at: string
          p_space_id: string
          p_starts_at: string
          p_time_zone: string
          p_title: string
        }
        Returns: {
          entry_id: string
          plan_id: string
        }[]
      }
      dashboard_health_summary: {
        Args: never
        Returns: {
          at_risk_count: number
          cooling_count: number
          mean_health: number
          members: number
          resonant_count: number
          stage_activated: number
          stage_at_risk: number
          stage_dormant: number
          stage_engaged: number
          stage_new: number
          wam_count: number
        }[]
      }
      dashboard_space_health_summary: {
        Args: { _space_id: string }
        Returns: {
          at_risk_count: number
          cooling_count: number
          mean_health: number
          members: number
          resonant_count: number
          wam_count: number
        }[]
      }
      decrement_commerce_stock_atomic: {
        Args: { _order: string }
        Returns: undefined
      }
      delete_space_contact: {
        Args: { p_contact_id: string; p_space_id: string }
        Returns: string
      }
      delete_topical_channel: {
        Args: { p_channel_id: string }
        Returns: undefined
      }
      density_by_city: {
        Args: never
        Returns: {
          active_circles: number
          capacity: number
          circle_members: number
          circles: number
          city: string
          listings: number
          new_residents_30d: number
          residents: number
          upcoming_events: number
        }[]
      }
      disablelongtransactions: { Args: never; Returns: string }
      dm_conversation_summaries: {
        Args: { _convs: string[] }
        Returns: {
          conversation_id: string
          last_body: string
          last_created_at: string
          last_id: string
          last_sender: string
          unread_count: number
        }[]
      }
      dropgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { column_name: string; table_name: string }; Returns: string }
      dropgeometrytable:
        | {
            Args: {
              catalog_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { schema_name: string; table_name: string }; Returns: string }
        | { Args: { table_name: string }; Returns: string }
      enablelongtransactions: { Args: never; Returns: string }
      engagement_event_counts: {
        Args: { _days?: number }
        Returns: {
          actors: number
          event_type: string
          events: number
        }[]
      }
      engagement_prop_counts: {
        Args: { _days?: number; _event: string; _limit?: number; _prop: string }
        Returns: {
          n: number
          value: string
        }[]
      }
      enqueue_conversation_email_intent: {
        Args: {
          p_actor_profile_id: string
          p_body: string
          p_conversation_id: string
          p_external_message_id: string
          p_observed_sender: string
          p_payload: Json
        }
        Returns: Json
      }
      ensure_calendar_token: { Args: never; Returns: string }
      equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      event_calendar_feed: {
        Args: { _token: string }
        Returns: {
          description: string
          ends_at: string
          id: string
          is_cancelled: boolean
          location: string
          slug: string
          starts_at: string
          time_zone: string
          title: string
        }[]
      }
      event_going_counts: {
        Args: { p_event_ids: string[] }
        Returns: {
          event_id: string
          going: number
        }[]
      }
      event_tier_price_summary: {
        Args: { p_event_ids: string[] }
        Returns: {
          event_id: string
          has_flexible: boolean
          min_priced_cents: number
          tier_count: number
        }[]
      }
      feed_for_viewer: {
        Args: {
          _lat?: number
          _limit?: number
          _lng?: number
          _radius_m?: number
          _sort?: string
        }
        Returns: {
          author: Json
          body: string
          comment_count: number
          created_at: string
          distance_m: number
          engagement_score: number
          id: string
          is_pinned: boolean
          media_urls: string[]
          post_type: string
          reaction_count: number
          reactions: Json
          scope_id: string
          visibility: string
        }[]
      }
      fifth_seat_release: { Args: { p_profile_id: string }; Returns: Json }
      fifth_seat_reserve: {
        Args: { p_invited_by?: string; p_profile_id: string }
        Returns: Json
      }
      find_contact_matches: {
        Args: { p_owner: string }
        Returns: {
          contact_id: string
          match_on: string
          profile_id: string
        }[]
      }
      finish_collective_space_change: {
        Args: { p_parent_id: string; p_token: string }
        Returns: undefined
      }
      funnel_rollup: {
        Args: { p_days?: number; p_funnel_id: string }
        Returns: Json
      }
      fw_relay_ingest_delta: {
        Args: {
          p_entries: Json
          p_keys: string[]
          p_report: Json
          p_token: string
        }
        Returns: Json
      }
      geometry: { Args: { "": string }; Returns: unknown }
      geometry_above: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_below: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_cmp: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_contained_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_distance_box: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_distance_centroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_eq: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_ge: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_gt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_le: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_left: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_lt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overabove: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overbelow: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overleft: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overright: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_right: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_within: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geomfromewkt: { Args: { "": string }; Returns: unknown }
      get_my_group_ids: { Args: never; Returns: string[] }
      gettransactionid: { Args: never; Returns: unknown }
      gift_gems_atomic: {
        Args: { _amount: number; _giver: string; _recipient: string }
        Returns: string
      }
      grant_paid_commerce_journey: {
        Args: { _order: string; _plan: string; _profile: string }
        Returns: Json
      }
      handle_is_available: { Args: { check_handle: string }; Returns: boolean }
      hold_benefit_use: {
        Args: {
          _amount_cents: number
          _benefit_id: string
          _hold_minutes: number
          _member: string
          _period_key: string
          _source_key: string
        }
        Returns: Json
      }
      housing_aspect_score: {
        Args: { lon_a: number; lon_b: number }
        Returns: number
      }
      housing_astro_compat: { Args: { a: string; b: string }; Returns: number }
      housing_element_pair: { Args: { a: string; b: string }; Returns: number }
      housing_lifestyle_agreement: {
        Args: { a: Json; b: Json }
        Returns: number
      }
      housing_match_candidates: {
        Args: { _limit?: number }
        Returns: {
          budget_fit: number
          chart_fit: number
          city: string
          geo_fit: number
          lifestyle_fit: number
          listing_id: string
          owner_id: string
          rent_cents: number
          resonance: number
          score: number
          timing_fit: number
        }[]
      }
      housing_natal_compat: { Args: { ca: Json; cb: Json }; Returns: number }
      housing_roommate_matches: {
        Args: { _limit?: number }
        Returns: {
          budget_fit: number
          chart_fit: number
          city: string
          geo_fit: number
          lifestyle_fit: number
          profile_id: string
          resonance: number
          score: number
          timing_fit: number
        }[]
      }
      housing_room_seekers: {
        Args: { _limit?: number; _listing_id: string }
        Returns: {
          chart_fit: number
          city: string
          lifestyle_fit: number
          profile_id: string
          resonance: number
          score: number
        }[]
      }
      housing_safe_date: { Args: { t: string }; Returns: string }
      housing_safe_float: { Args: { t: string }; Returns: number }
      housing_safe_int: { Args: { t: string }; Returns: number }
      housing_sign_element: { Args: { s: string }; Returns: string }
      housing_sign_modality: { Args: { s: string }; Returns: string }
      housing_sun_sign: { Args: { d: string }; Returns: string }
      hunt_claim_appeal: {
        Args: { p_actor: string; p_claim_id: string; p_reason: string }
        Returns: Json
      }
      hunt_claim_apply: {
        Args: {
          p_actor: string
          p_assurance: string
          p_evidence_id: string
          p_expected_progress_count?: number
          p_idempotency_key: string
          p_mission_key: string
          p_placement_id: string
          p_request_hash: string
          p_run_id: string
        }
        Returns: Json
      }
      hunt_claim_review: {
        Args: {
          p_claim_id: string
          p_decision: string
          p_idempotency_key: string
          p_reason: string
          p_request_hash: string
          p_reviewer: string
        }
        Returns: Json
      }
      hunt_commerce_set_sales: {
        Args: { p_actor: string; p_open: boolean; p_reason: string }
        Returns: boolean
      }
      hunt_consent_can_send: {
        Args: {
          p_channel?: string
          p_contact_hash?: string
          p_essential?: boolean
          p_profile: string
          p_space: string
        }
        Returns: Json
      }
      hunt_consent_record: {
        Args: {
          p_channel?: string
          p_event: string
          p_event_key: string
          p_hunt: string
          p_occurred_at?: string
          p_profile: string
          p_purpose?: string
          p_source: string
          p_space: string
          p_version: string
        }
        Returns: Json
      }
      hunt_consent_roster: {
        Args: { p_space: string }
        Returns: {
          consent_version: string
          first_hunt_id: string
          opted_in_at: string
          profile_id: string
        }[]
      }
      hunt_entitlement_attach: {
        Args: {
          p_profile_id: string
          p_source_id: string
          p_source_type: string
          p_unit_key: string
        }
        Returns: number
      }
      hunt_entitlement_consume: {
        Args: { p_actor: string; p_entitlement_id: string; p_ref: string }
        Returns: string
      }
      hunt_entitlement_project: {
        Args: {
          p_benefit_code: string
          p_binding_id: string
          p_binding_revision: number
          p_hunt_id: string
          p_offer_id: string
          p_profile_id: string
          p_seller_space_id: string
          p_semantic_key: string
          p_source_id: string
          p_source_seq: number
          p_source_type: string
          p_unit_key: string
        }
        Returns: string
      }
      hunt_entitlement_reverse: {
        Args: {
          p_mode: string
          p_ref: string
          p_source_id: string
          p_source_type: string
          p_unit_key: string
        }
        Returns: Json
      }
      hunt_moderate: {
        Args: {
          p_action: string
          p_actor: string
          p_hunt_id: string
          p_idempotency_key: string
          p_note: string
          p_request_hash: string
        }
        Returns: Json
      }
      hunt_outbox_backoff: { Args: { p_attempts: number }; Returns: string }
      hunt_outbox_complete: {
        Args: { p_id: string; p_lease_token: string; p_provider_ref?: string }
        Returns: string
      }
      hunt_outbox_fail: {
        Args: { p_error: string; p_id: string; p_lease_token: string }
        Returns: string
      }
      hunt_outbox_lease: {
        Args: { p_consumer: string; p_lease_seconds?: number; p_limit?: number }
        Returns: {
          aggregate_id: string
          aggregate_kind: string
          aggregate_revision: number
          attempts: number
          available_at: string
          completed_at: string | null
          consumer: string
          created_at: string
          event_id: string
          event_type: string
          event_version: number
          hunt_id: string
          id: string
          last_error: string | null
          lease_token: string | null
          leased_until: string | null
          max_attempts: number
          payload: Json
          semantic_key: string
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "hunt_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      hunt_outbox_replay: {
        Args: {
          p_actor: string
          p_hunt_id: string
          p_limit?: number
          p_reason: string
        }
        Returns: number
      }
      hunt_privacy_request: {
        Args: {
          p_contact_hash?: string
          p_kind: string
          p_profile: string
          p_request_key: string
        }
        Returns: Json
      }
      hunt_refund_case_open: {
        Args: {
          p_amount_minor: number
          p_currency: string
          p_kind: string
          p_ref: string
          p_source_id: string
          p_source_type: string
          p_unit_key: string
        }
        Returns: boolean
      }
      hunt_report_file: {
        Args: {
          p_actor: string
          p_details: string
          p_hunt_id: string
          p_idempotency_key: string
          p_reason: string
          p_request_hash: string
        }
        Returns: Json
      }
      hunt_reward_grant: {
        Args: {
          p_actor: string
          p_idempotency_key: string
          p_request_hash: string
          p_reward_key: string
          p_run_id: string
        }
        Returns: Json
      }
      hunt_reward_redeem: {
        Args: {
          p_grant_id: string
          p_idempotency_key: string
          p_request_hash: string
          p_staff: string
          p_venue_space_id: string
        }
        Returns: Json
      }
      hunt_reward_void: {
        Args: {
          p_actor: string
          p_grant_id: string
          p_idempotency_key: string
          p_reason: string
          p_request_hash: string
        }
        Returns: Json
      }
      hunt_run_finish: {
        Args: {
          p_closed_placements: string[]
          p_expected_credited_count: number
          p_run_id: string
        }
        Returns: Json
      }
      hunt_sponsor_freeze: {
        Args: {
          p_agreement_id: string
          p_hunt_ends_at: string
          p_keys: string[]
          p_owed_cents: number
        }
        Returns: Json
      }
      hunt_staff_nonce_consume: {
        Args: {
          p_expires_at: string
          p_hunt_id: string
          p_nonce: string
          p_placement_id: string
          p_run_id: string
          p_staff: string
          p_venue_space_id: string
        }
        Returns: boolean
      }
      hunt_team_award_allocate: {
        Args: {
          p_actor: string
          p_award_key: string
          p_team_id: string
          p_units: number
        }
        Returns: Json
      }
      hunt_team_claim_apply: {
        Args: {
          p_actor: string
          p_assurance: string
          p_evidence_id: string
          p_expected_progress_count?: number
          p_idempotency_key: string
          p_mission_key: string
          p_placement_id: string
          p_request_hash: string
          p_team_id: string
        }
        Returns: Json
      }
      hunt_team_create: {
        Args: {
          p_actor: string
          p_hunt_id: string
          p_invite_hash: string
          p_max_members?: number
          p_name: string
        }
        Returns: Json
      }
      hunt_team_join: {
        Args: { p_actor: string; p_invite_hash: string; p_team_id: string }
        Returns: Json
      }
      hunt_team_leave: {
        Args: { p_actor: string; p_team_id: string }
        Returns: Json
      }
      hunt_team_lock: {
        Args: { p_actor: string; p_team_id: string }
        Returns: Json
      }
      intake_relay_inquiry: {
        Args: {
          p_contact_id: string
          p_email: string
          p_inquiry_id: string
          p_question: string
          p_source: string
          p_space_id: string
        }
        Returns: string
      }
      intake_relay_question_without_contact: {
        Args: {
          p_email: string
          p_inquiry_id: string
          p_name: string
          p_question: string
          p_source: string
          p_space_id: string
        }
        Returns: string
      }
      interaction_surface_stats: {
        Args: { _days?: number; _limit?: number }
        Returns: {
          dwell_ms_avg: number
          events: number
          members: number
          rage_clicks: number
          scroll_avg: number
          surface: string
          views: number
        }[]
      }
      is_blocked_between: { Args: { a: string; b: string }; Returns: boolean }
      journey_funnel: {
        Args: { _days?: number; _journey_key: string; _steps: Json }
        Returns: {
          identity: string
          linked: boolean
          step_index: number
          step_key: string
          subjects: number
        }[]
      }
      keep_pencil_date: {
        Args: { p_entry_id: string; p_space_id: string }
        Returns: number
      }
      leave_circle_place_line: { Args: { _wait: string }; Returns: undefined }
      library_asset_usage: {
        Args: { p_asset_id: string }
        Returns: {
          doc_key: string
          hits: number
          live: boolean
          space_id: string
          space_slug: string
          space_type: string
          store: string
        }[]
      }
      log_crew_completion_atomic: {
        Args: {
          _profile: string
          _repeatable: boolean
          _task: string
          _zaps: number
        }
        Returns: string
      }
      longtransactionsenabled: { Args: never; Returns: boolean }
      loyalty_hunt_progress: {
        Args: { _day: string; _profile: string; _space: string }
        Returns: Json
      }
      loyalty_record_visit: {
        Args: { _day: string; _kind?: string; _profile: string; _space: string }
        Returns: Json
      }
      mark_signup_lead_converted: {
        Args: {
          p_claim_token?: string
          p_lead_id: string
          p_profile_id: string
        }
        Returns: boolean
      }
      marketplace_put_back_listing: {
        Args: { p_listing: string; p_taken_down_at: string }
        Returns: string | null
      }
      marketplace_take_down_listing: {
        Args: { p_listing: string }
        Returns: string | null
      }
      match_help_chunks: {
        Args: {
          match_count?: number
          min_similarity?: number
          query_embedding: string
        }
        Returns: {
          category: string
          content: string
          heading: string
          similarity: number
          slug: string
        }[]
      }
      match_library_assets: {
        Args: {
          match_count?: number
          p_kind?: string
          p_space_id: string
          query_embedding: string
        }
        Returns: {
          id: string
          similarity: number
        }[]
      }
      match_practices: {
        Args: {
          exclude_id?: string
          match_count?: number
          query_embedding: string
        }
        Returns: {
          id: string
          similarity: number
          title: string
        }[]
      }
      match_room_messages: {
        Args: {
          _room_id: string
          match_count?: number
          query_embedding: string
        }
        Returns: {
          author_id: string
          body: string
          created_at: string
          id: string
          similarity: number
        }[]
      }
      meet_tap: {
        Args: { _code: string; _day: string; _profile: string }
        Returns: Json
      }
      member_engagement_stats: {
        Args: never
        Returns: {
          created_at: string
          distinct_active_days_30: number
          event_count_30d: number
          first_verified_practice_at: string
          last_event_at: string
          profile_id: string
          verified_practices_7d: number
        }[]
      }
      member_interaction_stats: {
        Args: { _days?: number }
        Returns: {
          active_days: number
          dwell_ms: number
          interaction_count: number
          last_interaction_at: string
          profile_id: string
          scroll_avg: number
          sessions: number
          surfaces: number
        }[]
      }
      members_near: {
        Args: {
          _lat: number
          _limit?: number
          _lng: number
          _radius_m?: number
          _viewer?: string
        }
        Returns: {
          avatar_url: string
          band: string
          community_role: string
          display_name: string
          handle: string
          profile_id: string
        }[]
      }
      merge_practices: {
        Args: { from_id: string; to_id: string }
        Returns: Json
      }
      merge_profile_meta: {
        Args: { p_columns?: Json; p_patch: Json; p_profile_id: string }
        Returns: Json
      }
      merge_profile_meta_path: {
        Args: { p_patch: Json; p_path: string[]; p_profile_id: string }
        Returns: Json
      }
      merge_tags: { Args: { from_id: string; into_id: string }; Returns: Json }
      message_peer_profiles: {
        Args: never
        Returns: {
          avatar_url: string
          display_name: string
          handle: string
          id: string
        }[]
      }
      mint_guest_seat_token: { Args: { p_rsvp_id: string }; Returns: string }
      mkt_content_performance: {
        Args: { _days?: number; _limit?: number }
        Returns: {
          author: string
          comments: number
          created_at: string
          engagement_score: number
          excerpt: string
          post_id: string
          reactions: number
        }[]
      }
      mkt_geo: {
        Args: never
        Returns: {
          circles: number
          city: string
          members: number
        }[]
      }
      mkt_growth: {
        Args: { _days?: number }
        Returns: {
          new_circles: number
          new_events: number
          new_members: number
          week: string
        }[]
      }
      mkt_interest_demand: {
        Args: never
        Returns: {
          circles: number
          interest: string
          interest_slug: string
          members: number
          pillar: string
          tune_ins: number
        }[]
      }
      mkt_leader_activity: {
        Args: never
        Returns: {
          circles: number
          last_event: string
          last_post: string
          leader: string
          lifetime_gems: number
          members: number
          profile_id: string
          role: string
          season_zaps: number
        }[]
      }
      my_friendships: {
        Args: never
        Returns: {
          friendship_id: string
          i_requested: boolean
          other_avatar_url: string
          other_display_name: string
          other_handle: string
          other_id: string
          requested_at: string
          status: string
        }[]
      }
      my_notifications: {
        Args: { _limit?: number }
        Returns: {
          actor_avatar_url: string
          actor_display_name: string
          actor_handle: string
          actor_id: string
          body: string
          created_at: string
          id: string
          read_at: string
          reference_id: string
          reference_type: string
          type: string
        }[]
      }
      my_orbit: {
        Args: { _limit?: number }
        Returns: {
          avatar_url: string
          co_events: number
          display_name: string
          handle: string
          how_met: string
          last_together: string
          met_at: string
          orbit: string
          profile_id: string
          resonance: number
          shared_circles: number
        }[]
      }
      my_unread_message_count: { Args: never; Returns: number }
      my_unread_notification_count: { Args: never; Returns: number }
      near_misses: {
        Args: { _limit?: number }
        Returns: {
          avatar_url: string
          co_events: number
          display_name: string
          handle: string
          overlap: number
          profile_id: string
          shared_circles: number
        }[]
      }
      nearby_events: {
        Args: {
          _lat: number
          _limit?: number
          _long: number
          _radius_m?: number
        }
        Returns: {
          attendance_mode: string
          city: string
          country: string
          description: string
          distance_m: number
          ends_at: string
          id: string
          region: string
          slug: string
          starts_at: string
          title: string
          venue_name: string
        }[]
      }
      next_member_card_number: { Args: never; Returns: number }
      node_capture_counts: {
        Args: never
        Returns: {
          captures: number
          node_id: string
        }[]
      }
      node_within_range: {
        Args: { p_lat: number; p_lng: number; p_node_id: string }
        Returns: boolean
      }
      nodes_geo: {
        Args: never
        Returns: {
          id: string
          lat: number
          lng: number
          proximity_m: number
        }[]
      }
      offer_circle_places: { Args: { _circle: string }; Returns: number }
      open_share_link: {
        Args: { p_count?: boolean; p_slug: string }
        Returns: {
          path: string
          sharer_profile_id: string
        }[]
      }
      populate_geometry_columns:
        | { Args: { tbl_oid: unknown; use_typmod?: boolean }; Returns: number }
        | { Args: { use_typmod?: boolean }; Returns: string }
      post_interest_scores: {
        Args: { p_post_ids: string[]; p_viewer: string }
        Returns: {
          post_id: string
          similarity: number
        }[]
      }
      postgis_constraint_dims: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_srid: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_type: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: string
      }
      postgis_extensions_upgrade: { Args: never; Returns: string }
      postgis_full_version: { Args: never; Returns: string }
      postgis_geos_version: { Args: never; Returns: string }
      postgis_lib_build_date: { Args: never; Returns: string }
      postgis_lib_revision: { Args: never; Returns: string }
      postgis_lib_version: { Args: never; Returns: string }
      postgis_libjson_version: { Args: never; Returns: string }
      postgis_liblwgeom_version: { Args: never; Returns: string }
      postgis_libprotobuf_version: { Args: never; Returns: string }
      postgis_libxml_version: { Args: never; Returns: string }
      postgis_proj_version: { Args: never; Returns: string }
      postgis_scripts_build_date: { Args: never; Returns: string }
      postgis_scripts_installed: { Args: never; Returns: string }
      postgis_scripts_released: { Args: never; Returns: string }
      postgis_svn_version: { Args: never; Returns: string }
      postgis_type_name: {
        Args: {
          coord_dimension: number
          geomname: string
          use_new_name?: boolean
        }
        Returns: string
      }
      postgis_version: { Args: never; Returns: string }
      postgis_wagyu_version: { Args: never; Returns: string }
      practice_admin_facets: {
        Args: { include_hidden?: boolean }
        Returns: {
          cnt: number
          facet: string
          key: string
        }[]
      }
      prepare_email_provider_attempt: {
        Args: { p_payload: Json; p_queue_job_id: string }
        Returns: Json
      }
      public_active_circle_count: { Args: never; Returns: number }
      public_calendar_feed: {
        Args: never
        Returns: {
          description: string
          ends_at: string
          id: string
          is_cancelled: boolean
          location: string
          parent_event_id: string
          recurrence_rule: string
          recurrence_type: string
          recurrence_until: string
          slug: string
          starts_at: string
          time_zone: string
          title: string
        }[]
      }
      public_circle_by_id: {
        Args: { _id: string }
        Returns: {
          about: string
          channel_name: string
          channel_slug: string
          city: string
          id: string
          member_count: number
          name: string
          slug: string
          status: string
          type: string
        }[]
      }
      public_circle_by_slug: {
        Args: { _slug: string }
        Returns: {
          about: string
          channel_name: string
          channel_slug: string
          city: string
          id: string
          member_count: number
          name: string
          slug: string
          status: string
          type: string
        }[]
      }
      public_circles: {
        Args: { _limit?: number }
        Returns: {
          about: string
          channel_name: string
          channel_slug: string
          city: string
          id: string
          member_count: number
          name: string
          slug: string
          status: string
          type: string
        }[]
      }
      public_circles_page: {
        Args: { _limit?: number; _offset?: number }
        Returns: {
          about: string
          channel_name: string
          channel_slug: string
          city: string
          id: string
          member_count: number
          name: string
          slug: string
          status: string
          type: string
        }[]
      }
      public_event_by_slug: {
        Args: { _slug: string }
        Returns: {
          circle_id: string
          circle_name: string
          city: string
          description: string
          ends_at: string
          id: string
          price_cents: number
          slug: string
          starts_at: string
          title: string
        }[]
      }
      public_events: {
        Args: { _limit?: number }
        Returns: {
          circle_id: string
          circle_name: string
          city: string
          description: string
          ends_at: string
          id: string
          parent_event_id: string
          price_cents: number
          recurrence_type: string
          slug: string
          starts_at: string
          time_zone: string
          title: string
        }[]
      }
      public_featured_posts: {
        Args: { _limit?: number }
        Returns: {
          author_avatar_url: string
          author_display_name: string
          author_handle: string
          body: string
          created_at: string
          featured_at: string
          id: string
          media_urls: string[]
        }[]
      }
      public_launch_school_count: { Args: never; Returns: number }
      public_member_count: { Args: never; Returns: number }
      public_organizer_events: {
        Args: { _handle: string }
        Returns: {
          circle_id: string
          circle_name: string
          city: string
          description: string
          ends_at: string
          host_avatar_url: string
          host_display_name: string
          host_handle: string
          host_id: string
          id: string
          is_past: boolean
          slug: string
          starts_at: string
          title: string
        }[]
      }
      public_organizer_handles: {
        Args: { _limit?: number }
        Returns: {
          handle: string
          next_starts: string
        }[]
      }
      public_posts: {
        Args: { _limit?: number }
        Returns: {
          author_avatar_url: string
          author_display_name: string
          author_handle: string
          body: string
          created_at: string
          id: string
          media_urls: string[]
        }[]
      }
      publish_due_websites: {
        Args: { p_now?: string }
        Returns: {
          slug: string
        }[]
      }
      publish_page_version: {
        Args: {
          p_by?: string
          p_data: Json
          p_note?: string
          p_slug: string
          p_space_id: string
          p_title: string
        }
        Returns: {
          revision: number
          version_id: string
        }[]
      }
      publish_website_editor: {
        Args: {
          p_effects: Json
          p_expected_revision: number
          p_space_id: string
          p_state: Json
        }
        Returns: boolean
      }
      qr_stats_summary: { Args: { p_days?: number }; Returns: Json }
      read_accepted_email_provider_attempt: {
        Args: { p_queue_job_id: string }
        Returns: Json
      }
      read_collective_cross_listings: {
        Args: { p_kind: string; p_pending?: boolean; p_target: string }
        Returns: {
          id: string
          subject: Json
        }[]
      }
      read_guest_seat: { Args: { p_token: string }; Returns: Json }
      receive_mindmap_task: {
        Args: {
          p_key: string
          p_profile: string
          p_ref: string
          p_space: string
          p_title: string
        }
        Returns: Json
      }
      recompute_community_level: {
        Args: { p_profile: string }
        Returns: undefined
      }
      record_qr_scan: {
        Args: {
          p_city?: string
          p_code_id: string
          p_country?: string
          p_lat?: number
          p_lng?: number
          p_medium?: string
          p_profile?: string
          p_variant?: string
        }
        Returns: undefined
      }
      record_sale_dispute: {
        Args: {
          _amount_cents: number
          _dispute_id: string
          _outcome: string
          _payment_intent_id: string
        }
        Returns: string
      }
      record_streak_tick: {
        Args: { _profile: string; _streak_type: string; _window_days: number }
        Returns: Json
      }
      record_ticket_seat: {
        Args: { _ticket_id: string }
        Returns: {
          minted: boolean
          rsvp_id: string
          seat_status: string
        }[]
      }
      recover_relay_inquiries: {
        Args: never
        Returns: number
      }
      redeem_store_item_atomic: {
        Args: { _cost: number; _item: string; _profile: string }
        Returns: string
      }
      refresh_member_engagement_scores: { Args: never; Returns: undefined }
      refresh_resonance_density_cells: { Args: never; Returns: number }
      refund_ticket_atomic: {
        Args: { _payment_intent_id: string }
        Returns: {
          buyer_profile_id: string
          currency: string
          entity_id: string
          event_id: string
          id: string
          platform_fee_cents: number
          qty: number
          ticket_type_id: string
        }[]
      }
      relationship_timeline: {
        Args: { _limit?: number; _other: string }
        Returns: {
          at: string
          kind: string
          title: string
        }[]
      }
      relay_manageable_devices: {
        Args: { p_profile_id: string }
        Returns: {
          device_id: string
          label: string
          last_seen_at: string
          relay_enabled: boolean
          space_id: string
        }[]
      }
      release_benefit_use: {
        Args: { _source_key: string }
        Returns: boolean
      }
      release_commerce_settlement: {
        Args: { _order: string; _token: string }
        Returns: undefined
      }
      release_comp_ticket: {
        Args: { _event_id: string; _ticket_id: string }
        Returns: boolean
      }
      release_guest_seat: { Args: { p_token: string }; Returns: string }
      remove_item_comment: { Args: { p_comment_id: string }; Returns: boolean }
      remove_mindmap_task: {
        Args: { p_key: string; p_profile: string }
        Returns: string
      }
      remove_plan_comment: { Args: { p_comment_id: string }; Returns: boolean }
      remove_profile_meta_keys: {
        Args: { p_keys: string[]; p_profile_id: string }
        Returns: Json
      }
      reserve_ticket_atomic: {
        Args: {
          _amount_cents: number
          _buyer: string
          _currency: string
          _event_id: string
          _fee_cents: number
          _guest_email?: string
          _qty: number
          _session_id: string
          _tier_id: string
        }
        Returns: Json
      }
      reset_season: { Args: never; Returns: undefined }
      resonance_neighbors: {
        Args: { _limit?: number; _profile_id: string }
        Returns: {
          profile_id: string
          similarity: number
        }[]
      }
      restore_commerce_stock_atomic: {
        Args: { _order: string }
        Returns: undefined
      }
      revert_page_to_version: {
        Args: {
          p_by?: string
          p_slug: string
          p_space_id: string
          p_version_id: string
        }
        Returns: number
      }
      revoke_refunded_commerce_journeys: {
        Args: { _order: string }
        Returns: boolean
      }
      room_create_atomic: {
        Args: {
          _actor_id: string
          _description: string
          _name: string
          _visibility: string
        }
        Returns: string
      }
      room_remove_member_atomic: {
        Args: { _actor_id: string; _room_id: string; _target_id: string }
        Returns: boolean
      }
      room_set_member_admin_atomic: {
        Args: {
          _actor_id: string
          _is_admin: boolean
          _room_id: string
          _target_id: string
        }
        Returns: boolean
      }
      room_unread_counts: {
        Args: { _rooms: string[] }
        Returns: {
          room_id: string
          unread_count: number
        }[]
      }
      save_space_profile_draft: {
        Args: {
          p_actor: string
          p_draft: Json
          p_expected?: number
          p_space_id: string
        }
        Returns: Json
      }
      save_website_editor: {
        Args: {
          p_expected_revision: number
          p_publish?: boolean
          p_space_id: string
          p_state: Json
        }
        Returns: boolean
      }
      scoped_feed_for_viewer: {
        Args: { _limit?: number; _scope_ids: string[]; _sort?: string }
        Returns: {
          author: Json
          body: string
          comment_count: number
          created_at: string
          engagement_score: number
          id: string
          is_pinned: boolean
          media_urls: string[]
          post_type: string
          reaction_count: number
          reactions: Json
          scope_id: string
          visibility: string
        }[]
      }
      search_handles_public: {
        Args: { q: string }
        Returns: {
          avatar_url: string
          display_name: string
          handle: string
          id: string
        }[]
      }
      search_library_assets: {
        Args: {
          match_count?: number
          p_embedding?: string
          p_kind?: string
          p_query: string
          p_space_id: string
        }
        Returns: {
          fts_rank: number
          id: string
          rrf_score: number
          trgm_rank: number
          vec_rank: number
        }[]
      }
      search_space_sales: {
        Args: {
          _limit?: number
          _offset?: number
          _source?: string
          _space_id: string
          _words: string[]
        }
        Returns: {
          at: string
          id: string
          kind: string
        }[]
      }
      set_collective_member_space: {
        Args: {
          p_attach: boolean
          p_child_id: string
          p_owner_id: string
          p_parent_id: string
        }
        Returns: undefined
      }
      set_event_geog: {
        Args: { _event_id: string; _lat: number; _long: number }
        Returns: undefined
      }
      set_node_geo: {
        Args: {
          p_lat: number
          p_lng: number
          p_node_id: string
          p_proximity_m: number
        }
        Returns: undefined
      }
      set_space_preferences: {
        Args: { p_patch: Json; p_space_id: string }
        Returns: boolean
      }
      settle_email_provider_attempt: {
        Args: {
          p_error: string
          p_nonce: string
          p_outcome: string
          p_provider_id: string
          p_queue_job_id: string
        }
        Returns: boolean
      }
      settle_ticket_atomic: {
        Args: { _payment_intent_id: string; _session_id: string }
        Returns: {
          buyer_profile_id: string
          currency: string
          entity_id: string
          event_id: string
          id: string
          over_capacity: boolean
          platform_fee_cents: number
          qty: number
          ticket_type_id: string
          tier_committed: number
          tier_quantity: number
        }[]
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      sold_site_themes: {
        Args: never
        Returns: {
          space_id: string | null
          theme_id: string
        }[]
      }
      similar_library_assets: {
        Args: { match_count?: number; p_asset_id: string }
        Returns: {
          id: string
          similarity: number
        }[]
      }
      space_public_calendar_feed: {
        Args: { _space_id: string }
        Returns: {
          description: string
          ends_at: string
          id: string
          is_cancelled: boolean
          location: string
          parent_event_id: string
          recurrence_rule: string
          recurrence_type: string
          recurrence_until: string
          slug: string
          starts_at: string
          time_zone: string
          title: string
        }[]
      }
      space_public_unavailable: {
        Args: { p_from_day: string; p_space_id: string; p_to_day: string }
        Returns: {
          all_day: boolean
          ends_at: string
          starts_at: string
          time_zone: string
        }[]
      }
      space_wall_feed: {
        Args: { _before?: string; _limit?: number; _space_id: string }
        Returns: {
          author: Json
          body: string
          comment_count: number
          created_at: string
          engagement_score: number
          id: string
          is_pinned: boolean
          media_urls: string[]
          post_type: string
          reaction_count: number
          reactions: Json
          scope_id: string
          visibility: string
        }[]
      }
      split_calendar_series:
        | {
            Args: {
              p_day: string
              p_entry_id: string
              p_override: Json
              p_space_id: string
            }
            Returns: string
          }
        | {
            Args: {
              p_day: string
              p_entry_id: string
              p_expected_revision: string
              p_override: Json
              p_space_id: string
            }
            Returns: string
          }
      st_3dclosestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3ddistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_3dlongestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmakebox: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmaxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dshortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_addpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_angle:
        | { Args: { line1: unknown; line2: unknown }; Returns: number }
        | {
            Args: { pt1: unknown; pt2: unknown; pt3: unknown; pt4?: unknown }
            Returns: number
          }
      st_area:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_asencodedpolyline: {
        Args: { geom: unknown; nprecision?: number }
        Returns: string
      }
      st_asewkt: { Args: { "": string }; Returns: string }
      st_asgeojson:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: {
              geom_column?: string
              maxdecimaldigits?: number
              pretty_bool?: boolean
              r: Record<string, unknown>
            }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_asgml:
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
            }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
      st_askml:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_aslatlontext: {
        Args: { geom: unknown; tmpl?: string }
        Returns: string
      }
      st_asmarc21: { Args: { format?: string; geom: unknown }; Returns: string }
      st_asmvtgeom: {
        Args: {
          bounds: unknown
          buffer?: number
          clip_geom?: boolean
          extent?: number
          geom: unknown
        }
        Returns: unknown
      }
      st_assvg:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_astext: { Args: { "": string }; Returns: string }
      st_astwkb:
        | {
            Args: {
              geom: unknown
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown[]
              ids: number[]
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
      st_asx3d: {
        Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
        Returns: string
      }
      st_azimuth:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_boundingdiagonal: {
        Args: { fits?: boolean; geom: unknown }
        Returns: unknown
      }
      st_buffer:
        | {
            Args: { geom: unknown; options?: string; radius: number }
            Returns: unknown
          }
        | {
            Args: { geom: unknown; quadsegs: number; radius: number }
            Returns: unknown
          }
      st_centroid: { Args: { "": string }; Returns: unknown }
      st_clipbybox2d: {
        Args: { box: unknown; geom: unknown }
        Returns: unknown
      }
      st_closestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_collect: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_concavehull: {
        Args: {
          param_allow_holes?: boolean
          param_geom: unknown
          param_pctconvex: number
        }
        Returns: unknown
      }
      st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_coorddim: { Args: { geometry: unknown }; Returns: number }
      st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_crosses: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_curvetoline: {
        Args: { flags?: number; geom: unknown; tol?: number; toltype?: number }
        Returns: unknown
      }
      st_delaunaytriangles: {
        Args: { flags?: number; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_difference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_disjoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_distance:
        | {
            Args: { geog1: unknown; geog2: unknown; use_spheroid?: boolean }
            Returns: number
          }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_distancesphere:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
        | {
            Args: { geom1: unknown; geom2: unknown; radius: number }
            Returns: number
          }
      st_distancespheroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_expand:
        | { Args: { box: unknown; dx: number; dy: number }; Returns: unknown }
        | {
            Args: { box: unknown; dx: number; dy: number; dz?: number }
            Returns: unknown
          }
        | {
            Args: {
              dm?: number
              dx: number
              dy: number
              dz?: number
              geom: unknown
            }
            Returns: unknown
          }
      st_force3d: { Args: { geom: unknown; zvalue?: number }; Returns: unknown }
      st_force3dm: {
        Args: { geom: unknown; mvalue?: number }
        Returns: unknown
      }
      st_force3dz: {
        Args: { geom: unknown; zvalue?: number }
        Returns: unknown
      }
      st_force4d: {
        Args: { geom: unknown; mvalue?: number; zvalue?: number }
        Returns: unknown
      }
      st_generatepoints:
        | { Args: { area: unknown; npoints: number }; Returns: unknown }
        | {
            Args: { area: unknown; npoints: number; seed: number }
            Returns: unknown
          }
      st_geogfromtext: { Args: { "": string }; Returns: unknown }
      st_geographyfromtext: { Args: { "": string }; Returns: unknown }
      st_geohash:
        | { Args: { geog: unknown; maxchars?: number }; Returns: string }
        | { Args: { geom: unknown; maxchars?: number }; Returns: string }
      st_geomcollfromtext: { Args: { "": string }; Returns: unknown }
      st_geometricmedian: {
        Args: {
          fail_if_not_converged?: boolean
          g: unknown
          max_iter?: number
          tolerance?: number
        }
        Returns: unknown
      }
      st_geometryfromtext: { Args: { "": string }; Returns: unknown }
      st_geomfromewkt: { Args: { "": string }; Returns: unknown }
      st_geomfromgeojson:
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": string }; Returns: unknown }
      st_geomfromgml: { Args: { "": string }; Returns: unknown }
      st_geomfromkml: { Args: { "": string }; Returns: unknown }
      st_geomfrommarc21: { Args: { marc21xml: string }; Returns: unknown }
      st_geomfromtext: { Args: { "": string }; Returns: unknown }
      st_gmltosql: { Args: { "": string }; Returns: unknown }
      st_hasarc: { Args: { geometry: unknown }; Returns: boolean }
      st_hausdorffdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_hexagon: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_hexagongrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_interpolatepoint: {
        Args: { line: unknown; point: unknown }
        Returns: number
      }
      st_intersection: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_intersects:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_isvaliddetail: {
        Args: { flags?: number; geom: unknown }
        Returns: Database["public"]["CompositeTypes"]["valid_detail"]
        SetofOptions: {
          from: "*"
          to: "valid_detail"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      st_length:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_letters: { Args: { font?: Json; letters: string }; Returns: unknown }
      st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      st_linefromencodedpolyline: {
        Args: { nprecision?: number; txtin: string }
        Returns: unknown
      }
      st_linefromtext: { Args: { "": string }; Returns: unknown }
      st_linelocatepoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_linetocurve: { Args: { geometry: unknown }; Returns: unknown }
      st_locatealong: {
        Args: { geometry: unknown; leftrightoffset?: number; measure: number }
        Returns: unknown
      }
      st_locatebetween: {
        Args: {
          frommeasure: number
          geometry: unknown
          leftrightoffset?: number
          tomeasure: number
        }
        Returns: unknown
      }
      st_locatebetweenelevations: {
        Args: { fromelevation: number; geometry: unknown; toelevation: number }
        Returns: unknown
      }
      st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makebox2d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makeline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makevalid: {
        Args: { geom: unknown; params: string }
        Returns: unknown
      }
      st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_minimumboundingcircle: {
        Args: { inputgeom: unknown; segs_per_quarter?: number }
        Returns: unknown
      }
      st_mlinefromtext: { Args: { "": string }; Returns: unknown }
      st_mpointfromtext: { Args: { "": string }; Returns: unknown }
      st_mpolyfromtext: { Args: { "": string }; Returns: unknown }
      st_multilinestringfromtext: { Args: { "": string }; Returns: unknown }
      st_multipointfromtext: { Args: { "": string }; Returns: unknown }
      st_multipolygonfromtext: { Args: { "": string }; Returns: unknown }
      st_node: { Args: { g: unknown }; Returns: unknown }
      st_normalize: { Args: { geom: unknown }; Returns: unknown }
      st_offsetcurve: {
        Args: { distance: number; line: unknown; params?: string }
        Returns: unknown
      }
      st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_perimeter: {
        Args: { geog: unknown; use_spheroid?: boolean }
        Returns: number
      }
      st_pointfromtext: { Args: { "": string }; Returns: unknown }
      st_pointm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
        }
        Returns: unknown
      }
      st_pointz: {
        Args: {
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_pointzm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_polyfromtext: { Args: { "": string }; Returns: unknown }
      st_polygonfromtext: { Args: { "": string }; Returns: unknown }
      st_project: {
        Args: { azimuth: number; distance: number; geog: unknown }
        Returns: unknown
      }
      st_quantizecoordinates: {
        Args: {
          g: unknown
          prec_m?: number
          prec_x: number
          prec_y?: number
          prec_z?: number
        }
        Returns: unknown
      }
      st_reduceprecision: {
        Args: { geom: unknown; gridsize: number }
        Returns: unknown
      }
      st_relate: { Args: { geom1: unknown; geom2: unknown }; Returns: string }
      st_removerepeatedpoints: {
        Args: { geom: unknown; tolerance?: number }
        Returns: unknown
      }
      st_segmentize: {
        Args: { geog: unknown; max_segment_length: number }
        Returns: unknown
      }
      st_setsrid:
        | { Args: { geog: unknown; srid: number }; Returns: unknown }
        | { Args: { geom: unknown; srid: number }; Returns: unknown }
      st_sharedpaths: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_shortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_simplifypolygonhull: {
        Args: { geom: unknown; is_outer?: boolean; vertex_fraction: number }
        Returns: unknown
      }
      st_split: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_square: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_squaregrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_srid:
        | { Args: { geog: unknown }; Returns: number }
        | { Args: { geom: unknown }; Returns: number }
      st_subdivide: {
        Args: { geom: unknown; gridsize?: number; maxvertices?: number }
        Returns: unknown[]
      }
      st_swapordinates: {
        Args: { geom: unknown; ords: unknown }
        Returns: unknown
      }
      st_symdifference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_symmetricdifference: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_tileenvelope: {
        Args: {
          bounds?: unknown
          margin?: number
          x: number
          y: number
          zoom: number
        }
        Returns: unknown
      }
      st_touches: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_transform:
        | {
            Args: { from_proj: string; geom: unknown; to_proj: string }
            Returns: unknown
          }
        | {
            Args: { from_proj: string; geom: unknown; to_srid: number }
            Returns: unknown
          }
        | { Args: { geom: unknown; to_proj: string }; Returns: unknown }
      st_triangulatepolygon: { Args: { g1: unknown }; Returns: unknown }
      st_union:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
        | {
            Args: { geom1: unknown; geom2: unknown; gridsize: number }
            Returns: unknown
          }
      st_voronoilines: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_voronoipolygons: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_wkbtosql: { Args: { wkb: string }; Returns: unknown }
      st_wkttosql: { Args: { "": string }; Returns: unknown }
      st_wrapx: {
        Args: { geom: unknown; move: number; wrap: number }
        Returns: unknown
      }
      transfer_ticket_atomic: {
        Args: { _by: string; _email: string; _event_id: string; _ticket_id: string }
        Returns: Json
      }
      transition_space_plan_stage: {
        Args: { p_plan_id: string; p_space_id: string; p_stage: string }
        Returns: boolean
      }
      unlockrows: { Args: { "": string }; Returns: number }
      upcoming_event_series: {
        Args: {
          p_from: string
          p_limit: number
          p_scope_ids?: string[]
          p_scope_types?: string[]
          p_visibilities: string[]
        }
        Returns: {
          attendance_mode: string
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          capacity: number | null
          category: string
          city: string | null
          claim_token: string | null
          claimed_at: string | null
          country: string | null
          cover_image_path: string | null
          created_at: string | null
          currency: string
          description: string | null
          details: Json
          domain_id: string | null
          ends_at: string | null
          energy_tag: string | null
          featured_at: string | null
          gallery_image_paths: string[]
          geog: unknown
          hide_address: boolean
          host_id: string | null
          host_space_id: string | null
          id: string
          is_cancelled: boolean | null
          join_mode: string
          journey_id: string | null
          location: string | null
          mux_playback_id: string | null
          mux_stream_id: string | null
          online_url: string | null
          organizer_contact: string | null
          organizer_name: string | null
          parent_event_id: string | null
          plan_id: string | null
          postal_code: string | null
          posted_by_profile_id: string | null
          poster_path: string | null
          price_cents: number | null
          published_at: string | null
          recurrence_rule: string | null
          recurrence_type: string
          recurrence_until: string | null
          region: string | null
          removed_at: string | null
          removed_reason: string | null
          rsvp_requires_approval: boolean
          scope_circle_id: string | null
          scope_id: string
          scope_region_id: string | null
          scope_type: string
          slug: string
          source: string
          space_id: string | null
          starts_at: string | null
          status: string
          street: string | null
          theme: Json
          time_zone: string
          title: string
          updated_at: string
          venmo_handle: string | null
          venue_name: string | null
          visibility: string
        }[]
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      update_guest_seat: {
        Args: { p_answers?: Json; p_plus_ones?: number; p_token: string }
        Returns: boolean
      }
      update_signup_lead: {
        Args: {
          p_claim_token?: string
          p_display_name?: string
          p_first_name?: string
          p_handle?: string
          p_last_name?: string
          p_lead_id: string
          p_payload?: Json
          p_step?: number
        }
        Returns: boolean
      }
      updategeometrysrid: {
        Args: {
          catalogn_name: string
          column_name: string
          new_srid_in: number
          schema_name: string
          table_name: string
        }
        Returns: string
      }
      visible_room_member_profiles: {
        Args: { _room_id: string }
        Returns: {
          avatar_url: string
          display_name: string
          handle: string
          id: string
          is_admin: boolean
          joined_at: string
        }[]
      }
      vitals_p75: {
        Args: { _days?: number; _path_template?: string; _viewport?: string }
        Returns: {
          metric: string
          p75: number
          path: string
          prev_p75: number
          prev_samples: number
          samples: number
        }[]
      }
      wait_for_circle_place: {
        Args: { _circle: string; _profile: string; _tier: string }
        Returns: undefined
      }
      website_editor_public_stub: { Args: { p_state: Json }; Returns: Json }
      welcome_targets: {
        Args: { _days?: number; _limit?: number }
        Returns: {
          avatar_url: string
          display_name: string
          handle: string
          joined_at: string
          profile_id: string
          shared_circles: number
        }[]
      }
      your_impact: {
        Args: never
        Returns: {
          activated: number
          avg_days_to_activate: number
          brought: number
          catalysts: number
        }[]
      }
    }
    Enums: {
      achievement_category:
        | "social"
        | "events"
        | "content"
        | "leadership"
        | "streak"
        | "seasonal"
        | "special"
      achievement_tier: "bronze" | "silver" | "gold" | "platinum"
      challenge_difficulty: "easy" | "normal" | "hard" | "legendary"
      circle_type: "in-person" | "online"
      community_role:
        | "member"
        | "crew"
        | "host"
        | "guide"
        | "mentor"
        | "admin"
        | "janitor"
      group_status: "forming" | "active" | "inactive" | "archived" | "draft"
      membership_status: "active" | "pending" | "inactive"
      post_type:
        | "feed"
        | "blog"
        | "announcement"
        | "recap"
        | "note"
        | "system"
        | "space_update"
        | "poll"
        | "ask"
      post_visibility: "public" | "region" | "cluster" | "group"
      practice_mindless_mode:
        | "meditate"
        | "breathe"
        | "journal"
        | "stillness"
        | "ritual"
        | "log"
      practice_timer_kind: "none" | "mindless" | "movement"
      season_rank_enum: "ghost" | "initiate" | "adept" | "master"
      store_category:
        | "cosmetic"
        | "membership"
        | "feature"
        | "title"
        | "collectible"
      streak_type: "attendance" | "posting" | "hosting" | "login"
    }
    CompositeTypes: {
      geometry_dump: {
        path: number[] | null
        geom: unknown
      }
      valid_detail: {
        valid: boolean | null
        reason: string | null
        location: unknown
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      achievement_category: [
        "social",
        "events",
        "content",
        "leadership",
        "streak",
        "seasonal",
        "special",
      ],
      achievement_tier: ["bronze", "silver", "gold", "platinum"],
      challenge_difficulty: ["easy", "normal", "hard", "legendary"],
      circle_type: ["in-person", "online"],
      community_role: [
        "member",
        "crew",
        "host",
        "guide",
        "mentor",
        "admin",
        "janitor",
      ],
      group_status: ["forming", "active", "inactive", "archived", "draft"],
      membership_status: ["active", "pending", "inactive"],
      post_type: [
        "feed",
        "blog",
        "announcement",
        "recap",
        "note",
        "system",
        "space_update",
        "poll",
        "ask",
      ],
      post_visibility: ["public", "region", "cluster", "group"],
      practice_mindless_mode: [
        "meditate",
        "breathe",
        "journal",
        "stillness",
        "ritual",
        "log",
      ],
      practice_timer_kind: ["none", "mindless", "movement"],
      season_rank_enum: ["ghost", "initiate", "adept", "master"],
      store_category: [
        "cosmetic",
        "membership",
        "feature",
        "title",
        "collectible",
      ],
      streak_type: ["attendance", "posting", "hosting", "login"],
    },
  },
} as const
