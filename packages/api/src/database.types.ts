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
    PostgrestVersion: "17.2"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ai_usage: {
        Row: {
          count: number
          day: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          day: string
          user_id: string
        }
        Update: {
          count?: number
          day?: string
          user_id?: string
        }
        Relationships: []
      }
      budget_history: {
        Row: {
          created_at: string
          month: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          month: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          month?: string
          snapshot?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      budget_settings: {
        Row: {
          already_spent: number
          emergency_fund: number
          fixed_items: NonNullable<Json>
          monthly_salary: number
          salary_day: number
          savings_mode: string
          savings_value: number
          updated_at: string
          user_id: string
          variable_items: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          already_spent?: number
          emergency_fund?: number
          fixed_items?: NonNullable<Json>
          monthly_salary?: number
          salary_day?: number
          savings_mode?: string
          savings_value?: number
          updated_at?: string
          user_id: string
          variable_items?: NonNullable<Json>
        }
        Update: {
          already_spent?: number
          emergency_fund?: number
          fixed_items?: NonNullable<Json>
          monthly_salary?: number
          salary_day?: number
          savings_mode?: string
          savings_value?: number
          updated_at?: string
          user_id?: string
          variable_items?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "budget_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_versions: {
        Row: {
          already_spent: number
          created_at: string
          emergency_fund: number
          fixed_items: NonNullable<Json>
          monthly_salary: number
          savings_mode: string
          savings_value: number
          starts_on: string
          user_id: string
          variable_items: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          already_spent?: number
          created_at?: string
          emergency_fund?: number
          fixed_items?: NonNullable<Json>
          monthly_salary?: number
          savings_mode?: string
          savings_value?: number
          starts_on: string
          user_id: string
          variable_items?: NonNullable<Json>
        }
        Update: {
          already_spent?: number
          created_at?: string
          emergency_fund?: number
          fixed_items?: NonNullable<Json>
          monthly_salary?: number
          savings_mode?: string
          savings_value?: number
          starts_on?: string
          user_id?: string
          variable_items?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "budget_versions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          kind: Database["public"]["Enums"]["category_kind"]
          kind_history: NonNullable<Json>
          monthly_limit: number | null
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          kind: Database["public"]["Enums"]["category_kind"]
          kind_history?: NonNullable<Json>
          monthly_limit?: number | null
          name: string
          user_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["category_kind"]
          kind_history?: NonNullable<Json>
          monthly_limit?: number | null
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      month_notes: {
        Row: {
          body: string
          month: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          month: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          month?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notes: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          id: string
          is_pinned: boolean
          task_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_pinned?: boolean
          task_id?: string | null
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_pinned?: boolean
          task_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_task_fkey"
            columns: ["task_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          dedupe_key: string
          id: string
          kind: string
          payload: NonNullable<Json>
          read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key: string
          id?: string
          kind: string
          payload?: NonNullable<Json>
          read_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          dedupe_key?: string
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          read_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      payee_names: {
        Row: {
          category_id: string | null
          name: string
          updated_at: string
          upi_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          name: string
          updated_at?: string
          upi_id: string
          user_id: string
        }
        Update: {
          category_id?: string | null
          name?: string
          updated_at?: string
          upi_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payee_names_category_id_user_id_fkey"
            columns: ["category_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          currency: string
          full_name: string | null
          id: string
          is_demo: boolean
          quiet_hours: Json | null
          timezone: string
          week_start: number
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          currency?: string
          full_name?: string | null
          id: string
          is_demo?: boolean
          quiet_hours?: Json | null
          timezone?: string
          week_start?: number
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          currency?: string
          full_name?: string | null
          id?: string
          is_demo?: boolean
          quiet_hours?: Json | null
          timezone?: string
          week_start?: number
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          auth: string | null
          p256dh: string | null
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth?: string | null
          p256dh?: string | null
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string | null
          p256dh?: string | null
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      recurring_rules: {
        Row: {
          active: boolean
          anchor_date: string
          created_at: string
          end_date: string | null
          frequency: Database["public"]["Enums"]["repeat_kind"]
          id: string
          next_date: string
          template: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          anchor_date: string
          created_at?: string
          end_date?: string | null
          frequency: Database["public"]["Enums"]["repeat_kind"]
          id?: string
          next_date: string
          template: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          anchor_date?: string
          created_at?: string
          end_date?: string | null
          frequency?: Database["public"]["Enums"]["repeat_kind"]
          id?: string
          next_date?: string
          template?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          category_id: string | null
          completed_at: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          due_at: string | null
          id: string
          not_done_reason: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          remind_minutes_before: number | null
          repeat: Database["public"]["Enums"]["repeat_kind"]
          repeats_task_id: string | null
          series_anchor: string | null
          status: Database["public"]["Enums"]["task_status"]
          tags: string[]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          not_done_reason?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          remind_minutes_before?: number | null
          repeat?: Database["public"]["Enums"]["repeat_kind"]
          repeats_task_id?: string | null
          series_anchor?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          tags?: string[]
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category_id?: string | null
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          not_done_reason?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          remind_minutes_before?: number | null
          repeat?: Database["public"]["Enums"]["repeat_kind"]
          repeats_task_id?: string | null
          series_anchor?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          tags?: string[]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_category_fkey"
            columns: ["category_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "tasks_repeats_task_fkey"
            columns: ["repeats_task_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number
          category_id: string | null
          created_at: string
          deleted_at: string | null
          id: string
          local_date: string
          notes: string | null
          occurred_at: string
          payment_method: string | null
          raw_text: string | null
          receipt_path: string | null
          recurring_rule_id: string | null
          review_status: Database["public"]["Enums"]["review_status"]
          source: Database["public"]["Enums"]["tx_source"]
          title: string
          type: Database["public"]["Enums"]["tx_type"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          local_date: string
          notes?: string | null
          occurred_at?: string
          payment_method?: string | null
          raw_text?: string | null
          receipt_path?: string | null
          recurring_rule_id?: string | null
          review_status?: Database["public"]["Enums"]["review_status"]
          source?: Database["public"]["Enums"]["tx_source"]
          title: string
          type: Database["public"]["Enums"]["tx_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          category_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          local_date?: string
          notes?: string | null
          occurred_at?: string
          payment_method?: string | null
          raw_text?: string | null
          receipt_path?: string | null
          recurring_rule_id?: string | null
          review_status?: Database["public"]["Enums"]["review_status"]
          source?: Database["public"]["Enums"]["tx_source"]
          title?: string
          type?: Database["public"]["Enums"]["tx_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_category_fkey"
            columns: ["category_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_recurring_rule_fkey"
            columns: ["recurring_rule_id", "user_id"]
            isOneToOne: false
            referencedRelation: "recurring_rules"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_category_limit: {
        Args: { p_category: string; p_user: string }
        Returns: undefined
      }
      delete_own_account: { Args: never; Returns: undefined }
      delete_category: {
        Args: {
          p_category: string
          p_delete_transactions?: boolean
          p_move_to?: string
        }
        Returns: number
      }
      get_month_summary: { Args: { p_month: string }; Returns: Json }
      insert_default_categories: {
        Args: { p_user: string }
        Returns: undefined
      }
      process_recurring_rules: { Args: { p_until?: string }; Returns: number }
      purge_soft_deleted: { Args: { p_older_than?: string }; Returns: number }
      reset_demo_accounts: { Args: { p_now?: string }; Returns: number }
      seed_demo_base: {
        Args: { p_today: string; p_user: string }
        Returns: undefined
      }
      seed_demo_data: {
        Args: { p_today: string; p_user: string }
        Returns: undefined
      }
      snapshot_budget_month: { Args: { p_month: string }; Returns: number }
    }
    Enums: {
      category_kind: "fixed" | "variable" | "pocket" | "income"
      repeat_kind: "none" | "daily" | "weekly" | "monthly" | "yearly"
      review_status: "pending" | "approved" | "rejected"
      task_priority: "low" | "medium" | "high" | "urgent"
      task_status: "todo" | "in_progress" | "done" | "not_done"
      tx_source: "manual" | "recurring" | "ai" | "shared_sms"
      tx_type: "expense" | "income"
    }
    CompositeTypes: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      category_kind: ["fixed", "variable", "pocket", "income"],
      repeat_kind: ["none", "daily", "weekly", "monthly", "yearly"],
      review_status: ["pending", "approved", "rejected"],
      task_priority: ["low", "medium", "high", "urgent"],
      task_status: ["todo", "in_progress", "done", "not_done"],
      tx_source: ["manual", "recurring", "ai", "shared_sms"],
      tx_type: ["expense", "income"],
    },
  },
} as const
