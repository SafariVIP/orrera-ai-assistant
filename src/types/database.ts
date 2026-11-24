// Hand-written to match supabase/migrations/0001_foundation.sql.
// Regenerate from the database once it is running: npm run db:types

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamp = string;

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; display_name: string | null; avatar_url: string | null; created_at: Timestamp; updated_at: Timestamp };
        Insert: { id: string; display_name?: string | null; avatar_url?: string | null; created_at?: Timestamp; updated_at?: Timestamp };
        Update: { id?: string; display_name?: string | null; avatar_url?: string | null; created_at?: Timestamp; updated_at?: Timestamp };
        Relationships: [];
      };
      conversations: {
        Row: { id: string; user_id: string; title: string | null; model: string | null; system_instruction: string | null; archived_at: Timestamp | null; created_at: Timestamp; updated_at: Timestamp };
        Insert: { id?: string; user_id?: string; title?: string | null; model?: string | null; system_instruction?: string | null; archived_at?: Timestamp | null; created_at?: Timestamp; updated_at?: Timestamp };
        Update: { id?: string; user_id?: string; title?: string | null; model?: string | null; system_instruction?: string | null; archived_at?: Timestamp | null; created_at?: Timestamp; updated_at?: Timestamp };
        Relationships: [];
      };
      messages: {
        Row: { id: string; conversation_id: string; user_id: string; role: "user" | "model" | "system" | "tool"; parts: Json; text_content: string | null; model: string | null; input_tokens: number | null; output_tokens: number | null; created_at: Timestamp };
        Insert: { id?: string; conversation_id: string; user_id?: string; role: "user" | "model" | "system" | "tool"; parts?: Json; text_content?: string | null; model?: string | null; input_tokens?: number | null; output_tokens?: number | null; created_at?: Timestamp };
        Update: { id?: string; conversation_id?: string; user_id?: string; role?: "user" | "model" | "system" | "tool"; parts?: Json; text_content?: string | null; model?: string | null; input_tokens?: number | null; output_tokens?: number | null; created_at?: Timestamp };
        Relationships: [
          { foreignKeyName: "messages_conversation_id_fkey"; columns: ["conversation_id"]; isOneToOne: false; referencedRelation: "conversations"; referencedColumns: ["id"] },
        ];
      };
      attachments: {
        Row: { id: string; user_id: string; conversation_id: string | null; message_id: string | null; storage_path: string; file_name: string; mime_type: string; size_bytes: number; gemini_file_uri: string | null; gemini_file_expires_at: Timestamp | null; created_at: Timestamp };
        Insert: { id?: string; user_id?: string; conversation_id?: string | null; message_id?: string | null; storage_path: string; file_name: string; mime_type: string; size_bytes: number; gemini_file_uri?: string | null; gemini_file_expires_at?: Timestamp | null; created_at?: Timestamp };
        Update: { id?: string; user_id?: string; conversation_id?: string | null; message_id?: string | null; storage_path?: string; file_name?: string; mime_type?: string; size_bytes?: number; gemini_file_uri?: string | null; gemini_file_expires_at?: Timestamp | null; created_at?: Timestamp };
        Relationships: [];
      };
      usage_events: {
        Row: { id: number; user_id: string; model: string; input_tokens: number; output_tokens: number; created_at: Timestamp };
        Insert: { id?: number; user_id: string; model: string; input_tokens?: number; output_tokens?: number; created_at?: Timestamp };
        Update: { id?: number; user_id?: string; model?: string; input_tokens?: number; output_tokens?: number; created_at?: Timestamp };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
