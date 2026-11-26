// Hand-written to match supabase/migrations/0001_foundation.sql through 0004_shared_rate_limits.sql.
// Regenerate from the database once it is running: npm run db:types

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamp = string;

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; display_name: string | null; avatar_url: string | null; avatar_path: string | null; created_at: Timestamp; updated_at: Timestamp };
        Insert: { id: string; display_name?: string | null; avatar_url?: string | null; avatar_path?: string | null; created_at?: Timestamp; updated_at?: Timestamp };
        Update: { id?: string; display_name?: string | null; avatar_url?: string | null; avatar_path?: string | null; created_at?: Timestamp; updated_at?: Timestamp };
        Relationships: [];
      };
      conversations: {
        Row: { id: string; user_id: string; title: string | null; model: string | null; system_instruction: string | null; archived_at: Timestamp | null; pinned: boolean; workspace_id: string | null; project_id: string | null; created_at: Timestamp; updated_at: Timestamp };
        Insert: { id?: string; user_id?: string; title?: string | null; model?: string | null; system_instruction?: string | null; archived_at?: Timestamp | null; pinned?: boolean; workspace_id?: string | null; project_id?: string | null; created_at?: Timestamp; updated_at?: Timestamp };
        Update: { id?: string; user_id?: string; title?: string | null; model?: string | null; system_instruction?: string | null; archived_at?: Timestamp | null; pinned?: boolean; workspace_id?: string | null; project_id?: string | null; created_at?: Timestamp; updated_at?: Timestamp };
        Relationships: [{ foreignKeyName: "conversations_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "projects"; referencedColumns: ["id"] }];
      };
      messages: {
        Row: { id: string; conversation_id: string; user_id: string; role: "user" | "model" | "system" | "tool"; parts: Json; text_content: string | null; model: string | null; input_tokens: number | null; output_tokens: number | null; status: "done" | "error" | "stopped" | "streaming"; error_json: Json | null; created_at: Timestamp };
        Insert: { id?: string; conversation_id: string; user_id?: string; role: "user" | "model" | "system" | "tool"; parts?: Json; text_content?: string | null; model?: string | null; input_tokens?: number | null; output_tokens?: number | null; status?: "done" | "error" | "stopped" | "streaming"; error_json?: Json | null; created_at?: Timestamp };
        Update: { id?: string; conversation_id?: string; user_id?: string; role?: "user" | "model" | "system" | "tool"; parts?: Json; text_content?: string | null; model?: string | null; input_tokens?: number | null; output_tokens?: number | null; status?: "done" | "error" | "stopped" | "streaming"; error_json?: Json | null; created_at?: Timestamp };
        Relationships: [
          { foreignKeyName: "messages_conversation_id_fkey"; columns: ["conversation_id"]; isOneToOne: false; referencedRelation: "conversations"; referencedColumns: ["id"] },
        ];
      };
      attachments: {
        Row: { id: string; user_id: string; conversation_id: string | null; message_id: string | null; project_id: string | null; storage_path: string; file_name: string; mime_type: string; size_bytes: number; sha256: string | null; gemini_file_uri: string | null; gemini_file_expires_at: Timestamp | null; created_at: Timestamp };
        Insert: { id?: string; user_id?: string; conversation_id?: string | null; message_id?: string | null; project_id?: string | null; storage_path: string; file_name: string; mime_type: string; size_bytes: number; sha256?: string | null; gemini_file_uri?: string | null; gemini_file_expires_at?: Timestamp | null; created_at?: Timestamp };
        Update: { id?: string; user_id?: string; conversation_id?: string | null; message_id?: string | null; project_id?: string | null; storage_path?: string; file_name?: string; mime_type?: string; size_bytes?: number; sha256?: string | null; gemini_file_uri?: string | null; gemini_file_expires_at?: Timestamp | null; created_at?: Timestamp };
        Relationships: [
          { foreignKeyName: "attachments_conversation_id_fkey"; columns: ["conversation_id"]; isOneToOne: false; referencedRelation: "conversations"; referencedColumns: ["id"] },
          { foreignKeyName: "attachments_message_id_fkey"; columns: ["message_id"]; isOneToOne: false; referencedRelation: "messages"; referencedColumns: ["id"] },
          { foreignKeyName: "attachments_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "projects"; referencedColumns: ["id"] },
        ];
      };
      projects: {
        Row: { id: string; user_id: string; name: string; description: string; color: string; created_at: Timestamp; updated_at: Timestamp };
        Insert: { id?: string; user_id?: string; name: string; description?: string; color?: string; created_at?: Timestamp; updated_at?: Timestamp };
        Update: { id?: string; user_id?: string; name?: string; description?: string; color?: string; created_at?: Timestamp; updated_at?: Timestamp };
        Relationships: [];
      };
      project_instructions: {
        Row: { project_id: string; user_id: string; instructions: string; updated_at: Timestamp };
        Insert: { project_id: string; user_id?: string; instructions?: string; updated_at?: Timestamp };
        Update: { project_id?: string; user_id?: string; instructions?: string; updated_at?: Timestamp };
        Relationships: [{ foreignKeyName: "project_instructions_project_id_fkey"; columns: ["project_id"]; isOneToOne: true; referencedRelation: "projects"; referencedColumns: ["id"] }];
      };
      user_preferences: {
        Row: { user_id: string; theme: "light" | "dark" | "system"; default_model: string; custom_instructions: string; language: string; web_search: boolean; save_history: boolean; privacy_preferences: Json; updated_at: Timestamp };
        Insert: { user_id: string; theme?: "light" | "dark" | "system"; default_model?: string; custom_instructions?: string; language?: string; web_search?: boolean; save_history?: boolean; privacy_preferences?: Json; updated_at?: Timestamp };
        Update: { user_id?: string; theme?: "light" | "dark" | "system"; default_model?: string; custom_instructions?: string; language?: string; web_search?: boolean; save_history?: boolean; privacy_preferences?: Json; updated_at?: Timestamp };
        Relationships: [];
      };
      library_items: {
        Row: { id: string; user_id: string; item_key: string; kind: "response" | "code"; title: string; content: string; language: string | null; conversation_id: string | null; created_at: Timestamp };
        Insert: { id?: string; user_id?: string; item_key: string; kind: "response" | "code"; title: string; content: string; language?: string | null; conversation_id?: string | null; created_at?: Timestamp };
        Update: { id?: string; user_id?: string; item_key?: string; kind?: "response" | "code"; title?: string; content?: string; language?: string | null; conversation_id?: string | null; created_at?: Timestamp };
        Relationships: [{ foreignKeyName: "library_items_conversation_id_fkey"; columns: ["conversation_id"]; isOneToOne: false; referencedRelation: "conversations"; referencedColumns: ["id"] }];
      };
      usage_events: {
        Row: { id: number; user_id: string; model: string; input_tokens: number; output_tokens: number; created_at: Timestamp };
        Insert: { id?: number; user_id: string; model: string; input_tokens?: number; output_tokens?: number; created_at?: Timestamp };
        Update: { id?: number; user_id?: string; model?: string; input_tokens?: number; output_tokens?: number; created_at?: Timestamp };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      consume_api_rate_limit: {
        Args: { p_scope: string };
        Returns: { allowed: boolean; remaining: number; reset_at: Timestamp }[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
