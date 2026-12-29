export type Json
  = | string
    | number
    | boolean
    | null
    | { [key: string]: Json | undefined }
    | Json[]

export interface Database {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '12.2.3 (519615d)'
  }
  public: {
    Tables: {
      ai_agent_log: {
        Row: {
          admin_id: string | null
          at: string
          cost_usd: number
          details: Json | null
          id: number
          input_tokens: number
          model: string | null
          output_tokens: number
          status: string
          summary: string
          task: string
        }
        Insert: {
          admin_id?: string | null
          at?: string
          cost_usd?: number
          details?: Json | null
          id?: never
          input_tokens?: number
          model?: string | null
          output_tokens?: number
          status: string
          summary: string
          task: string
        }
        Update: {
          admin_id?: string | null
          at?: string
          cost_usd?: number
          details?: Json | null
          id?: never
          input_tokens?: number
          model?: string | null
          output_tokens?: number
          status?: string
          summary?: string
          task?: string
        }
        Relationships: []
      }
      ai_agent_drafts: {
        Row: {
          after: Json
          before: Json
          category_id: string | null
          cost_usd: number
          created_at: string
          decided_at: string | null
          decided_by: string | null
          expires_at: string
          id: number
          impressions: number
          input_tokens: number
          model: string
          output_tokens: number
          page: string
          page_kind: string
          position: number
          product_id: string | null
          queries: Json
          search_volume: number | null
          status: string
          warnings: Json
        }
        Insert: {
          after: Json
          before: Json
          category_id?: string | null
          cost_usd?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          id?: never
          impressions: number
          input_tokens?: number
          model: string
          output_tokens?: number
          page: string
          page_kind: string
          position: number
          product_id?: string | null
          queries?: Json
          search_volume?: number | null
          status?: string
          warnings?: Json
        }
        Update: {
          after?: Json
          before?: Json
          category_id?: string | null
          cost_usd?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          id?: never
          impressions?: number
          input_tokens?: number
          model?: string
          output_tokens?: number
          page?: string
          page_kind?: string
          position?: number
          product_id?: string | null
          queries?: Json
          search_volume?: number | null
          status?: string
          warnings?: Json
        }
        Relationships: [
          {
            foreignKeyName: 'ai_agent_drafts_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'ai_agent_drafts_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      ai_gold_examples: {
        Row: {
          body_text: string | null
          created_at: string
          created_by: string | null
          entity_name: string
          entity_type: string
          id: string
          is_active: boolean
          meta_description: string | null
          meta_title: string | null
          notes: string | null
          source_draft_id: number | null
        }
        Insert: {
          body_text?: string | null
          created_at?: string
          created_by?: string | null
          entity_name: string
          entity_type: string
          id?: string
          is_active?: boolean
          meta_description?: string | null
          meta_title?: string | null
          notes?: string | null
          source_draft_id?: number | null
        }
        Update: {
          body_text?: string | null
          created_at?: string
          created_by?: string | null
          entity_name?: string
          entity_type?: string
          id?: string
          is_active?: boolean
          meta_description?: string | null
          meta_title?: string | null
          notes?: string | null
          source_draft_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'ai_gold_examples_source_draft_id_fkey'
            columns: ['source_draft_id']
            isOneToOne: true
            referencedRelation: 'ai_agent_drafts'
            referencedColumns: ['id']
          },
        ]
      }
      ai_knowledge_checks: {
        Row: {
          checked_at: string
          checked_by: string
          phrase: string
          reason: string | null
          verdict: string
        }
        Insert: {
          checked_at?: string
          checked_by: string
          phrase: string
          reason?: string | null
          verdict: string
        }
        Update: {
          checked_at?: string
          checked_by?: string
          phrase?: string
          reason?: string | null
          verdict?: string
        }
        Relationships: []
      }
      ai_knowledge_phrases: {
        Row: {
          brand_id: string | null
          category_id: string | null
          clicks: number
          first_seen: string
          id: number
          impressions: number
          last_seen: string
          page: string
          page_kind: string
          phrase: string
          position: number | null
          product_id: string | null
          refresh_id: number
          source: string
        }
        Insert: {
          brand_id?: string | null
          category_id?: string | null
          clicks: number
          first_seen?: string
          id?: never
          impressions: number
          last_seen?: string
          page: string
          page_kind: string
          phrase: string
          position?: number | null
          product_id?: string | null
          refresh_id: number
          source: string
        }
        Update: {
          brand_id?: string | null
          category_id?: string | null
          clicks?: number
          first_seen?: string
          id?: never
          impressions?: number
          last_seen?: string
          page?: string
          page_kind?: string
          phrase?: string
          position?: number | null
          product_id?: string | null
          refresh_id?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: 'ai_knowledge_phrases_brand_id_fkey'
            columns: ['brand_id']
            isOneToOne: false
            referencedRelation: 'brands'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'ai_knowledge_phrases_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'ai_knowledge_phrases_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'ai_knowledge_phrases_refresh_id_fkey'
            columns: ['refresh_id']
            isOneToOne: false
            referencedRelation: 'ai_knowledge_refreshes'
            referencedColumns: ['id']
          },
        ]
      }
      ai_knowledge_refreshes: {
        Row: {
          created_at: string
          id: number
          new_phrases: number
          pages: number
          phrases: number
          requested_by: string | null
          source: string
          window_end: string
          window_start: string
        }
        Insert: {
          created_at?: string
          id?: never
          new_phrases?: number
          pages?: number
          phrases?: number
          requested_by?: string | null
          source: string
          window_end: string
          window_start: string
        }
        Update: {
          created_at?: string
          id?: never
          new_phrases?: number
          pages?: number
          phrases?: number
          requested_by?: string | null
          source?: string
          window_end?: string
          window_start?: string
        }
        Relationships: []
      }
      ai_knowledge_rules: {
        Row: {
          created_at: string
          created_by: string | null
          id: number
          kind: string
          reason: string | null
          source: string
          text: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: never
          kind: string
          reason?: string | null
          source?: string
          text: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: never
          kind?: string
          reason?: string | null
          source?: string
          text?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_usage_daily: {
        Row: {
          day: string
          input_tokens: number
          model: string
          output_tokens: number
          posts: number
        }
        Insert: {
          day: string
          input_tokens?: number
          model: string
          output_tokens?: number
          posts?: number
        }
        Update: {
          day?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          posts?: number
        }
        Relationships: []
      }
      attribute_options: {
        Row: {
          attribute_id: number
          id: number
          meta: Json | null
          value: string
        }
        Insert: {
          attribute_id: number
          id?: number
          meta?: Json | null
          value: string
        }
        Update: {
          attribute_id?: number
          id?: number
          meta?: Json | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: 'attribute_options_attribute_id_fkey'
            columns: ['attribute_id']
            isOneToOne: false
            referencedRelation: 'attributes'
            referencedColumns: ['id']
          },
        ]
      }
      attributes: {
        Row: {
          display_type: string
          id: number
          name: string
          slug: string
          unit: string | null
        }
        Insert: {
          display_type?: string
          id?: number
          name: string
          slug: string
          unit?: string | null
        }
        Update: {
          display_type?: string
          id?: number
          name?: string
          slug?: string
          unit?: string | null
        }
        Relationships: []
      }
      banners: {
        Row: {
          about: string
          alt_text: string | null
          blur_data_url: string | null
          blur_placeholder: string | null
          brand_id: string | null
          category_id: string | null
          created_at: string
          cta_link: string | null
          description: string | null
          design: Json | null
          display_order: number
          id: string
          image_url: string | null
          is_active: boolean
          meta_description: string | null
          meta_keywords: string[] | null
          meta_title: string | null
          placement: string
          product_id: string | null
          seo_description: string | null
          seo_keywords: string[] | null
          seo_title: string | null
          title: string
          updated_at: string
        }
        Insert: {
          about?: string
          alt_text?: string | null
          blur_data_url?: string | null
          blur_placeholder?: string | null
          brand_id?: string | null
          category_id?: string | null
          created_at?: string
          cta_link?: string | null
          description?: string | null
          design?: Json | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_active?: boolean
          meta_description?: string | null
          meta_keywords?: string[] | null
          meta_title?: string | null
          placement?: string
          product_id?: string | null
          seo_description?: string | null
          seo_keywords?: string[] | null
          seo_title?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          about?: string
          alt_text?: string | null
          blur_data_url?: string | null
          blur_placeholder?: string | null
          brand_id?: string | null
          category_id?: string | null
          created_at?: string
          cta_link?: string | null
          description?: string | null
          design?: Json | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_active?: boolean
          meta_description?: string | null
          meta_keywords?: string[] | null
          meta_title?: string | null
          placement?: string
          product_id?: string | null
          seo_description?: string | null
          seo_keywords?: string[] | null
          seo_title?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'banners_brand_id_fkey'
            columns: ['brand_id']
            isOneToOne: false
            referencedRelation: 'brands'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'banners_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'banners_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      bonus_activation_skipped: {
        Row: {
          bonuses_amount: number | null
          created_at: string | null
          id: string
          order_id: string | null
          pending_balance: number | null
          reason: string
          user_id: string | null
        }
        Insert: {
          bonuses_amount?: number | null
          created_at?: string | null
          id?: string
          order_id?: string | null
          pending_balance?: number | null
          reason: string
          user_id?: string | null
        }
        Update: {
          bonuses_amount?: number | null
          created_at?: string | null
          id?: string
          order_id?: string | null
          pending_balance?: number | null
          reason?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'bonus_activation_skipped_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
        ]
      }
      bonus_transactions: {
        Row: {
          activation_date: string | null
          amount: number
          balance_after: number
          created_at: string
          description: string | null
          expires_at: string | null
          id: string
          metadata: Json | null
          offline_customer_id: string | null
          order_id: string | null
          pending_balance_after: number
          profile_id: string | null
          status: string | null
          transaction_type: string
          user_id: string | null
        }
        Insert: {
          activation_date?: string | null
          amount: number
          balance_after?: number
          created_at?: string
          description?: string | null
          expires_at?: string | null
          id?: string
          metadata?: Json | null
          offline_customer_id?: string | null
          order_id?: string | null
          pending_balance_after?: number
          profile_id?: string | null
          status?: string | null
          transaction_type: string
          user_id?: string | null
        }
        Update: {
          activation_date?: string | null
          amount?: number
          balance_after?: number
          created_at?: string
          description?: string | null
          expires_at?: string | null
          id?: string
          metadata?: Json | null
          offline_customer_id?: string | null
          order_id?: string | null
          pending_balance_after?: number
          profile_id?: string | null
          status?: string | null
          transaction_type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'bonus_transactions_offline_customer_id_fkey'
            columns: ['offline_customer_id']
            isOneToOne: false
            referencedRelation: 'offline_customers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'bonus_transactions_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'bonus_transactions_profile_id_fkey'
            columns: ['profile_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'bonus_transactions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      brand_questions: {
        Row: {
          answer_text: string | null
          answered_at: string | null
          brand_id: string
          created_at: string
          id: string
          is_auto_generated: boolean | null
          priority_order: number | null
          question_text: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          answer_text?: string | null
          answered_at?: string | null
          brand_id: string
          created_at?: string
          id?: string
          is_auto_generated?: boolean | null
          priority_order?: number | null
          question_text: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          answer_text?: string | null
          answered_at?: string | null
          brand_id?: string
          created_at?: string
          id?: string
          is_auto_generated?: boolean | null
          priority_order?: number | null
          question_text?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'brand_questions_brand_id_fkey'
            columns: ['brand_id']
            isOneToOne: false
            referencedRelation: 'brands'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'brand_questions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      brands: {
        Row: {
          blur_data_url: string | null
          blur_placeholder: string | null
          canonical_url: string | null
          created_at: string
          description: string | null
          id: string
          is_custom_page: boolean
          logo_url: string | null
          meta_description: string | null
          meta_keywords: string[] | null
          meta_title: string | null
          name: string
          og_description: string | null
          og_image: string | null
          og_title: string | null
          page_layout: Json | null
          seo_description: string | null
          seo_h1: string | null
          seo_keywords: string[] | null
          seo_text: string | null
          seo_title: string | null
          slug: string
          updated_at: string
        }
        Insert: {
          blur_data_url?: string | null
          blur_placeholder?: string | null
          canonical_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_custom_page?: boolean
          logo_url?: string | null
          meta_description?: string | null
          meta_keywords?: string[] | null
          meta_title?: string | null
          name: string
          og_description?: string | null
          og_image?: string | null
          og_title?: string | null
          page_layout?: Json | null
          seo_description?: string | null
          seo_h1?: string | null
          seo_keywords?: string[] | null
          seo_text?: string | null
          seo_title?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          blur_data_url?: string | null
          blur_placeholder?: string | null
          canonical_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_custom_page?: boolean
          logo_url?: string | null
          meta_description?: string | null
          meta_keywords?: string[] | null
          meta_title?: string | null
          name?: string
          og_description?: string | null
          og_image?: string | null
          og_title?: string | null
          page_layout?: Json | null
          seo_description?: string | null
          seo_h1?: string | null
          seo_keywords?: string[] | null
          seo_text?: string | null
          seo_title?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          allowed_brand_ids: string[] | null
          allowed_product_line_ids: string[] | null
          blur_data_url: string | null
          blur_placeholder: string | null
          canonical_url: string | null
          created_at: string
          description: string | null
          display_in_menu: boolean
          display_order: number
          featured_order: number | null
          href: string
          icon_name: string | null
          id: string
          image_url: string | null
          is_featured: boolean
          is_root_category: boolean
          meta_description: string | null
          meta_keywords: string | null
          meta_title: string | null
          name: string
          og_description: string | null
          og_image: string | null
          og_title: string | null
          parent_id: string | null
          seo_description: string | null
          seo_h1: string | null
          seo_keywords: string[] | null
          seo_text: string | null
          seo_title: string | null
          slug: string
          updated_at: string
        }
        Insert: {
          allowed_brand_ids?: string[] | null
          allowed_product_line_ids?: string[] | null
          blur_data_url?: string | null
          blur_placeholder?: string | null
          canonical_url?: string | null
          created_at?: string
          description?: string | null
          display_in_menu?: boolean
          display_order?: number
          featured_order?: number | null
          href: string
          icon_name?: string | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_root_category?: boolean
          meta_description?: string | null
          meta_keywords?: string | null
          meta_title?: string | null
          name: string
          og_description?: string | null
          og_image?: string | null
          og_title?: string | null
          parent_id?: string | null
          seo_description?: string | null
          seo_h1?: string | null
          seo_keywords?: string[] | null
          seo_text?: string | null
          seo_title?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          allowed_brand_ids?: string[] | null
          allowed_product_line_ids?: string[] | null
          blur_data_url?: string | null
          blur_placeholder?: string | null
          canonical_url?: string | null
          created_at?: string
          description?: string | null
          display_in_menu?: boolean
          display_order?: number
          featured_order?: number | null
          href?: string
          icon_name?: string | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_root_category?: boolean
          meta_description?: string | null
          meta_keywords?: string | null
          meta_title?: string | null
          name?: string
          og_description?: string | null
          og_image?: string | null
          og_title?: string | null
          parent_id?: string | null
          seo_description?: string | null
          seo_h1?: string | null
          seo_keywords?: string[] | null
          seo_text?: string | null
          seo_title?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'categories_parent_id_fkey'
            columns: ['parent_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
        ]
      }
      category_attributes: {
        Row: {
          attribute_id: number
          category_id: string
        }
        Insert: {
          attribute_id: number
          category_id: string
        }
        Update: {
          attribute_id?: number
          category_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'category_attributes_attribute_id_fkey'
            columns: ['attribute_id']
            isOneToOne: false
            referencedRelation: 'attributes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'category_attributes_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
        ]
      }
      category_brand_questions: {
        Row: {
          answer_text: string
          brand_id: string
          category_id: string
          created_at: string
          id: string
          is_auto_generated: boolean | null
          question_text: string
          updated_at: string
        }
        Insert: {
          answer_text: string
          brand_id: string
          category_id: string
          created_at?: string
          id?: string
          is_auto_generated?: boolean | null
          question_text: string
          updated_at?: string
        }
        Update: {
          answer_text?: string
          brand_id?: string
          category_id?: string
          created_at?: string
          id?: string
          is_auto_generated?: boolean | null
          question_text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'category_brand_questions_brand_id_fkey'
            columns: ['brand_id']
            isOneToOne: false
            referencedRelation: 'brands'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'category_brand_questions_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
        ]
      }
      category_brand_seo: {
        Row: {
          brand_id: string
          category_id: string
          created_at: string | null
          id: string
          seo_description: string | null
          seo_h1: string | null
          seo_text: string | null
          seo_title: string | null
          updated_at: string | null
        }
        Insert: {
          brand_id: string
          category_id: string
          created_at?: string | null
          id?: string
          seo_description?: string | null
          seo_h1?: string | null
          seo_text?: string | null
          seo_title?: string | null
          updated_at?: string | null
        }
        Update: {
          brand_id?: string
          category_id?: string
          created_at?: string | null
          id?: string
          seo_description?: string | null
          seo_h1?: string | null
          seo_text?: string | null
          seo_title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'category_brand_seo_brand_id_fkey'
            columns: ['brand_id']
            isOneToOne: false
            referencedRelation: 'brands'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'category_brand_seo_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
        ]
      }
      category_questions: {
        Row: {
          answer_text: string | null
          answered_at: string | null
          category_id: string
          created_at: string
          id: string
          is_auto_generated: boolean | null
          priority_order: number | null
          question_text: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          answer_text?: string | null
          answered_at?: string | null
          category_id: string
          created_at?: string
          id?: string
          is_auto_generated?: boolean | null
          priority_order?: number | null
          question_text: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          answer_text?: string | null
          answered_at?: string | null
          category_id?: string
          created_at?: string
          id?: string
          is_auto_generated?: boolean | null
          priority_order?: number | null
          question_text?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'category_questions_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'category_questions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      children: {
        Row: {
          birth_date: string
          created_at: string
          gender: string
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          birth_date: string
          created_at?: string
          gender: string
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          birth_date?: string
          created_at?: string
          gender?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      countries: {
        Row: {
          code: string | null
          id: number
          name: string
        }
        Insert: {
          code?: string | null
          id?: number
          name: string
        }
        Update: {
          code?: string | null
          id?: number
          name?: string
        }
        Relationships: []
      }
      country_questions: {
        Row: {
          answer_text: string | null
          answered_at: string | null
          country_id: number
          created_at: string | null
          id: string
          is_auto_generated: boolean | null
          question_text: string
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          answer_text?: string | null
          answered_at?: string | null
          country_id: number
          created_at?: string | null
          id?: string
          is_auto_generated?: boolean | null
          question_text: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          answer_text?: string | null
          answered_at?: string | null
          country_id?: number
          created_at?: string | null
          id?: string
          is_auto_generated?: boolean | null
          question_text?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'country_questions_country_id_fkey'
            columns: ['country_id']
            isOneToOne: false
            referencedRelation: 'countries'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'country_questions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      guest_checkout_items: {
        Row: {
          checkout_id: string
          created_at: string | null
          id: string
          price_per_item: number
          product_id: string
          quantity: number
        }
        Insert: {
          checkout_id: string
          created_at?: string | null
          id?: string
          price_per_item: number
          product_id: string
          quantity: number
        }
        Update: {
          checkout_id?: string
          created_at?: string | null
          id?: string
          price_per_item?: number
          product_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: 'guest_checkout_items_checkout_id_fkey'
            columns: ['checkout_id']
            isOneToOne: false
            referencedRelation: 'guest_checkouts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'guest_checkout_items_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      guest_checkouts: {
        Row: {
          assigned_admin_name: string | null
          assigned_admin_username: string | null
          assigned_at: string | null
          cancelled_by: string | null
          comment: string | null
          created_at: string
          delivery_address: Json | null
          delivery_cost: number | null
          delivery_method: string
          expires_at: string | null
          final_amount: number
          guest_email: string
          guest_name: string
          guest_phone: string
          id: string
          payment_method: string | null
          processed_at: string | null
          source: string | null
          status: string
          telegram_message_id: string | null
          total_amount: number
          updated_at: string
        }
        Insert: {
          assigned_admin_name?: string | null
          assigned_admin_username?: string | null
          assigned_at?: string | null
          cancelled_by?: string | null
          comment?: string | null
          created_at?: string
          delivery_address?: Json | null
          delivery_cost?: number | null
          delivery_method: string
          expires_at?: string | null
          final_amount: number
          guest_email: string
          guest_name: string
          guest_phone: string
          id?: string
          payment_method?: string | null
          processed_at?: string | null
          source?: string | null
          status?: string
          telegram_message_id?: string | null
          total_amount: number
          updated_at?: string
        }
        Update: {
          assigned_admin_name?: string | null
          assigned_admin_username?: string | null
          assigned_at?: string | null
          cancelled_by?: string | null
          comment?: string | null
          created_at?: string
          delivery_address?: Json | null
          delivery_cost?: number | null
          delivery_method?: string
          expires_at?: string | null
          final_amount?: number
          guest_email?: string
          guest_name?: string
          guest_phone?: string
          id?: string
          payment_method?: string | null
          processed_at?: string | null
          source?: string | null
          status?: string
          telegram_message_id?: string | null
          total_amount?: number
          updated_at?: string
        }
        Relationships: []
      }
      kaspi_snapshots: {
        Row: {
          created_by: string | null
          id: number
          kaspi_url: string | null
          offer_id: string | null
          offer_item: number | null
          price: number | null
          rating: number | null
          reviews: number | null
          sellers: number | null
          source: string
          taken_at: string
          title: string
          topic_id: string | null
        }
        Insert: {
          id?: never
          created_by?: string | null
          kaspi_url?: string | null
          offer_id?: string | null
          offer_item?: number | null
          price?: number | null
          rating?: number | null
          reviews?: number | null
          sellers?: number | null
          source: string
          taken_at?: string
          title?: string
          topic_id?: string | null
        }
        Update: {
          id?: never
          created_by?: string | null
          kaspi_url?: string | null
          offer_id?: string | null
          offer_item?: number | null
          price?: number | null
          rating?: number | null
          reviews?: number | null
          sellers?: number | null
          source?: string
          taken_at?: string
          title?: string
          topic_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'kaspi_snapshots_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'kaspi_snapshots_offer_id_fkey'
            columns: ['offer_id']
            isOneToOne: false
            referencedRelation: 'supplier_offers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'kaspi_snapshots_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'market_demand_topics'
            referencedColumns: ['id']
          },
        ]
      }
      magic_links: {
        Row: {
          created_at: string | null
          expires_at: string
          id: string
          redirect_path: string
          token: string
          used_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          expires_at?: string
          id?: string
          redirect_path?: string
          token: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          expires_at?: string
          id?: string
          redirect_path?: string
          token?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      market_demand_candidates: {
        Row: {
          first_seen: string
          keyword: string
          last_seen: string
          search_volume: number
          status: string
          trend_pct: number | null
        }
        Insert: {
          first_seen?: string
          keyword: string
          last_seen?: string
          search_volume: number
          status?: string
          trend_pct?: number | null
        }
        Update: {
          first_seen?: string
          keyword?: string
          last_seen?: string
          search_volume?: number
          status?: string
          trend_pct?: number | null
        }
        Relationships: []
      }
      market_demand_keywords: {
        Row: {
          competition_index: number | null
          cpc: number | null
          keyword: string
          search_volume: number | null
          updated_at: string
        }
        Insert: {
          competition_index?: number | null
          cpc?: number | null
          keyword: string
          search_volume?: number | null
          updated_at?: string
        }
        Update: {
          competition_index?: number | null
          cpc?: number | null
          keyword?: string
          search_volume?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      market_demand_monthly: {
        Row: {
          keyword: string
          month: string
          search_volume: number
        }
        Insert: {
          keyword: string
          month: string
          search_volume: number
        }
        Update: {
          keyword?: string
          month?: string
          search_volume?: number
        }
        Relationships: [
          {
            foreignKeyName: 'market_demand_monthly_keyword_fkey'
            columns: ['keyword']
            isOneToOne: false
            referencedRelation: 'market_demand_keywords'
            referencedColumns: ['keyword']
          },
        ]
      }
      market_demand_runs: {
        Row: {
          attempts: number
          cost: number | null
          error: string | null
          finished_at: string | null
          id: number
          items: number | null
          keywords_sent: number
          kind: string
          request_id: number | null
          requested_at: string
          requested_by: string | null
          scheduled: boolean
          status: string
        }
        Insert: {
          attempts?: number
          cost?: number | null
          error?: string | null
          finished_at?: string | null
          id?: never
          items?: number | null
          keywords_sent?: number
          kind: string
          request_id?: number | null
          requested_at?: string
          requested_by?: string | null
          scheduled?: boolean
          status?: string
        }
        Update: {
          attempts?: number
          cost?: number | null
          error?: string | null
          finished_at?: string | null
          id?: never
          items?: number | null
          keywords_sent?: number
          kind?: string
          request_id?: number | null
          requested_at?: string
          requested_by?: string | null
          scheduled?: boolean
          status?: string
        }
        Relationships: []
      }
      market_demand_topics: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          keyword_cores: string[]
          keywords: string[]
          kind: string
          match_terms: string[]
          name: string
          updated_at: string
          yandex_phrase: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          keyword_cores?: string[]
          keywords: string[]
          kind?: string
          match_terms?: string[]
          name: string
          updated_at?: string
          yandex_phrase?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          keyword_cores?: string[]
          keywords?: string[]
          kind?: string
          match_terms?: string[]
          name?: string
          updated_at?: string
          yandex_phrase?: string | null
        }
        Relationships: []
      }
      market_demand_yandex_jobs: {
        Row: {
          attempts: number
          error: string | null
          finished_at: string | null
          next_at: string
          phrase: string
          request_id: number | null
          run_id: number
          sent_at: string | null
          status: string
        }
        Insert: {
          attempts?: number
          error?: string | null
          finished_at?: string | null
          next_at?: string
          phrase: string
          request_id?: number | null
          run_id: number
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          error?: string | null
          finished_at?: string | null
          next_at?: string
          phrase?: string
          request_id?: number | null
          run_id?: number
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: 'market_demand_yandex_jobs_run_id_fkey'
            columns: ['run_id']
            isOneToOne: false
            referencedRelation: 'market_demand_yandex_runs'
            referencedColumns: ['id']
          },
        ]
      }
      market_demand_yandex_monthly: {
        Row: {
          count: number
          month: string
          phrase: string
          share: number | null
        }
        Insert: {
          count: number
          month: string
          phrase: string
          share?: number | null
        }
        Update: {
          count?: number
          month?: string
          phrase?: string
          share?: number | null
        }
        Relationships: []
      }
      market_demand_yandex_runs: {
        Row: {
          api_base: string
          error: string | null
          finished_at: string | null
          id: number
          paused_until: string | null
          phrases: number
          requested_at: string
          requested_by: string | null
          scheduled: boolean
          status: string
        }
        Insert: {
          api_base: string
          error?: string | null
          finished_at?: string | null
          id?: never
          paused_until?: string | null
          phrases: number
          requested_at?: string
          requested_by?: string | null
          scheduled?: boolean
          status?: string
        }
        Update: {
          api_base?: string
          error?: string | null
          finished_at?: string | null
          id?: never
          paused_until?: string | null
          phrases?: number
          requested_at?: string
          requested_by?: string | null
          scheduled?: boolean
          status?: string
        }
        Relationships: []
      }
      market_phrase_checks: {
        Row: {
          checked_at: string
          cost: number | null
          phrase: string
          questions: string[]
          related: string[]
          requested_by: string | null
          results: Json
          shops: number
          total: number
        }
        Insert: {
          checked_at?: string
          cost?: number | null
          phrase: string
          questions?: string[]
          related?: string[]
          requested_by?: string | null
          results?: Json
          shops: number
          total: number
        }
        Update: {
          checked_at?: string
          cost?: number | null
          phrase?: string
          questions?: string[]
          related?: string[]
          requested_by?: string | null
          results?: Json
          shops?: number
          total?: number
        }
        Relationships: []
      }
      material_questions: {
        Row: {
          answer_text: string | null
          answered_at: string | null
          created_at: string | null
          id: string
          is_auto_generated: boolean | null
          material_id: number
          question_text: string
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          answer_text?: string | null
          answered_at?: string | null
          created_at?: string | null
          id?: string
          is_auto_generated?: boolean | null
          material_id: number
          question_text: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          answer_text?: string | null
          answered_at?: string | null
          created_at?: string | null
          id?: string
          is_auto_generated?: boolean | null
          material_id?: number
          question_text?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'material_questions_material_id_fkey'
            columns: ['material_id']
            isOneToOne: false
            referencedRelation: 'materials'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'material_questions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      materials: {
        Row: {
          id: number
          name: string
        }
        Insert: {
          id?: number
          name: string
        }
        Update: {
          id?: number
          name?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string | null
          id: string
          is_read: boolean | null
          link: string | null
          photo_url: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string | null
          id?: string
          is_read?: boolean | null
          link?: string | null
          photo_url?: string | null
          title: string
          type?: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string | null
          id?: string
          is_read?: boolean | null
          link?: string | null
          photo_url?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      offline_customers: {
        Row: {
          active_bonus_balance: number
          created_at: string
          created_by: string | null
          first_name: string
          has_received_welcome_bonus: boolean
          id: string
          last_name: string | null
          merged_at: string | null
          merged_by: string | null
          merged_into: string | null
          pending_bonus_balance: number
          phone: string
          phone_digits: string
        }
        Insert: {
          active_bonus_balance?: number
          created_at?: string
          created_by?: string | null
          first_name: string
          has_received_welcome_bonus?: boolean
          id?: string
          last_name?: string | null
          merged_at?: string | null
          merged_by?: string | null
          merged_into?: string | null
          pending_bonus_balance?: number
          phone: string
          phone_digits: string
        }
        Update: {
          active_bonus_balance?: number
          created_at?: string
          created_by?: string | null
          first_name?: string
          has_received_welcome_bonus?: boolean
          id?: string
          last_name?: string | null
          merged_at?: string | null
          merged_by?: string | null
          merged_into?: string | null
          pending_bonus_balance?: number
          phone?: string
          phone_digits?: string
        }
        Relationships: [
          {
            foreignKeyName: 'offline_customers_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'offline_customers_merged_by_fkey'
            columns: ['merged_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'offline_customers_merged_into_fkey'
            columns: ['merged_into']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string | null
          id: string
          order_id: string
          price_at_purchase: number
          product_id: string
          quantity: number
        }
        Insert: {
          created_at?: string | null
          id?: string
          order_id: string
          price_at_purchase: number
          product_id: string
          quantity: number
        }
        Update: {
          created_at?: string | null
          id?: string
          order_id?: string
          price_at_purchase?: number
          product_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: 'order_items_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'order_items_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      order_return_items: {
        Row: {
          bonus_points_per_item: number
          id: string
          price_per_item: number
          product_id: string
          quantity: number
          return_id: string
        }
        Insert: {
          bonus_points_per_item?: number
          id?: string
          price_per_item: number
          product_id: string
          quantity: number
          return_id: string
        }
        Update: {
          bonus_points_per_item?: number
          id?: string
          price_per_item?: number
          product_id?: string
          quantity?: number
          return_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'order_return_items_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'order_return_items_return_id_fkey'
            columns: ['return_id']
            isOneToOne: false
            referencedRelation: 'order_returns'
            referencedColumns: ['id']
          },
        ]
      }
      order_returns: {
        Row: {
          bonuses_cancelled: number
          created_at: string
          created_by: string
          guest_checkout_id: string | null
          id: string
          order_id: string | null
          reason: string | null
          refund_amount: number
        }
        Insert: {
          bonuses_cancelled?: number
          created_at?: string
          created_by: string
          guest_checkout_id?: string | null
          id?: string
          order_id?: string | null
          reason?: string | null
          refund_amount?: number
        }
        Update: {
          bonuses_cancelled?: number
          created_at?: string
          created_by?: string
          guest_checkout_id?: string | null
          id?: string
          order_id?: string | null
          reason?: string | null
          refund_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: 'order_returns_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'order_returns_guest_checkout_id_fkey'
            columns: ['guest_checkout_id']
            isOneToOne: false
            referencedRelation: 'guest_checkouts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'order_returns_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
        ]
      }
      orders: {
        Row: {
          assigned_admin_name: string | null
          assigned_admin_username: string | null
          assigned_at: string | null
          bonuses_activation_date: string | null
          bonuses_awarded: number
          bonuses_spent: number
          cancelled_by: string | null
          comment: string | null
          confirmation_processed_at: string | null
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          delivery_address: Json | null
          delivery_cost: number
          delivery_method: string
          discount_amount: number
          final_amount: number
          guest_checkout_id: string | null
          guest_email: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          offline_customer_id: string | null
          payment_method: string | null
          source: string | null
          status: string
          telegram_message_id: string | null
          total_amount: number
          updated_at: string
          user_id: string | null
        }
        Insert: {
          assigned_admin_name?: string | null
          assigned_admin_username?: string | null
          assigned_at?: string | null
          bonuses_activation_date?: string | null
          bonuses_awarded?: number
          bonuses_spent?: number
          cancelled_by?: string | null
          comment?: string | null
          confirmation_processed_at?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          delivery_address?: Json | null
          delivery_cost?: number
          delivery_method: string
          discount_amount?: number
          final_amount: number
          guest_checkout_id?: string | null
          guest_email?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          offline_customer_id?: string | null
          payment_method?: string | null
          source?: string | null
          status?: string
          telegram_message_id?: string | null
          total_amount: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          assigned_admin_name?: string | null
          assigned_admin_username?: string | null
          assigned_at?: string | null
          bonuses_activation_date?: string | null
          bonuses_awarded?: number
          bonuses_spent?: number
          cancelled_by?: string | null
          comment?: string | null
          confirmation_processed_at?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          delivery_address?: Json | null
          delivery_cost?: number
          delivery_method?: string
          discount_amount?: number
          final_amount?: number
          guest_checkout_id?: string | null
          guest_email?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          offline_customer_id?: string | null
          payment_method?: string | null
          source?: string | null
          status?: string
          telegram_message_id?: string | null
          total_amount?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'orders_offline_customer_id_fkey'
            columns: ['offline_customer_id']
            isOneToOne: false
            referencedRelation: 'offline_customers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'orders_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      paid_services: {
        Row: {
          cost: number | null
          created_at: string
          currency: string
          id: string
          meter: string | null
          name: string
          note: string
          period: string
          plan: string
          reminded_for: string | null
          renews_on: string | null
          sort: number
          updated_at: string
          url: string | null
        }
        Insert: {
          cost?: number | null
          created_at?: string
          currency?: string
          id?: string
          meter?: string | null
          name: string
          note?: string
          period?: string
          plan?: string
          reminded_for?: string | null
          renews_on?: string | null
          sort?: number
          updated_at?: string
          url?: string | null
        }
        Update: {
          cost?: number | null
          created_at?: string
          currency?: string
          id?: string
          meter?: string | null
          name?: string
          note?: string
          period?: string
          plan?: string
          reminded_for?: string | null
          renews_on?: string | null
          sort?: number
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      product_accessories: {
        Row: {
          accessory_product_id: string
          created_at: string
          main_product_id: string
        }
        Insert: {
          accessory_product_id: string
          created_at?: string
          main_product_id: string
        }
        Update: {
          accessory_product_id?: string
          created_at?: string
          main_product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'product_accessories_accessory_product_id_fkey'
            columns: ['accessory_product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_accessories_main_product_id_fkey'
            columns: ['main_product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      product_attribute_values: {
        Row: {
          attribute_id: number
          numeric_value: number | null
          option_id: number | null
          product_id: string
        }
        Insert: {
          attribute_id: number
          numeric_value?: number | null
          option_id?: number | null
          product_id: string
        }
        Update: {
          attribute_id?: number
          numeric_value?: number | null
          option_id?: number | null
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'product_attribute_values_attribute_id_fkey'
            columns: ['attribute_id']
            isOneToOne: false
            referencedRelation: 'attributes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_attribute_values_option_id_fkey'
            columns: ['option_id']
            isOneToOne: false
            referencedRelation: 'attribute_options'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_attribute_values_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      product_images: {
        Row: {
          alt_text: string | null
          blur_data_url: string | null
          blur_placeholder: string | null
          created_at: string
          display_order: number
          id: string
          image_url: string
          product_id: string
        }
        Insert: {
          alt_text?: string | null
          blur_data_url?: string | null
          blur_placeholder?: string | null
          created_at?: string
          display_order?: number
          id?: string
          image_url: string
          product_id: string
        }
        Update: {
          alt_text?: string | null
          blur_data_url?: string | null
          blur_placeholder?: string | null
          created_at?: string
          display_order?: number
          id?: string
          image_url?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'product_images_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      product_line_questions: {
        Row: {
          answer_text: string | null
          answered_at: string | null
          created_at: string | null
          id: string
          is_auto_generated: boolean | null
          product_line_id: string
          question_text: string
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          answer_text?: string | null
          answered_at?: string | null
          created_at?: string | null
          id?: string
          is_auto_generated?: boolean | null
          product_line_id: string
          question_text: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          answer_text?: string | null
          answered_at?: string | null
          created_at?: string | null
          id?: string
          is_auto_generated?: boolean | null
          product_line_id?: string
          question_text?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'product_line_questions_product_line_id_fkey'
            columns: ['product_line_id']
            isOneToOne: false
            referencedRelation: 'product_lines'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_line_questions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      product_lines: {
        Row: {
          brand_id: string
          created_at: string
          description: string | null
          id: string
          logo_url: string | null
          name: string
          seo_description: string | null
          seo_keywords: string[] | null
          slug: string
          updated_at: string
        }
        Insert: {
          brand_id: string
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          name: string
          seo_description?: string | null
          seo_keywords?: string[] | null
          slug: string
          updated_at?: string
        }
        Update: {
          brand_id?: string
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          seo_description?: string | null
          seo_keywords?: string[] | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'product_lines_brand_id_fkey'
            columns: ['brand_id']
            isOneToOne: false
            referencedRelation: 'brands'
            referencedColumns: ['id']
          },
        ]
      }
      product_questions: {
        Row: {
          answer_text: string | null
          answered_at: string | null
          answered_by: string | null
          created_at: string | null
          id: string
          is_auto_generated: boolean | null
          is_published: boolean | null
          product_id: string
          question_text: string
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          answer_text?: string | null
          answered_at?: string | null
          answered_by?: string | null
          created_at?: string | null
          id?: string
          is_auto_generated?: boolean | null
          is_published?: boolean | null
          product_id: string
          question_text: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          answer_text?: string | null
          answered_at?: string | null
          answered_by?: string | null
          created_at?: string | null
          id?: string
          is_auto_generated?: boolean | null
          is_published?: boolean | null
          product_id?: string
          question_text?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'product_questions_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_questions_profile_fk'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      product_reviews: {
        Row: {
          author_name: string | null
          created_at: string | null
          guest_checkout_id: string | null
          id: string
          is_published: boolean | null
          order_id: string | null
          product_id: string
          rating: number
          text: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          author_name?: string | null
          created_at?: string | null
          guest_checkout_id?: string | null
          id?: string
          is_published?: boolean | null
          order_id?: string | null
          product_id: string
          rating: number
          text?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          author_name?: string | null
          created_at?: string | null
          guest_checkout_id?: string | null
          id?: string
          is_published?: boolean | null
          order_id?: string | null
          product_id?: string
          rating?: number
          text?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'product_reviews_guest_checkout_id_fkey'
            columns: ['guest_checkout_id']
            isOneToOne: false
            referencedRelation: 'guest_checkouts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_reviews_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_reviews_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_reviews_profile_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      product_search_volume: {
        Row: {
          product_id: string
          refreshed_at: string
          search_volume: number | null
          topic_id: string | null
          topic_name: string
        }
        Insert: {
          product_id: string
          refreshed_at?: string
          search_volume?: number | null
          topic_id?: string | null
          topic_name: string
        }
        Update: {
          product_id?: string
          refreshed_at?: string
          search_volume?: number | null
          topic_id?: string | null
          topic_name?: string
        }
        Relationships: [
          {
            foreignKeyName: 'product_search_volume_product_id_fkey'
            columns: ['product_id']
            isOneToOne: true
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'product_search_volume_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'market_demand_topics'
            referencedColumns: ['id']
          },
        ]
      }
      product_types: {
        Row: {
          custom_fields_schema: Json | null
          id: number
          name: string
          slug: string
        }
        Insert: {
          custom_fields_schema?: Json | null
          id?: number
          name: string
          slug: string
        }
        Update: {
          custom_fields_schema?: Json | null
          id?: number
          name?: string
          slug?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          accessory_ids: string[] | null
          avg_rating: number | null
          barcode: string | null
          bonus_points_award: number
          brand_id: string | null
          canonical_url: string | null
          category_id: string | null
          cost_price: number
          country_id: number | null
          created_at: string
          custom_fields_data: Json | null
          description: string | null
          discount_percentage: number
          discount_started_at: string | null
          featured_order: number | null
          final_price: number | null
          gender: string | null
          id: string
          is_accessory: boolean
          is_active: boolean
          is_featured: boolean | null
          is_new: boolean
          is_on_promotion: boolean
          is_on_sale: boolean | null
          material_id: number | null
          material_ids: number[] | null
          max_age: number | null
          max_age_months: number | null
          max_age_years: number | null
          meta_description: string | null
          meta_keywords: string[] | null
          meta_title: string | null
          min_age: number | null
          min_age_months: number | null
          min_age_years: number | null
          min_stock_level: number
          name: string
          og_description: string | null
          og_image: string | null
          og_title: string | null
          origin_country_id: number | null
          piece_count: number | null
          price: number
          product_line_id: string | null
          product_type: string | null
          product_type_id: number | null
          restock_quantity: number
          review_count: number | null
          sales_count: number
          seo_description: string | null
          seo_h1: string | null
          seo_keywords: string[] | null
          seo_text: string | null
          seo_title: string | null
          sku: string | null
          slug: string
          stock_quantity: number
          supplier_id: string | null
          updated_at: string
        }
        Insert: {
          accessory_ids?: string[] | null
          avg_rating?: number | null
          barcode?: string | null
          bonus_points_award?: number
          brand_id?: string | null
          canonical_url?: string | null
          category_id?: string | null
          cost_price?: number
          country_id?: number | null
          created_at?: string
          custom_fields_data?: Json | null
          description?: string | null
          discount_percentage?: number
          discount_started_at?: string | null
          featured_order?: number | null
          final_price?: number | null
          gender?: string | null
          id?: string
          is_accessory?: boolean
          is_active?: boolean
          is_featured?: boolean | null
          is_new?: boolean
          is_on_promotion?: boolean
          is_on_sale?: boolean | null
          material_id?: number | null
          material_ids?: number[] | null
          max_age?: number | null
          max_age_months?: number | null
          max_age_years?: number | null
          meta_description?: string | null
          meta_keywords?: string[] | null
          meta_title?: string | null
          min_age?: number | null
          min_age_months?: number | null
          min_age_years?: number | null
          min_stock_level?: number
          name: string
          og_description?: string | null
          og_image?: string | null
          og_title?: string | null
          origin_country_id?: number | null
          piece_count?: number | null
          price: number
          product_line_id?: string | null
          product_type?: string | null
          product_type_id?: number | null
          restock_quantity?: number
          review_count?: number | null
          sales_count?: number
          seo_description?: string | null
          seo_h1?: string | null
          seo_keywords?: string[] | null
          seo_text?: string | null
          seo_title?: string | null
          sku?: string | null
          slug: string
          stock_quantity?: number
          supplier_id?: string | null
          updated_at?: string
        }
        Update: {
          accessory_ids?: string[] | null
          avg_rating?: number | null
          barcode?: string | null
          bonus_points_award?: number
          brand_id?: string | null
          canonical_url?: string | null
          category_id?: string | null
          cost_price?: number
          country_id?: number | null
          created_at?: string
          custom_fields_data?: Json | null
          description?: string | null
          discount_percentage?: number
          discount_started_at?: string | null
          featured_order?: number | null
          final_price?: number | null
          gender?: string | null
          id?: string
          is_accessory?: boolean
          is_active?: boolean
          is_featured?: boolean | null
          is_new?: boolean
          is_on_promotion?: boolean
          is_on_sale?: boolean | null
          material_id?: number | null
          material_ids?: number[] | null
          max_age?: number | null
          max_age_months?: number | null
          max_age_years?: number | null
          meta_description?: string | null
          meta_keywords?: string[] | null
          meta_title?: string | null
          min_age?: number | null
          min_age_months?: number | null
          min_age_years?: number | null
          min_stock_level?: number
          name?: string
          og_description?: string | null
          og_image?: string | null
          og_title?: string | null
          origin_country_id?: number | null
          piece_count?: number | null
          price?: number
          product_line_id?: string | null
          product_type?: string | null
          product_type_id?: number | null
          restock_quantity?: number
          review_count?: number | null
          sales_count?: number
          seo_description?: string | null
          seo_h1?: string | null
          seo_keywords?: string[] | null
          seo_text?: string | null
          seo_title?: string | null
          sku?: string | null
          slug?: string
          stock_quantity?: number
          supplier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'products_brand_id_fkey'
            columns: ['brand_id']
            isOneToOne: false
            referencedRelation: 'brands'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'products_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'products_material_id_fkey'
            columns: ['material_id']
            isOneToOne: false
            referencedRelation: 'materials'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'products_origin_country_id_fkey'
            columns: ['origin_country_id']
            isOneToOne: false
            referencedRelation: 'countries'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'products_product_line_id_fkey'
            columns: ['product_line_id']
            isOneToOne: false
            referencedRelation: 'product_lines'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'products_supplier_id_fkey'
            columns: ['supplier_id']
            isOneToOne: false
            referencedRelation: 'suppliers'
            referencedColumns: ['id']
          },
        ]
      }
      profiles: {
        Row: {
          active_bonus_balance: number
          avatar_url: string | null
          created_at: string
          first_name: string | null
          has_received_welcome_bonus: boolean
          id: string
          last_name: string | null
          pending_bonus_balance: number
          phone: string | null
          role: string
          telegram_chat_id: number | null
          updated_at: string
        }
        Insert: {
          active_bonus_balance?: number
          avatar_url?: string | null
          created_at?: string
          first_name?: string | null
          has_received_welcome_bonus?: boolean
          id: string
          last_name?: string | null
          pending_bonus_balance?: number
          phone?: string | null
          role?: string
          telegram_chat_id?: number | null
          updated_at?: string
        }
        Update: {
          active_bonus_balance?: number
          avatar_url?: string | null
          created_at?: string
          first_name?: string | null
          has_received_welcome_bonus?: boolean
          id?: string
          last_name?: string | null
          pending_bonus_balance?: number
          phone?: string | null
          role?: string
          telegram_chat_id?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      promo_campaign_products: {
        Row: {
          campaign_id: string
          id: string
          original_discount: number
          product_id: string
        }
        Insert: {
          campaign_id: string
          id?: string
          original_discount?: number
          product_id: string
        }
        Update: {
          campaign_id?: string
          id?: string
          original_discount?: number
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'promo_campaign_products_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'promo_campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'promo_campaign_products_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      promo_campaigns: {
        Row: {
          brand_id: string | null
          category_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          discount_percentage: number
          id: string
          is_active: boolean
          slug: string
          source_type: string
          title: string
        }
        Insert: {
          brand_id?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_percentage: number
          id?: string
          is_active?: boolean
          slug: string
          source_type: string
          title: string
        }
        Update: {
          brand_id?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_percentage?: number
          id?: string
          is_active?: boolean
          slug?: string
          source_type?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: 'promo_campaigns_brand_id_fkey'
            columns: ['brand_id']
            isOneToOne: false
            referencedRelation: 'brands'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'promo_campaigns_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
        ]
      }
      promo_codes: {
        Row: {
          code: string
          created_at: string | null
          discount_percent: number
          expires_at: string
          id: string
          max_uses: number | null
          min_order_amount: number | null
          used_at: string | null
          user_id: string | null
          uses_count: number | null
        }
        Insert: {
          code: string
          created_at?: string | null
          discount_percent: number
          expires_at: string
          id?: string
          max_uses?: number | null
          min_order_amount?: number | null
          used_at?: string | null
          user_id?: string | null
          uses_count?: number | null
        }
        Update: {
          code?: string
          created_at?: string | null
          discount_percent?: number
          expires_at?: string
          id?: string
          max_uses?: number | null
          min_order_amount?: number | null
          used_at?: string | null
          user_id?: string | null
          uses_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'promo_codes_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      receiving_tasks: {
        Row: {
          base: number | null
          closed_at: string | null
          closed_by: string | null
          counts: Json | null
          accepted: Json | null
          day: string
          id: string
          order_ids: string[]
          revision: number
          sent_at: string
          sent_by: string | null
          status: string
          supplier_id: string
          uploaded_at: string | null
          uploaded_by: string | null
        }
        Insert: {
          base?: number | null
          closed_at?: string | null
          closed_by?: string | null
          counts?: Json | null
          accepted?: Json | null
          day: string
          id?: string
          order_ids: string[]
          revision?: number
          sent_at?: string
          sent_by?: string | null
          status?: string
          supplier_id: string
          uploaded_at?: string | null
          uploaded_by?: string | null
        }
        Update: {
          base?: number | null
          closed_at?: string | null
          closed_by?: string | null
          counts?: Json | null
          accepted?: Json | null
          day?: string
          id?: string
          order_ids?: string[]
          revision?: number
          sent_at?: string
          sent_by?: string | null
          status?: string
          supplier_id?: string
          uploaded_at?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'receiving_tasks_supplier_id_fkey'
            columns: ['supplier_id']
            isOneToOne: false
            referencedRelation: 'suppliers'
            referencedColumns: ['id']
          },
        ]
      }
      reminder_logs: {
        Row: {
          cart_snapshot: Json | null
          id: string
          notification_id: string | null
          reminder_type: string
          sent_at: string
          user_id: string
        }
        Insert: {
          cart_snapshot?: Json | null
          id?: string
          notification_id?: string | null
          reminder_type: string
          sent_at?: string
          user_id: string
        }
        Update: {
          cart_snapshot?: Json | null
          id?: string
          notification_id?: string | null
          reminder_type?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'reminder_logs_notification_id_fkey'
            columns: ['notification_id']
            isOneToOne: false
            referencedRelation: 'notifications'
            referencedColumns: ['id']
          },
        ]
      }
      review_images: {
        Row: {
          blur_placeholder: string | null
          created_at: string | null
          display_order: number | null
          id: string
          image_url: string
          review_id: string
        }
        Insert: {
          blur_placeholder?: string | null
          created_at?: string | null
          display_order?: number | null
          id?: string
          image_url: string
          review_id: string
        }
        Update: {
          blur_placeholder?: string | null
          created_at?: string | null
          display_order?: number | null
          id?: string
          image_url?: string
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'review_images_review_id_fkey'
            columns: ['review_id']
            isOneToOne: false
            referencedRelation: 'product_reviews'
            referencedColumns: ['id']
          },
        ]
      }
      review_invites: {
        Row: {
          author_name: string | null
          created_at: string
          expires_at: string
          guest_checkout_id: string | null
          order_id: string | null
          product_id: string
          review_id: string | null
          token: string
          used_at: string | null
          user_id: string | null
        }
        Insert: {
          author_name?: string | null
          created_at?: string
          expires_at?: string
          guest_checkout_id?: string | null
          order_id?: string | null
          product_id: string
          review_id?: string | null
          token: string
          used_at?: string | null
          user_id?: string | null
        }
        Update: {
          author_name?: string | null
          created_at?: string
          expires_at?: string
          guest_checkout_id?: string | null
          order_id?: string | null
          product_id?: string
          review_id?: string | null
          token?: string
          used_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'review_invites_guest_checkout_id_fkey'
            columns: ['guest_checkout_id']
            isOneToOne: false
            referencedRelation: 'guest_checkouts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'review_invites_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'review_invites_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'review_invites_review_id_fkey'
            columns: ['review_id']
            isOneToOne: false
            referencedRelation: 'product_reviews'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'review_invites_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      server_carts: {
        Row: {
          id: string
          items: Json
          reminder_1h_sent: boolean | null
          reminder_24h_sent: boolean | null
          total_amount: number | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          id?: string
          items?: Json
          reminder_1h_sent?: boolean | null
          reminder_24h_sent?: boolean | null
          total_amount?: number | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          id?: string
          items?: Json
          reminder_1h_sent?: boolean | null
          reminder_24h_sent?: boolean | null
          total_amount?: number | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      service_meters: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      settings: {
        Row: {
          description: string | null
          key: string
          updated_at: string
          value: Json | null
        }
        Insert: {
          description?: string | null
          key: string
          updated_at?: string
          value?: Json | null
        }
        Update: {
          description?: string | null
          key?: string
          updated_at?: string
          value?: Json | null
        }
        Relationships: []
      }
      site_health_checks: {
        Row: {
          checked_at: string
          error: string | null
          id: number
          ms: number | null
          ok: boolean
          status: number | null
          url: string
        }
        Insert: {
          checked_at?: string
          error?: string | null
          id?: never
          ms?: number | null
          ok: boolean
          status?: number | null
          url: string
        }
        Update: {
          checked_at?: string
          error?: string | null
          id?: never
          ms?: number | null
          ok?: boolean
          status?: number | null
          url?: string
        }
        Relationships: []
      }
      site_health_incidents: {
        Row: {
          alerted_at: string | null
          ended_at: string | null
          id: number
          reason: string
          recovered_alerted_at: string | null
          started_at: string
        }
        Insert: {
          alerted_at?: string | null
          ended_at?: string | null
          id?: never
          reason?: string
          recovered_alerted_at?: string | null
          started_at?: string
        }
        Update: {
          alerted_at?: string | null
          ended_at?: string | null
          id?: never
          reason?: string
          recovered_alerted_at?: string | null
          started_at?: string
        }
        Relationships: []
      }
      slides: {
        Row: {
          alt_text: string | null
          blur_data_url: string | null
          blur_data_url_mobile: string | null
          blur_placeholder: string | null
          blur_placeholder_mobile: string | null
          created_at: string
          cta_link: string | null
          cta_text: string | null
          description: string | null
          display_order: number
          id: string
          image_url: string | null
          image_url_mobile: string | null
          is_active: boolean
          link_url: string | null
          meta_description: string | null
          subtitle: string | null
          title: string
          updated_at: string
        }
        Insert: {
          alt_text?: string | null
          blur_data_url?: string | null
          blur_data_url_mobile?: string | null
          blur_placeholder?: string | null
          blur_placeholder_mobile?: string | null
          created_at?: string
          cta_link?: string | null
          cta_text?: string | null
          description?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          image_url_mobile?: string | null
          is_active?: boolean
          link_url?: string | null
          meta_description?: string | null
          subtitle?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          alt_text?: string | null
          blur_data_url?: string | null
          blur_data_url_mobile?: string | null
          blur_placeholder?: string | null
          blur_placeholder_mobile?: string | null
          created_at?: string
          cta_link?: string | null
          cta_text?: string | null
          description?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          image_url_mobile?: string | null
          is_active?: boolean
          link_url?: string | null
          meta_description?: string | null
          subtitle?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_alerts: {
        Row: {
          created_at: string | null
          product_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'stock_alerts_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'stock_alerts_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      stock_receipts: {
        Row: {
          id: string
          order_id: string | null
          product_id: string
          quantity: number
          received_at: string
          received_by: string | null
          stock_after: number
          stock_before: number
        }
        Insert: {
          id?: string
          order_id?: string | null
          product_id: string
          quantity: number
          received_at?: string
          received_by?: string | null
          stock_after: number
          stock_before: number
        }
        Update: {
          id?: string
          order_id?: string | null
          product_id?: string
          quantity?: number
          received_at?: string
          received_by?: string | null
          stock_after?: number
          stock_before?: number
        }
        Relationships: [
          {
            foreignKeyName: 'stock_receipts_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'supplier_orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'stock_receipts_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'stock_receipts_received_by_fkey'
            columns: ['received_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      supplier_channels: {
        Row: {
          chat_type: string
          checked_at: string
          collected_at: string | null
          collected_up_to: number | null
          created_at: string
          created_by: string | null
          id: string
          invite_hash: string | null
          supplier_id: string
          title: string
          username: string | null
          web_preview: boolean
        }
        Insert: {
          chat_type: string
          checked_at?: string
          collected_at?: string | null
          collected_up_to?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          invite_hash?: string | null
          supplier_id: string
          title: string
          username?: string | null
          web_preview?: boolean
        }
        Update: {
          chat_type?: string
          checked_at?: string
          collected_at?: string | null
          collected_up_to?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          invite_hash?: string | null
          supplier_id?: string
          title?: string
          username?: string | null
          web_preview?: boolean
        }
        Relationships: [
          {
            foreignKeyName: 'supplier_channels_supplier_id_fkey'
            columns: ['supplier_id']
            isOneToOne: false
            referencedRelation: 'suppliers'
            referencedColumns: ['id']
          },
        ]
      }
      supplier_offers: {
        Row: {
          caption: string
          channel_id: string
          created_at: string
          id: string
          message_id: number
          photo_count: number
          photo_path: string | null
          photo_url: string | null
          post_url: string
          posted_at: string
          read_at: string | null
          read_error: string | null
          read_input_tokens: number | null
          read_items: Json | null
          read_model: string | null
          read_output_tokens: number | null
          status: string
          status_at: string | null
          status_by: string | null
        }
        Insert: {
          caption?: string
          channel_id: string
          created_at?: string
          id?: string
          message_id: number
          photo_count?: number
          photo_path?: string | null
          photo_url?: string | null
          post_url: string
          posted_at: string
          read_at?: string | null
          read_error?: string | null
          read_input_tokens?: number | null
          read_items?: Json | null
          read_model?: string | null
          read_output_tokens?: number | null
          status?: string
          status_at?: string | null
          status_by?: string | null
        }
        Update: {
          caption?: string
          channel_id?: string
          created_at?: string
          id?: string
          message_id?: number
          photo_count?: number
          photo_path?: string | null
          photo_url?: string | null
          post_url?: string
          posted_at?: string
          read_at?: string | null
          read_error?: string | null
          read_input_tokens?: number | null
          read_items?: Json | null
          read_model?: string | null
          read_output_tokens?: number | null
          status?: string
          status_at?: string | null
          status_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'supplier_offers_channel_id_fkey'
            columns: ['channel_id']
            isOneToOne: false
            referencedRelation: 'supplier_channels'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'supplier_offers_status_by_fkey'
            columns: ['status_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      supplier_order_items: {
        Row: {
          cost_price: number | null
          id: string
          order_id: string
          product_id: string | null
          product_name: string
          quantity: number
          received_quantity: number
          show_on_receipt: boolean
          sku: string | null
        }
        Insert: {
          cost_price?: number | null
          id?: string
          order_id: string
          product_id?: string | null
          product_name: string
          quantity: number
          received_quantity?: number
          show_on_receipt?: boolean
          sku?: string | null
        }
        Update: {
          cost_price?: number | null
          id?: string
          order_id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          received_quantity?: number
          show_on_receipt?: boolean
          sku?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'supplier_order_items_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'supplier_orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'supplier_order_items_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      supplier_orders: {
        Row: {
          closed_at: string | null
          created_at: string
          created_by: string | null
          expected_at: string | null
          planned_at: string | null
          postponed: number
          id: string
          note: string | null
          number: number
          ordered_at: string | null
          shipped_at: string | null
          status: string
          supplier_id: string
          updated_at: string
        }
        Insert: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          expected_at?: string | null
          planned_at?: string | null
          postponed?: number
          id?: string
          note?: string | null
          number?: never
          ordered_at?: string | null
          shipped_at?: string | null
          status?: string
          supplier_id: string
          updated_at?: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          expected_at?: string | null
          planned_at?: string | null
          postponed?: number
          id?: string
          note?: string | null
          number?: never
          ordered_at?: string | null
          shipped_at?: string | null
          status?: string
          supplier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'supplier_orders_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'supplier_orders_supplier_id_fkey'
            columns: ['supplier_id']
            isOneToOne: false
            referencedRelation: 'suppliers'
            referencedColumns: ['id']
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          contact_person: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          contact_person?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          contact_person?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      telegram_account: {
        Row: {
          display_name: string
          id: boolean
          logged_in_at: string
          logged_in_by: string | null
          phone_last4: string | null
          user_id: number
          username: string | null
        }
        Insert: {
          display_name: string
          id?: boolean
          logged_in_at?: string
          logged_in_by?: string | null
          phone_last4?: string | null
          user_id: number
          username?: string | null
        }
        Update: {
          display_name?: string
          id?: boolean
          logged_in_at?: string
          logged_in_by?: string | null
          phone_last4?: string | null
          user_id?: number
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'telegram_account_logged_in_by_fkey'
            columns: ['logged_in_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      telegram_broadcasts: {
        Row: {
          admin_id: string
          created_at: string | null
          failed_count: number | null
          id: string
          message: string
          sent_count: number | null
        }
        Insert: {
          admin_id: string
          created_at?: string | null
          failed_count?: number | null
          id?: string
          message: string
          sent_count?: number | null
        }
        Update: {
          admin_id?: string
          created_at?: string | null
          failed_count?: number | null
          id?: string
          message?: string
          sent_count?: number | null
        }
        Relationships: []
      }
      telegram_link_codes: {
        Row: {
          code: string
          created_at: string | null
          expires_at: string | null
          id: string
          user_id: string
        }
        Insert: {
          code: string
          created_at?: string | null
          expires_at?: string | null
          id?: string
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string | null
          expires_at?: string | null
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      telegram_reverse_links: {
        Row: {
          chat_id: number
          code: string
          created_at: string | null
          expires_at: string | null
          id: string
        }
        Insert: {
          chat_id: number
          code: string
          created_at?: string | null
          expires_at?: string | null
          id?: string
        }
        Update: {
          chat_id?: number
          code?: string
          created_at?: string | null
          expires_at?: string | null
          id?: string
        }
        Relationships: []
      }
      user_addresses: {
        Row: {
          address_line1: string
          city: string
          created_at: string
          id: string
          is_default: boolean
          postal_code: string | null
          user_id: string
        }
        Insert: {
          address_line1: string
          city: string
          created_at?: string
          id?: string
          is_default?: boolean
          postal_code?: string | null
          user_id: string
        }
        Update: {
          address_line1?: string
          city?: string
          created_at?: string
          id?: string
          is_default?: boolean
          postal_code?: string | null
          user_id?: string
        }
        Relationships: []
      }
      guest_wishlist: {
        Row: {
          created_at: string
          guest_id: string
          product_id: string
        }
        Insert: {
          created_at?: string
          guest_id: string
          product_id: string
        }
        Update: {
          created_at?: string
          guest_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'guest_wishlist_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      wishlist: {
        Row: {
          created_at: string | null
          product_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'wishlist_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      all_orders_stats: {
        Row: {
          order_type: string | null
          total_bonuses_awarded: number | null
          total_bonuses_spent: number | null
          total_orders: number | null
          total_revenue: number | null
        }
        Relationships: []
      }
      bonus_system_status: {
        Row: {
          bonuses_ready_for_activation: number | null
          orders_ready_for_activation: number | null
          total_active_bonuses: number | null
          total_pending_bonuses: number | null
          users_with_active_bonuses: number | null
          users_with_pending_bonuses: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      save_guest_wishlist: {
        Args: { p_guest_id: string, p_product_ids: string[] }
        Returns: undefined
      }
      admin_cancel_receiving_task: {
        Args: { p_admin_id: string, p_task_id: string }
        Returns: Json
      }
      admin_receive_receiving_task: {
        Args: {
          p_admin_id: string
          p_close?: boolean
          p_items: Json
          p_revision: number
          p_task_id: string
        }
        Returns: Json
      }
      admin_send_receiving_tasks: {
        Args: { p_admin_id: string, p_day: string, p_order_ids: string[] }
        Returns: Json
      }
      admin_upload_receiving_count: {
        Args: {
          p_admin_id: string
          p_base: number
          p_counts: Json
          p_task_id: string
        }
        Returns: Json
      }
      ai_agent_draft_decide: {
        Args: { p_admin: string, p_approve: boolean, p_id: number }
        Returns: string
      }
      ai_knowledge_save_search_console: {
        Args: {
          p_admin: string
          p_rows: Json
          p_window_end: string
          p_window_start: string
        }
        Returns: Json
      }
      ai_usage_add: {
        Args: { p_input: number, p_model: string, p_output: number, p_posts: number }
        Returns: undefined
      }
      activate_my_pending_bonuses: { Args: never, Returns: Json }
      activate_offline_customer_bonuses: { Args: never, Returns: string }
      activate_pending_bonuses: { Args: never, Returns: string }
      activate_pending_order_bonuses: { Args: never, Returns: number }
      admin_add_bonus: {
        Args: {
          p_admin_id: string
          p_amount: number
          p_order_id?: string
          p_profile_id: string
          p_reason: string
        }
        Returns: Json
      }
      admin_add_offline_customer_bonus: {
        Args: {
          p_admin_id: string
          p_amount: number
          p_customer_id: string
          p_order_id?: string
          p_reason: string
        }
        Returns: Json
      }
      admin_add_to_supplier_draft: {
        Args: {
          p_admin_id: string
          p_product_id: string
          p_quantity: number
          p_show_on_receipt: boolean
        }
        Returns: Json
      }
      admin_create_supplier_order: {
        Args: {
          p_admin_id: string
          p_items: Json
          p_note?: string
          p_supplier_id: string
        }
        Returns: Json
      }
      admin_edit_supplier_draft: {
        Args: { p_admin_id: string, p_items: Json, p_order_id: string }
        Returns: Json
      }
      admin_merge_offline_customer: {
        Args: {
          p_admin_id: string
          p_customer_id: string
          p_profile_id: string
        }
        Returns: Json
      }
      admin_place_supplier_order: {
        Args: { p_admin_id: string, p_expected_at: string, p_order_id: string }
        Returns: Json
      }
      admin_receive_supplier_order: {
        Args: {
          p_admin_id: string
          p_close?: boolean
          p_items: Json
          p_order_id: string
        }
        Returns: Json
      }
      admin_set_supplier_order_expected: {
        Args: { p_admin_id: string, p_expected_at: string, p_order_id: string }
        Returns: Json
      }
      admin_set_supplier_order_status: {
        Args: { p_admin_id: string, p_order_id: string, p_status: string }
        Returns: Json
      }
      can_assign_order: {
        Args: { p_order_id: string, p_table_name: string }
        Returns: boolean
      }
      cancel_order: {
        Args: {
          p_cancelled_by?: string
          p_order_id: string
          p_table_name?: string
        }
        Returns: string
      }
      check_abandoned_carts: { Args: never, Returns: undefined }
      check_birthday_notifications: { Args: never, Returns: string }
      check_expiring_bonuses: { Args: never, Returns: string }
      cleanup_expired_guest_checkouts: { Args: never, Returns: number }
      confirm_and_process_order: {
        Args: { p_order_id: string }
        Returns: string
      }
      create_guest_checkout:
        | {
          Args: {
            p_cart_items: Json
            p_delivery_address?: Json
            p_delivery_method: string
            p_guest_info: Json
            p_payment_method?: string
          }
          Returns: string
        }
        | {
          Args: {
            p_cart_items: Json
            p_comment?: string
            p_delivery_address?: Json
            p_delivery_cost?: number
            p_delivery_date?: string
            p_delivery_method: string
            p_delivery_slot?: string
            p_guest_info: Json
            p_payment_method?: string
            p_promo_code?: string
          }
          Returns: string
        }
      create_offline_customer: {
        Args: { p_first_name: string, p_last_name: string, p_phone: string }
        Returns: {
          active_bonus_balance: number
          first_name: string
          id: string
          last_name: string
          pending_bonus_balance: number
          phone: string
        }[]
      }
      create_offline_sale: {
        Args: {
          p_bonuses_to_spend?: number
          p_cart_items: Json
          p_offline_customer_id?: string
          p_payment_method?: string
          p_profile_id?: string
        }
        Returns: Json
      }
      create_order: {
        Args: {
          p_bonuses_to_spend?: number
          p_cart_items: Json
          p_delivery_address?: Json
          p_delivery_method: string
          p_guest_info?: Json
          p_payment_method?: string
        }
        Returns: string
      }
      create_promo_campaign: {
        Args: {
          p_brand_id?: string
          p_category_id?: string
          p_description: string
          p_discount_percentage?: number
          p_product_ids?: string[]
          p_slug: string
          p_source_type: string
          p_title: string
        }
        Returns: string
      }
      create_review_invites: {
        Args: { p_order_id: string, p_table: string }
        Returns: {
          product_id: string
          product_name: string
          token: string
        }[]
      }
      create_user_order:
        | {
          Args: {
            p_bonuses_to_spend?: number
            p_cart_items: Json
            p_delivery_address?: Json
            p_delivery_method: string
            p_payment_method?: string
            p_promo_code?: string
          }
          Returns: Json
        }
        | {
          Args: {
            p_bonuses_to_spend?: number
            p_cart_items: Json
            p_comment?: string
            p_contact_name?: string
            p_contact_phone?: string
            p_delivery_address?: Json
            p_delivery_cost?: number
            p_delivery_date?: string
            p_delivery_method: string
            p_delivery_slot?: string
            p_payment_method?: string
            p_promo_code?: string
          }
          Returns: string
        }
      current_user_has_role_internal: {
        Args: { required_role: string }
        Returns: boolean
      }
      deactivate_promo_campaign: {
        Args: { p_campaign_id: string }
        Returns: boolean
      }
      ensure_profile_exists: {
        Args: never
        Returns: {
          active_bonus_balance: number
          avatar_url: string | null
          created_at: string
          first_name: string | null
          has_received_welcome_bonus: boolean
          id: string
          last_name: string | null
          pending_bonus_balance: number
          phone: string | null
          role: string
          telegram_chat_id: number | null
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'profiles'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      expire_bonuses: { Args: never, Returns: string }
      fix_icon_names: { Args: { p_html: string }, Returns: string }
      fix_icon_names_jsonb: { Args: { p_fields: Json }, Returns: Json }
      generate_brand_questions: {
        Args: { p_brand_id: string, p_skip_ai?: boolean }
        Returns: Json
      }
      generate_category_brand_faq: {
        Args: { p_brand_id: string, p_category_id: string }
        Returns: Json
      }
      generate_category_questions: {
        Args: { p_category_id: string, p_skip_ai?: boolean }
        Returns: Json
      }
      generate_country_questions: {
        Args: { p_country_id: number, p_skip_ai?: boolean }
        Returns: Json
      }
      generate_faq_for_all_category_brands: {
        Args: never
        Returns: {
          brand_id: string
          category_id: string
          faq_count: number
        }[]
      }
      generate_magic_link: {
        Args: { p_redirect_path?: string, p_user_id: string }
        Returns: string
      }
      generate_material_questions: {
        Args: { p_material_id: number, p_skip_ai?: boolean }
        Returns: Json
      }
      generate_product_line_questions: {
        Args: { p_product_line_id: string, p_skip_ai?: boolean }
        Returns: Json
      }
      generate_product_questions: {
        Args: { p_product_id: string, p_skip_ai?: boolean }
        Returns: Json
      }
      generate_questions_for_all_brands: {
        Args: never
        Returns: {
          brand_id: string
          is_premium: boolean
          questions_count: number
        }[]
      }
      generate_questions_for_all_categories: {
        Args: never
        Returns: {
          category_id: string
          is_premium: boolean
          questions_count: number
        }[]
      }
      generate_questions_for_all_countries: {
        Args: never
        Returns: {
          country_id: number
          is_premium: boolean
          questions_count: number
        }[]
      }
      generate_questions_for_all_materials: {
        Args: never
        Returns: {
          is_premium: boolean
          material_id: number
          questions_count: number
        }[]
      }
      generate_questions_for_all_product_lines: {
        Args: never
        Returns: {
          is_premium: boolean
          product_line_id: string
          questions_count: number
        }[]
      }
      generate_questions_for_all_products: {
        Args: never
        Returns: {
          is_premium: boolean
          product_id: string
          questions_count: number
        }[]
      }
      get_banner_cards: {
        Args: { p_all?: boolean, p_placements: string[] }
        Returns: {
          about: string
          brand_id: string
          category_id: string
          cta_link: string
          design: Json
          display_order: number
          id: string
          image_url: string
          is_active: boolean
          label: string
          logo_url: string
          max_discount: number
          max_price: number
          min_discount: number
          min_price: number
          phrase: string
          placement: string
          product_count: number
          product_id: string
          target_href: string
          target_name: string
          toy_on_sale: boolean
        }[]
      }
      get_bonus_history: {
        Args: { p_limit?: number, p_offset?: number }
        Returns: {
          activation_date: string
          amount: number
          balance_after: number
          created_at: string
          description: string
          id: string
          order_id: string
          pending_balance_after: number
          status: string
          transaction_type: string
        }[]
      }
      get_brand_aggregate_rating: {
        Args: { p_brand_id: string }
        Returns: Json
      }
      get_brand_stats: { Args: { p_brand_id: string }, Returns: Json }
      get_brands_by_category_slug: {
        Args: { p_category_slug: string }
        Returns: {
          blur_placeholder: string
          id: string
          logo_url: string
          name: string
          slug: string
        }[]
      }
      get_category_aggregate_rating: {
        Args: { p_category_id: string }
        Returns: Json
      }
      get_category_and_children_ids: {
        Args: { p_category_slug: string }
        Returns: {
          id: string
        }[]
      }
      get_category_and_children_ids_by_uuid: {
        Args: { p_category_id: string }
        Returns: {
          id: string
        }[]
      }
      get_category_brand_combinations: {
        Args: never
        Returns: {
          brand_id: string
          brand_name: string
          brand_slug: string
          category_id: string
          category_name: string
          category_slug: string
          max_price: number
          min_price: number
          products_count: number
        }[]
      }
      get_category_brand_seo: {
        Args: { p_brand_slug: string, p_category_slug: string }
        Returns: {
          brand_id: string
          seo_description: string
          seo_h1: string
          seo_text: string
          seo_title: string
        }[]
      }
      get_category_piece_count_range: {
        Args: { p_category_slug: string }
        Returns: {
          max_count: number
          min_count: number
        }[]
      }
      get_category_price_range: {
        Args: { p_category_slug: string }
        Returns: {
          max_price: number
          min_price: number
        }[]
      }
      get_category_rating_distribution: {
        Args: { p_category_id: string }
        Returns: {
          count: number
          stars: number
        }[]
      }
      get_cron_status: {
        Args: never
        Returns: {
          is_configured: boolean
          last_run: string
          last_status: string
        }[]
      }
      get_cron_status_safe: {
        Args: never
        Returns: {
          last_run: string
          last_status: string
        }[]
      }
      get_dashboard_stats: { Args: never, Returns: Json }
      get_filtered_products: {
        Args: {
          p_attributes?: Database['public']['CompositeTypes']['attribute_filter'][]
          p_brand_ids?: string[]
          p_category_slug: string
          p_country_ids?: string[]
          p_material_ids?: string[]
          p_page_number?: number
          p_page_size?: number
          p_piece_count_max?: number
          p_piece_count_min?: number
          p_price_max?: number
          p_price_min?: number
          p_product_line_ids?: string[]
          p_sort_by?: string
          p_subcategory_ids?: string[]
        }
        Returns: {
          accessory_ids: string[]
          avg_rating: number
          barcode: string
          bonus_points_award: number
          brand_id: string
          brand_name: string
          brand_slug: string
          category_id: string
          created_at: string
          description: string
          discount_percentage: number
          final_price: number
          gender: string
          id: string
          is_accessory: boolean
          is_active: boolean
          material_id: number
          max_age_years: number
          min_age_years: number
          name: string
          origin_country_id: number
          price: number
          product_images: Json
          review_count: number
          sales_count: number
          slug: string
          stock_quantity: number
          updated_at: string
        }[]
      }
      get_latest_category_reviews: {
        Args: { p_category_id: string, p_limit?: number }
        Returns: {
          created_at: string
          product_name: string
          product_slug: string
          rating: number
          review_id: string
          text: string
          user_name: string
        }[]
      }
      get_numeric_attribute_range: {
        Args: { p_attribute_id: number, p_category_slug: string }
        Returns: {
          max_value: number
          min_value: number
        }[]
      }
      get_order_for_return: { Args: { p_order_id: string }, Returns: Json }
      get_order_table_name: { Args: { p_order_id: string }, Returns: string }
      get_personalized_recommendations: {
        Args: { p_limit?: number, p_user_id: string }
        Returns: {
          accessory_ids: string[]
          barcode: string
          bonus_points_award: number
          brand_id: string
          category_id: string
          created_at: string
          description: string
          discount_percentage: number
          final_price: number
          gender: string
          id: string
          is_accessory: boolean
          is_active: boolean
          material_id: number
          max_age_years: number
          min_age_years: number
          name: string
          origin_country_id: number
          price: number
          product_images: Json
          sales_count: number
          slug: string
          stock_quantity: number
          updated_at: string
        }[]
      }
      get_product_lines_by_brand: {
        Args: { p_brand_id: string }
        Returns: {
          description: string
          id: string
          logo_url: string
          name: string
          slug: string
        }[]
      }
      get_product_lines_by_category_slug: {
        Args: { p_category_slug: string }
        Returns: {
          brand_id: string
          brand_name: string
          id: string
          logo_url: string
          name: string
          product_count: number
          slug: string
        }[]
      }
      get_product_questions: {
        Args: { p_product_id: string }
        Returns: {
          answer_text: string
          answered_at: string
          created_at: string
          id: string
          is_auto_generated: boolean
          is_mine: boolean
          is_published: boolean
          product_id: string
          profiles: Json
          question_text: string
        }[]
      }
      get_product_reviews: {
        Args: { p_product_id: string }
        Returns: {
          created_at: string
          id: string
          is_mine: boolean
          is_published: boolean
          order_id: string
          product_id: string
          profiles: Json
          rating: number
          review_images: Json
          text: string
          updated_at: string
        }[]
      }
      get_profile_by_phone: {
        Args: { p_phone: string }
        Returns: {
          active_bonus_balance: number
          first_name: string
          id: string
          last_name: string
          pending_bonus_balance: number
          phone: string
        }[]
      }
      get_random_gold_examples: {
        Args: { p_entity_type: string, p_limit?: number }
        Returns: {
          body_text: string | null
          created_at: string
          created_by: string | null
          entity_name: string
          entity_type: string
          id: string
          is_active: boolean
          meta_description: string | null
          meta_title: string | null
          notes: string | null
          source_draft_id: number | null
        }[]
        SetofOptions: {
          from: '*'
          to: 'ai_gold_examples'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_restock_list: { Args: never, Returns: Json }
      get_review_invite: {
        Args: { p_token: string }
        Returns: {
          author_name: string | null
          image_url: string | null
          is_guest: boolean | null
          product_id: string | null
          product_name: string | null
          product_slug: string | null
          status: string
        }[]
      }
      get_reviews_by_brand: {
        Args: { p_brand_id: string, p_limit?: number, p_offset?: number }
        Returns: {
          comment: string
          created_at: string
          id: string
          images: Json
          product_id: string
          product_name: string
          product_slug: string
          rating: number
          user_avatar_url: string
          user_name: string
        }[]
      }
      get_sale_receipt: { Args: { p_order_id: string }, Returns: Json }
      get_sales_list: {
        Args: {
          p_date_from?: string
          p_date_to?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
          p_source?: string
          p_status?: string
        }
        Returns: Json
      }
      get_sales_report: {
        Args: { p_acquiring_rate?: number, p_from: string, p_to: string }
        Returns: Json
      }
      is_admin: { Args: never, Returns: boolean }
      kz_phone_digits: { Args: { p_phone: string }, Returns: string }
      link_telegram_by_code: { Args: { p_code: string }, Returns: Json }
      market_demand_api_base: { Args: never, Returns: string }
      market_demand_candidates_list: {
        Args: { p_limit?: number }
        Returns: {
          first_seen: string
          keyword: string
          last_seen: string
          search_volume: number
          series: number[]
          trend_pct: number
        }[]
      }
      market_demand_collect: { Args: never, Returns: number }
      market_demand_collect_late: { Args: never, Returns: number }
      market_demand_core: { Args: { p_keyword: string }, Returns: string }
      market_demand_covered: { Args: { p_core: string }, Returns: boolean }
      market_demand_credentials_delete: { Args: never, Returns: undefined }
      market_demand_credentials_get: {
        Args: never
        Returns: {
          login: string
          password: string
        }[]
      }
      market_demand_credentials_set: {
        Args: { p_admin: string, p_login: string, p_password: string }
        Returns: undefined
      }
      market_demand_credentials_status: {
        Args: never
        Returns: {
          login: string
          password_last4: string
          updated_at: string
        }[]
      }
      market_demand_idea_seeds: { Args: never, Returns: string[] }
      market_demand_ingest: {
        Args: {
          p_content: string
          p_error?: string
          p_http_status: number
          p_run_id: number
        }
        Returns: string
      }
      market_demand_is_noise: { Args: { p_keyword: string }, Returns: boolean }
      market_demand_normalize: {
        Args: { p_list: string[], p_terms: boolean, p_what: string }
        Returns: string[]
      }
      market_demand_request: {
        Args: { p_admin?: string, p_scheduled?: boolean }
        Returns: Json
      }
      market_demand_send_ideas: { Args: { p_run_id: number }, Returns: number }
      market_demand_summary: {
        Args: never
        Returns: {
          data_until: string
          is_active: boolean
          keywords: string[]
          kind: string
          match_terms: string[]
          name: string
          our_in_stock: number
          our_total: number
          peak_month: number
          peak_ratio: number
          season_soon: boolean
          series: number[]
          topic_id: string
          trend_pct: number
          updated_at: string
          volume_avg3: number
          volume_last: number
          volume_prev3: number
          y_data_until: string
          y_peak_month: number
          y_peak_ratio: number
          y_phrase: string
          y_season_soon: boolean
          y_series: number[]
          y_trend_pct: number
          y_volume_avg3: number
          y_volume_last: number
          y_volume_prev3: number
          yandex_phrase: string
        }[]
      }
      market_demand_term_regex: { Args: { p_term: string }, Returns: string }
      market_demand_yandex_api_base: { Args: never, Returns: string }
      market_demand_yandex_finish: {
        Args: { p_run_id: number }
        Returns: string
      }
      market_demand_yandex_ingest: {
        Args: {
          p_content: string
          p_error?: string
          p_headers?: Json
          p_http_status: number
          p_phrase: string
          p_run_id: number
        }
        Returns: string
      }
      market_demand_yandex_key_delete: { Args: never, Returns: undefined }
      market_demand_yandex_key_set: {
        Args: {
          p_admin: string
          p_api_key: string
          p_folder_id: string
          p_region_id: string
          p_region_name: string
        }
        Returns: undefined
      }
      market_demand_yandex_key_status: {
        Args: never
        Returns: {
          folder_id: string
          key_last4: string
          region_id: string
          region_name: string
          updated_at: string
        }[]
      }
      market_demand_yandex_phrase: {
        Args: { p_keywords: string[], p_override: string }
        Returns: string
      }
      market_demand_yandex_progress: { Args: never, Returns: Json }
      market_demand_yandex_request: {
        Args: { p_admin?: string, p_scheduled?: boolean }
        Returns: Json
      }
      market_demand_yandex_tick: { Args: never, Returns: Json }
      pick_toys: {
        Args: {
          p_age_months?: number
          p_gender?: string
          p_limit: number
          p_user_id: string
        }
        Returns: {
          place: number
          product_id: string
        }[]
      }
      pos_find_offline_customer: {
        Args: { p_phone: string }
        Returns: {
          active_bonus_balance: number
          first_name: string
          id: string
          last_name: string
          pending_bonus_balance: number
          phone: string
        }[]
      }
      process_confirmed_guest_checkout: {
        Args: { p_checkout_id: string }
        Returns: string
      }
      process_confirmed_order: { Args: { p_order_id: string }, Returns: string }
      process_order_return: {
        Args: { p_items: Json, p_order_id: string, p_reason?: string }
        Returns: Json
      }
      recalculate_pending_balances: { Args: never, Returns: string }
      product_search_volume_refresh: { Args: never, Returns: Json }
      safe_upsert_category_brand_seo: {
        Args: {
          p_brand_id: string
          p_category_id: string
          p_seo_description: string
          p_seo_h1: string
          p_seo_text: string
          p_seo_title: string
        }
        Returns: Json
      }
      search_orders_for_return: {
        Args: { p_limit?: number, p_query: string }
        Returns: Json
      }
      search_console_key_delete: { Args: never, Returns: undefined }
      search_console_key_get: { Args: never, Returns: Json }
      search_console_key_set: {
        Args: { p_admin: string, p_email: string, p_private_key: string }
        Returns: undefined
      }
      search_console_key_status: {
        Args: never
        Returns: {
          client_email: string
          updated_at: string
        }[]
      }
      search_brands: {
        Args: { p_limit?: number, p_query: string }
        Returns: {
          id: string
          name: string
          slug: string
        }[]
      }
      search_products: {
        Args: { p_limit?: number, p_query: string }
        Returns: {
          avg_rating: number
          bonus_points_award: number
          brand: Json
          category_id: string
          discount_percentage: number
          final_price: number
          id: string
          images: Json
          is_new: boolean
          name: string
          price: number
          rank: number
          review_count: number
          slug: string
          stock_quantity: number
        }[]
      }
      search_products_for_pos: {
        Args: { p_query: string }
        Returns: {
          barcode: string
          blur_placeholder: string
          bonus_points_award: number
          full_price: number
          id: string
          image_url: string
          name: string
          price: number
          stock_quantity: number
        }[]
      }
      site_health_storage: { Args: never, Returns: Json }
      site_watch_tick: { Args: never, Returns: number }
      submit_review_by_invite: {
        Args: {
          p_author_name?: string
          p_rating: number
          p_text: string
          p_token: string
        }
        Returns: string
      }
      supplier_offers_read_summary: { Args: never, Returns: Json }
      supplier_offers_summary: { Args: never, Returns: Json }
      telegram_secret_delete: { Args: { p_name: string }, Returns: undefined }
      telegram_secret_get: { Args: { p_name: string }, Returns: string }
      telegram_secret_set: {
        Args: { p_admin: string, p_name: string, p_value: string }
        Returns: undefined
      }
      telegram_secrets_status: {
        Args: never
        Returns: {
          name: string
          updated_at: string
        }[]
      }
      toggle_stock_alert: { Args: { p_product_id: string }, Returns: Json }
      validate_promo_code: {
        Args: { p_code: string, p_order_amount: number }
        Returns: Json
      }
      vercel_key_delete: { Args: never, Returns: undefined }
      vercel_key_get: { Args: never, Returns: Json }
      vercel_key_set: {
        Args: { p_admin: string, p_team_id: string, p_team_name: string, p_token: string }
        Returns: undefined
      }
      vercel_key_status: {
        Args: never
        Returns: {
          last4: string
          team_id: string
          team_name: string
          updated_at: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      attribute_filter: {
        slug: string | null
        option_ids: number[] | null
      }
      numeric_attribute_filter: {
        attribute_id: number | null
        min_value: number | null
        max_value: number | null
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
  | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
      & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
      ? R
      : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables']
    & DefaultSchema['Views'])
    ? (DefaultSchema['Tables']
      & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
        ? R
        : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
  | keyof DefaultSchema['Tables']
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
    Insert: infer I
  }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
  | keyof DefaultSchema['Tables']
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
    Update: infer U
  }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
  | keyof DefaultSchema['Enums']
  | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
  | keyof DefaultSchema['CompositeTypes']
  | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
