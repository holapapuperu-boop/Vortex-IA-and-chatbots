// Tipos generados desde el proyecto Supabase (mcp generate_typescript_types).
// Regenerar con: supabase gen types typescript --project-id zcehvbbcbpamxmlhzeqc > src/types/database.ts
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '14.18'
  }
  public: {
    Tables: {
      appointments: {
        Row: {
          conversation_id: string | null
          created_at: string
          customer_contact: string | null
          customer_name: string
          end_at: string | null
          id: string
          organization_id: string
          service: string | null
          source: string
          notes: string | null
          google_event_id: string | null
          google_sync_error: string | null
          start_at: string
          status: string
          updated_at: string
        }
        Insert: {
          conversation_id?: string | null
          created_at?: string
          customer_contact?: string | null
          customer_name: string
          end_at?: string | null
          id?: string
          organization_id: string
          service?: string | null
          source?: string
          notes?: string | null
          google_event_id?: string | null
          google_sync_error?: string | null
          start_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          customer_contact?: string | null
          customer_name?: string
          end_at?: string | null
          id?: string
          organization_id?: string
          service?: string | null
          source?: string
          notes?: string | null
          google_event_id?: string | null
          google_sync_error?: string | null
          start_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'appointments_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'appointments_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
        ]
      }
      assistants: {
        Row: {
          created_at: string
          description: string | null
          id: string
          model: string
          name: string
          organization_id: string
          provider: string
          public_chat: boolean
          quick_replies: string[]
          welcome_message: string | null
          builder_config: Json | null
          status: string
          system_instructions: string | null
          temperature: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          model?: string
          name: string
          organization_id: string
          provider?: string
          public_chat?: boolean
          quick_replies?: string[]
          welcome_message?: string | null
          builder_config?: Json | null
          status?: string
          system_instructions?: string | null
          temperature?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          model?: string
          name?: string
          organization_id?: string
          provider?: string
          public_chat?: boolean
          quick_replies?: string[]
          welcome_message?: string | null
          builder_config?: Json | null
          status?: string
          system_instructions?: string | null
          temperature?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'assistants_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
        ]
      }
      conversations: {
        Row: {
          assigned_to: string | null
          assistant_id: string
          channel: string
          created_at: string
          external_contact: string | null
          handoff_reason: string | null
          id: string
          organization_id: string
          session_token_hash: string | null
          status: string
          updated_at: string
          handoff_notified_at: string | null
          bot_paused: boolean
          unattended_at: string | null
          unattended_reason: string | null
          autoreply_at: string | null
          unattended_notified_at: string | null
        }
        Insert: {
          assigned_to?: string | null
          assistant_id: string
          channel?: string
          created_at?: string
          external_contact?: string | null
          handoff_reason?: string | null
          id?: string
          organization_id: string
          session_token_hash?: string | null
          status?: string
          updated_at?: string
          handoff_notified_at?: string | null
          bot_paused?: boolean
          unattended_at?: string | null
          unattended_reason?: string | null
          autoreply_at?: string | null
          unattended_notified_at?: string | null
        }
        Update: {
          assigned_to?: string | null
          assistant_id?: string
          channel?: string
          created_at?: string
          external_contact?: string | null
          handoff_reason?: string | null
          id?: string
          organization_id?: string
          session_token_hash?: string | null
          status?: string
          updated_at?: string
          handoff_notified_at?: string | null
          bot_paused?: boolean
          unattended_at?: string | null
          unattended_reason?: string | null
          autoreply_at?: string | null
          unattended_notified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'conversations_assigned_to_fkey'
            columns: ['assigned_to']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'conversations_assistant_id_fkey'
            columns: ['assistant_id']
            isOneToOne: false
            referencedRelation: 'assistants'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'conversations_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
        ]
      }
      integrations: {
        Row: {
          configuration: Json | null
          created_at: string
          encrypted_credentials: string | null
          id: string
          integration_type: string
          organization_id: string
          provider: string
          status: string
          updated_at: string
        }
        Insert: {
          configuration?: Json | null
          created_at?: string
          encrypted_credentials?: string | null
          id?: string
          integration_type: string
          organization_id: string
          provider: string
          status?: string
          updated_at?: string
        }
        Update: {
          configuration?: Json | null
          created_at?: string
          encrypted_credentials?: string | null
          id?: string
          integration_type?: string
          organization_id?: string
          provider?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'integrations_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          created_by: string
          email: string
          expires_at: string
          id: string
          organization_id: string
          role: string
          token_hash: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          created_by: string
          email: string
          expires_at: string
          id?: string
          organization_id: string
          role?: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          created_by?: string
          email?: string
          expires_at?: string
          id?: string
          organization_id?: string
          role?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: 'invitations_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'invitations_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
        ]
      }
      catalog_items: {
        Row: {
          assistant_id: string | null
          available: boolean
          category: string | null
          created_at: string
          currency: string
          description: string | null
          extra: Json
          id: string
          image_url: string | null
          name: string
          organization_id: string
          price: number | null
          sku: string | null
          status: string
          updated_at: string
          synonyms: string
          suggested_description: string | null
          review_status: string
          enriched_at: string | null
        }
        Insert: {
          assistant_id?: string | null
          available?: boolean
          category?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          extra?: Json
          id?: string
          image_url?: string | null
          name: string
          organization_id: string
          price?: number | null
          sku?: string | null
          status?: string
          updated_at?: string
          synonyms?: string
          suggested_description?: string | null
          review_status?: string
          enriched_at?: string | null
        }
        Update: {
          assistant_id?: string | null
          available?: boolean
          category?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          extra?: Json
          id?: string
          image_url?: string | null
          name?: string
          organization_id?: string
          price?: number | null
          sku?: string | null
          status?: string
          updated_at?: string
          synonyms?: string
          suggested_description?: string | null
          review_status?: string
          enriched_at?: string | null
        }
        Relationships: []
      }
      channel_connections: {
        Row: { id: string; organization_id: string; assistant_id: string | null; channel: string; provider: string; route_key: string; display_number: string | null; status: string; last_inbound_at: string | null; last_error: string | null; wa_state: string | null; wa_state_at: string | null; wa_attempts: number; wa_next_retry_at: string | null; active_from: string; active_until: string; timezone: string; created_at: string; updated_at: string }
        Insert: { id?: string; organization_id: string; assistant_id?: string | null; channel?: string; provider: string; route_key: string; display_number?: string | null; status?: string; last_inbound_at?: string | null; last_error?: string | null; wa_state?: string | null; wa_state_at?: string | null; wa_attempts?: number; wa_next_retry_at?: string | null; active_from?: string; active_until?: string; timezone?: string; created_at?: string; updated_at?: string }
        Update: { id?: string; organization_id?: string; assistant_id?: string | null; channel?: string; provider?: string; route_key?: string; display_number?: string | null; status?: string; last_inbound_at?: string | null; last_error?: string | null; wa_state?: string | null; wa_state_at?: string | null; wa_attempts?: number; wa_next_retry_at?: string | null; active_from?: string; active_until?: string; timezone?: string; created_at?: string; updated_at?: string }
        Relationships: []
      }
      push_subscriptions: {
        Row: { id: string; organization_id: string; user_id: string; endpoint: string; p256dh: string; auth: string; user_agent: string | null; created_at: string; last_ok_at: string | null }
        Insert: { id?: string; organization_id: string; user_id: string; endpoint: string; p256dh: string; auth: string; user_agent?: string | null; created_at?: string; last_ok_at?: string | null }
        Update: { id?: string; organization_id?: string; user_id?: string; endpoint?: string; p256dh?: string; auth?: string; user_agent?: string | null; created_at?: string; last_ok_at?: string | null }
        Relationships: []
      }
      notification_log: {
        Row: { id: string; organization_id: string; conversation_id: string | null; kind: string; channel: string; status: string; recipients: number; error: string | null; created_at: string }
        Insert: { id?: string; organization_id: string; conversation_id?: string | null; kind: string; channel?: string; status: string; recipients?: number; error?: string | null; created_at?: string }
        Update: { id?: string; organization_id?: string; conversation_id?: string | null; kind?: string; channel?: string; status?: string; recipients?: number; error?: string | null; created_at?: string }
        Relationships: []
      }
      industry_synonyms: {
        Row: { id: string; industry: string; term: string; synonyms: string; created_at: string; updated_at: string }
        Insert: { id?: string; industry: string; term: string; synonyms: string; created_at?: string; updated_at?: string }
        Update: { id?: string; industry?: string; term?: string; synonyms?: string; created_at?: string; updated_at?: string }
        Relationships: []
      }
      knowledge_documents: {
        Row: {
          assistant_id: string | null
          char_count: number
          created_at: string
          created_by: string | null
          error: string | null
          file_name: string | null
          id: string
          mime_type: string | null
          organization_id: string
          source_type: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          assistant_id?: string | null
          char_count?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          file_name?: string | null
          id?: string
          mime_type?: string | null
          organization_id: string
          source_type: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assistant_id?: string | null
          char_count?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          file_name?: string | null
          id?: string
          mime_type?: string | null
          organization_id?: string
          source_type?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      knowledge_chunks: {
        Row: {
          assistant_id: string | null
          chunk_index: number
          content: string
          created_at: string
          document_id: string
          id: string
          organization_id: string
        }
        Insert: {
          assistant_id?: string | null
          chunk_index: number
          content: string
          created_at?: string
          document_id: string
          id?: string
          organization_id: string
        }
        Update: {
          assistant_id?: string | null
          chunk_index?: number
          content?: string
          created_at?: string
          document_id?: string
          id?: string
          organization_id?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          assistant_id: string | null
          contacted_at: string | null
          contacted_by: string | null
          conversation_id: string
          created_at: string
          email: string | null
          id: string
          name: string | null
          note: string | null
          organization_id: string
          phone: string | null
          reason: string
          status: string
          updated_at: string
          notified_at: string | null
        }
        Insert: {
          assistant_id?: string | null
          contacted_at?: string | null
          contacted_by?: string | null
          conversation_id: string
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          note?: string | null
          organization_id: string
          phone?: string | null
          reason?: string
          status?: string
          updated_at?: string
          notified_at?: string | null
        }
        Update: {
          assistant_id?: string | null
          contacted_at?: string | null
          contacted_by?: string | null
          conversation_id?: string
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          note?: string | null
          organization_id?: string
          phone?: string | null
          reason?: string
          status?: string
          updated_at?: string
          notified_at?: string | null
        }
        Relationships: []
      }
      unanswered_questions: {
        Row: {
          assistant_id: string | null
          conversation_id: string
          created_at: string
          id: string
          organization_id: string
          question: string
          reason: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        Insert: {
          assistant_id?: string | null
          conversation_id: string
          created_at?: string
          id?: string
          organization_id: string
          question: string
          reason?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          assistant_id?: string | null
          conversation_id?: string
          created_at?: string
          id?: string
          organization_id?: string
          question?: string
          reason?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: []
      }
      knowledge_entries: {
        Row: {
          assistant_id: string | null
          category: string | null
          content: string
          created_at: string
          id: string
          organization_id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          assistant_id?: string | null
          category?: string | null
          content: string
          created_at?: string
          id?: string
          organization_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assistant_id?: string | null
          category?: string | null
          content?: string
          created_at?: string
          id?: string
          organization_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'knowledge_entries_assistant_id_fkey'
            columns: ['assistant_id']
            isOneToOne: false
            referencedRelation: 'assistants'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'knowledge_entries_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
        ]
      }
      messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: Json | null
          organization_id: string
          sender_type: string
          external_id: string | null
        }
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: Json | null
          organization_id: string
          sender_type: string
          external_id?: string | null
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          organization_id?: string
          sender_type?: string
          external_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'messages_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'messages_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: string
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role?: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'organization_members_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'organization_members_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      organizations: {
        Row: {
          address: string | null
          business_type: string | null
          contact_email: string | null
          created_at: string
          currency: string
          description: string | null
          id: string
          name: string
          phone: string | null
          slug: string
          status: string
          timezone: string
          updated_at: string
          notify_leads: boolean
          after_hours_reply_enabled: boolean
          after_hours_reply: string | null
          whatsapp_provider: string
          booking_settings: Json | null
          google_calendar_id: string | null
        }
        Insert: {
          address?: string | null
          business_type?: string | null
          contact_email?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          name: string
          phone?: string | null
          slug: string
          status?: string
          timezone?: string
          updated_at?: string
          notify_leads?: boolean
          after_hours_reply_enabled?: boolean
          after_hours_reply?: string | null
          whatsapp_provider?: string
          booking_settings?: Json | null
          google_calendar_id?: string | null
        }
        Update: {
          address?: string | null
          business_type?: string | null
          contact_email?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          name?: string
          phone?: string | null
          slug?: string
          status?: string
          timezone?: string
          updated_at?: string
          notify_leads?: boolean
          after_hours_reply_enabled?: boolean
          after_hours_reply?: string | null
          whatsapp_provider?: string
          booking_settings?: Json | null
          google_calendar_id?: string | null
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          organization_id: string
          paid_at: string | null
          provider: string
          provider_payment_id: string | null
          status: string
          subscription_id: string | null
          method: string
          reference: string | null
          notes: string | null
          recorded_by: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          organization_id: string
          paid_at?: string | null
          provider: string
          provider_payment_id?: string | null
          status?: string
          subscription_id?: string | null
          method?: string
          reference?: string | null
          notes?: string | null
          recorded_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          organization_id?: string
          paid_at?: string | null
          provider?: string
          provider_payment_id?: string | null
          status?: string
          subscription_id?: string | null
          method?: string
          reference?: string | null
          notes?: string | null
          recorded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'payments_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'payments_subscription_id_fkey'
            columns: ['subscription_id']
            isOneToOne: false
            referencedRelation: 'subscriptions'
            referencedColumns: ['id']
          },
        ]
      }
      plans: {
        Row: {
          assistant_limit: number
          currency: string
          description: string | null
          features: Json
          id: string
          message_limit: number
          monthly_price: number
          name: string
          setup_price: number
          status: string
          tier: string | null
        }
        Insert: {
          assistant_limit?: number
          currency?: string
          description?: string | null
          features?: Json
          id?: string
          message_limit?: number
          monthly_price: number
          name: string
          setup_price?: number
          status?: string
          tier?: string | null
        }
        Update: {
          assistant_limit?: number
          currency?: string
          description?: string | null
          features?: Json
          id?: string
          message_limit?: number
          monthly_price?: number
          name?: string
          setup_price?: number
          status?: string
          tier?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          platform_role: string
          theme_preference: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          platform_role?: string
          theme_preference?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          platform_role?: string
          theme_preference?: string
          updated_at?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          organization_id: string
          payment_provider: string | null
          plan_id: string
          payment_link_url: string | null
          provider_customer_id: string | null
          provider_subscription_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          organization_id: string
          payment_provider?: string | null
          plan_id: string
          payment_link_url?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          organization_id?: string
          payment_provider?: string | null
          plan_id?: string
          payment_link_url?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'subscriptions_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'subscriptions_plan_id_fkey'
            columns: ['plan_id']
            isOneToOne: false
            referencedRelation: 'plans'
            referencedColumns: ['id']
          },
        ]
      }
      whatsapp_inbox: {
        Row: { id: string; organization_id: string; wa_message_id: string; remote_jid: string; phone: string | null; push_name: string | null; wa_timestamp: number; items: Json; status: string; turn_id: string | null; outside_hours: boolean; attempts: number; next_attempt_at: string; locked_until: string | null; last_error: string | null; created_at: string; updated_at: string }
        Insert: { id?: string; organization_id: string; wa_message_id: string; remote_jid: string; phone?: string | null; push_name?: string | null; wa_timestamp: number; items?: Json; status?: string; turn_id?: string | null; outside_hours?: boolean; attempts?: number; next_attempt_at?: string; locked_until?: string | null; last_error?: string | null; created_at?: string; updated_at?: string }
        Update: { id?: string; organization_id?: string; wa_message_id?: string; remote_jid?: string; phone?: string | null; push_name?: string | null; wa_timestamp?: number; items?: Json; status?: string; turn_id?: string | null; outside_hours?: boolean; attempts?: number; next_attempt_at?: string; locked_until?: string | null; last_error?: string | null; created_at?: string; updated_at?: string }
        Relationships: []
      }
      whatsapp_outbox: {
        Row: { id: string; organization_id: string; idempotency_key: string; remote_jid: string; text: string; status: string; attempts: number; last_error: string | null; created_at: string; updated_at: string; sent_at: string | null }
        Insert: { id?: string; organization_id: string; idempotency_key: string; remote_jid: string; text: string; status?: string; attempts?: number; last_error?: string | null; created_at?: string; updated_at?: string; sent_at?: string | null }
        Update: { id?: string; organization_id?: string; idempotency_key?: string; remote_jid?: string; text?: string; status?: string; attempts?: number; last_error?: string | null; created_at?: string; updated_at?: string; sent_at?: string | null }
        Relationships: []
      }
      whatsapp_sessions: {
        Row: { organization_id: string; key: string; value: string; updated_at: string }
        Insert: { organization_id: string; key: string; value: string; updated_at?: string }
        Update: { organization_id?: string; key?: string; value?: string; updated_at?: string }
        Relationships: []
      }
      usage_records: {
        Row: {
          assistant_id: string | null
          created_at: string
          id: string
          input_tokens: number
          model: string
          organization_id: string
          output_tokens: number
          provider: string
          total_cost: number
          usage_type: string
        }
        Insert: {
          assistant_id?: string | null
          created_at?: string
          id?: string
          input_tokens?: number
          model: string
          organization_id: string
          output_tokens?: number
          provider: string
          total_cost?: number
          usage_type?: string
        }
        Update: {
          assistant_id?: string | null
          created_at?: string
          id?: string
          input_tokens?: number
          model?: string
          organization_id?: string
          output_tokens?: number
          provider?: string
          total_cost?: number
          usage_type?: string
        }
        Relationships: [
          {
            foreignKeyName: 'usage_records_assistant_id_fkey'
            columns: ['assistant_id']
            isOneToOne: false
            referencedRelation: 'assistants'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'usage_records_organization_id_fkey'
            columns: ['organization_id']
            isOneToOne: false
            referencedRelation: 'organizations'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      org_daily_activity: {
        Args: { p_org: string; p_days?: number }
        Returns: { day: string; conversations: number; replies: number; appointments: number }[]
      }
      vx_book_appointment: {
        Args: { p_org: string; p_conversation: string | null; p_name: string | null; p_contact: string | null; p_service: string | null; p_start: string; p_end: string; p_capacity: number; p_status: string }
        Returns: { result: string; appointment_id: string | null }[]
      }
      vx_upsert_catalog_items: {
        Args: { p_organization_id: string; p_assistant_id: string | null; p_items: Json; p_replace?: boolean }
        Returns: { inserted: number; updated: number; archived: number }[]
      }
      search_catalog_items: {
        Args: { p_organization_id: string; p_assistant_id: string; p_question: string; p_limit?: number }
        Returns: {
          item_id: string; sku: string | null; name: string; description: string | null; category: string | null
          price: number | null; currency: string; available: boolean; image_url: string | null; rank: number
        }[]
      }
      search_knowledge_chunks: {
        Args: { p_organization_id: string; p_assistant_id: string; p_question: string; p_limit?: number }
        Returns: { chunk_id: string; document_id: string; title: string; content: string; rank: number }[]
      }
      platform_daily_activity: {
        Args: { p_days?: number }
        Returns: { day: string; conversations: number; replies: number }[]
      }
      platform_org_usage: {
        Args: { p_since: string }
        Returns: { organization_id: string; replies: number; conversations: number }[]
      }
      platform_revenue_by_month: {
        Args: { p_months?: number }
        Returns: { month: string; amount: number }[]
      }
      register_payment_atomic: {
        Args: {
          p_subscription_id: string
          p_provider: string
          p_provider_payment_id: string | null
          p_amount: number
          p_method: string
          p_paid_at: string
          p_reference?: string | null
          p_notes?: string | null
          p_recorded_by?: string | null
        }
        Returns: { status: string; payment_id: string | null; period_end: string | null }[]
      }
      reserve_ai_quota: {
        Args: {
          p_org_id: string
          p_assistant_id: string
          p_provider: string
          p_model: string
          p_usage_type?: string
        }
        Returns: { allowed: boolean; used: number; limit_val: number; reason: string | null; usage_id: string | null }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
