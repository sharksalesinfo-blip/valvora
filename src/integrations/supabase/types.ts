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
      contact_verifications: {
        Row: {
          contact_user_id: string
          id: string
          owner_id: string
          public_key: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          contact_user_id: string
          id?: string
          owner_id: string
          public_key: string
          verified_at?: string
        }
        Update: {
          contact_user_id?: string
          id?: string
          owner_id?: string
          public_key?: string
          verified_at?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          contact_user_id: string
          created_at: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          contact_user_id: string
          created_at?: string
          owner_id: string
        }
        Update: {
          contact_user_id?: string
          created_at?: string
          owner_id?: string
        }
        Relationships: []
      }
      content_reports: {
        Row: {
          conversation_id: string | null
          created_at: string
          handled_at: string | null
          handled_note: string | null
          id: string
          message_group_id: string | null
          note: string | null
          reason: string
          reported_user_id: string | null
          reporter_id: string | null
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          created_at?: string
          handled_at?: string | null
          handled_note?: string | null
          id?: string
          message_group_id?: string | null
          note?: string | null
          reason: string
          reported_user_id?: string | null
          reporter_id?: string | null
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          handled_at?: string | null
          handled_note?: string | null
          id?: string
          message_group_id?: string | null
          note?: string | null
          reason?: string
          reported_user_id?: string | null
          reporter_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_reports_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_members: {
        Row: {
          conversation_id: string
          joined_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          joined_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string | null
          type: Database["public"]["Enums"]["conversation_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string | null
          type: Database["public"]["Enums"]["conversation_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string | null
          type?: Database["public"]["Enums"]["conversation_type"]
          updated_at?: string
        }
        Relationships: []
      }
      device_links: {
        Row: {
          ciphertext: string
          claimed_at: string | null
          created_at: string
          expires_at: string
          id: string
          nonce: string
          owner_id: string
          sender_public_key: string
        }
        ComputedFields: never
        Insert: {
          ciphertext: string
          claimed_at?: string | null
          created_at?: string
          expires_at?: string
          id: string
          nonce: string
          owner_id: string
          sender_public_key: string
        }
        Update: {
          ciphertext?: string
          claimed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          nonce?: string
          owner_id?: string
          sender_public_key?: string
        }
        Relationships: []
      }
      key_recovery: {
        Row: {
          ciphertext: string
          created_at: string
          kdf_memlimit: number
          kdf_opslimit: number
          kdf_salt: string
          nonce: string
          owner_id: string
          recovery_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ciphertext: string
          created_at?: string
          kdf_memlimit: number
          kdf_opslimit: number
          kdf_salt: string
          nonce: string
          owner_id: string
          recovery_id: string
          updated_at?: string
        }
        Update: {
          ciphertext?: string
          created_at?: string
          kdf_memlimit?: number
          kdf_opslimit?: number
          kdf_salt?: string
          nonce?: string
          owner_id?: string
          recovery_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      message_status: {
        Row: {
          at: string
          conversation_id: string
          group_id: string
          status: Database["public"]["Enums"]["message_status_kind"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          conversation_id: string
          group_id: string
          status: Database["public"]["Enums"]["message_status_kind"]
          user_id: string
        }
        Update: {
          at?: string
          conversation_id?: string
          group_id?: string
          status?: Database["public"]["Enums"]["message_status_kind"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_status_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          attachment_path: string | null
          ciphertext: string
          conversation_id: string
          created_at: string
          group_id: string
          id: string
          nonce: string
          recipient_id: string | null
          reply_to_message_id: string | null
          sender_id: string
          type: Database["public"]["Enums"]["message_type"]
        }
        ComputedFields: never
        Insert: {
          attachment_path?: string | null
          ciphertext: string
          conversation_id: string
          created_at?: string
          group_id?: string
          id?: string
          nonce: string
          recipient_id?: string | null
          reply_to_message_id?: string | null
          sender_id: string
          type?: Database["public"]["Enums"]["message_type"]
        }
        Update: {
          attachment_path?: string | null
          ciphertext?: string
          conversation_id?: string
          created_at?: string
          group_id?: string
          id?: string
          nonce?: string
          recipient_id?: string | null
          reply_to_message_id?: string | null
          sender_id?: string
          type?: Database["public"]["Enums"]["message_type"]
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
            foreignKeyName: "messages_reply_to_message_id_fkey"
            columns: ["reply_to_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          handle: string | null
          id: string
          key_fingerprint: string | null
          public_key: string | null
          read_receipts_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name: string
          handle?: string | null
          id: string
          key_fingerprint?: string | null
          public_key?: string | null
          read_receipts_enabled?: boolean
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          handle?: string | null
          id?: string
          key_fingerprint?: string | null
          public_key?: string | null
          read_receipts_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          subscription: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          subscription: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          subscription?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_invites: {
        Row: {
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          token?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_device_link: {
        Args: { _id: string }
        Returns: {
          ciphertext: string
          nonce: string
          sender_public_key: string
        }[]
      }
    }
    Enums: {
      conversation_type: "direct" | "group"
      message_status_kind: "delivered" | "read"
      message_type: "text" | "image" | "file" | "location"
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
  public: {
    Enums: {
      conversation_type: ["direct", "group"],
      message_status_kind: ["delivered", "read"],
      message_type: ["text", "image", "file", "location"],
    },
  },
} as const
