export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      bookable_items: {
        Row: {
          booking_url: string;
          building_slug: string | null;
          capacity: number | null;
          floor: number | null;
          grouping: string | null;
          instance: string;
          is_listed: boolean;
          kind: string;
          libcal_item_id: number;
          lid: number;
          location_name: string | null;
          room_number: string | null;
          room_zone_id: string | null;
          space_id: string | null;
          thumbnail_url: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          booking_url: string;
          building_slug?: string | null;
          capacity?: number | null;
          floor?: number | null;
          grouping?: string | null;
          instance: string;
          is_listed?: boolean;
          kind: string;
          libcal_item_id: number;
          lid: number;
          location_name?: string | null;
          room_number?: string | null;
          room_zone_id?: string | null;
          space_id?: string | null;
          thumbnail_url?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          booking_url?: string;
          building_slug?: string | null;
          capacity?: number | null;
          floor?: number | null;
          grouping?: string | null;
          instance?: string;
          is_listed?: boolean;
          kind?: string;
          libcal_item_id?: number;
          lid?: number;
          location_name?: string | null;
          room_number?: string | null;
          room_zone_id?: string | null;
          space_id?: string | null;
          thumbnail_url?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookable_items_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "bookable_items_room_zone_id_fkey";
            columns: ["room_zone_id"];
            isOneToOne: false;
            referencedRelation: "room_zones";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookable_items_space_id_fkey";
            columns: ["space_id"];
            isOneToOne: false;
            referencedRelation: "spaces";
            referencedColumns: ["id"];
          },
        ];
      };
      building_entrances: {
        Row: {
          accessible: boolean;
          automatic: boolean;
          building_name: string | null;
          building_record_number: string | null;
          building_slug: string | null;
          floor_label: string | null;
          fo_object_id: number | null;
          id: string;
          keypad: boolean;
          lat: number;
          lng: number;
          location_description: string | null;
          notes: string | null;
          source: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accessible: boolean;
          automatic: boolean;
          building_name?: string | null;
          building_record_number?: string | null;
          building_slug?: string | null;
          floor_label?: string | null;
          fo_object_id?: number | null;
          id: string;
          keypad?: boolean;
          lat: number;
          lng: number;
          location_description?: string | null;
          notes?: string | null;
          source?: string;
          updated_at?: string;
        };
        Update: {
          accessible?: boolean;
          automatic?: boolean;
          building_name?: string | null;
          building_record_number?: string | null;
          building_slug?: string | null;
          floor_label?: string | null;
          fo_object_id?: number | null;
          id?: string;
          keypad?: boolean;
          lat?: number;
          lng?: number;
          location_description?: string | null;
          notes?: string | null;
          source?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "building_entrances_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
        ];
      };
      building_popular_times: {
        Row: {
          building_slug: string;
          busyness: number;
          fetched_at: string;
          hour: number;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          building_slug: string;
          busyness: number;
          fetched_at: string;
          hour: number;
          weekday: number;
        };
        Update: {
          building_slug?: string;
          busyness?: number;
          fetched_at?: string;
          hour?: number;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "building_popular_times_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
        ];
      };
      buildings: {
        Row: {
          acronym: string | null;
          address: string | null;
          campus: string | null;
          category: string | null;
          elevator_access: string | null;
          extra: NonNullable<Json>;
          floors: number | null;
          footprint: Json | null;
          lat: number | null;
          lng: number | null;
          name: string;
          official_id: string | null;
          ramp_access: string | null;
          short_name: string | null;
          slug: string;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          acronym?: string | null;
          address?: string | null;
          campus?: string | null;
          category?: string | null;
          elevator_access?: string | null;
          extra?: NonNullable<Json>;
          floors?: number | null;
          footprint?: Json | null;
          lat?: number | null;
          lng?: number | null;
          name: string;
          official_id?: string | null;
          ramp_access?: string | null;
          short_name?: string | null;
          slug: string;
          website?: string | null;
        };
        Update: {
          acronym?: string | null;
          address?: string | null;
          campus?: string | null;
          category?: string | null;
          elevator_access?: string | null;
          extra?: NonNullable<Json>;
          floors?: number | null;
          footprint?: Json | null;
          lat?: number | null;
          lng?: number | null;
          name?: string;
          official_id?: string | null;
          ramp_access?: string | null;
          short_name?: string | null;
          slug?: string;
          website?: string | null;
        };
        Relationships: [];
      };
      classroom_characteristics: {
        Row: {
          category: string;
          description: string | null;
          feature_match: string | null;
          glossary_anchor: string | null;
          label: string;
          page_label: string | null;
          space_feature: Database["public"]["Enums"]["space_feature"] | null;
          value: string;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          description?: string | null;
          feature_match?: string | null;
          glossary_anchor?: string | null;
          label: string;
          page_label?: string | null;
          space_feature?: Database["public"]["Enums"]["space_feature"] | null;
          value: string;
        };
        Update: {
          category?: string;
          description?: string | null;
          feature_match?: string | null;
          glossary_anchor?: string | null;
          label?: string;
          page_label?: string | null;
          space_feature?: Database["public"]["Enums"]["space_feature"] | null;
          value?: string;
        };
        Relationships: [];
      };
      classroom_meetings: {
        Row: {
          building_code: string;
          building_slug: string | null;
          course: string;
          cross_listed: string[];
          ends: string;
          first_day: string;
          id: number;
          last_day: string;
          room_code: string;
          room_number: string;
          section: string;
          source: string;
          starts: string;
          title: string | null;
          weekdays: number[];
        };
        ComputedFields: never;
        Insert: {
          building_code: string;
          building_slug?: string | null;
          course: string;
          cross_listed?: string[];
          ends: string;
          first_day: string;
          id?: never;
          last_day: string;
          room_code: string;
          room_number: string;
          section: string;
          source?: string;
          starts: string;
          title?: string | null;
          weekdays: number[];
        };
        Update: {
          building_code?: string;
          building_slug?: string | null;
          course?: string;
          cross_listed?: string[];
          ends?: string;
          first_day?: string;
          id?: never;
          last_day?: string;
          room_code?: string;
          room_number?: string;
          section?: string;
          source?: string;
          starts?: string;
          title?: string | null;
          weekdays?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "classroom_meetings_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
        ];
      };
      classrooms: {
        Row: {
          address: string | null;
          building_code: string | null;
          building_match: string | null;
          building_name: string;
          building_official_id: string;
          building_slug: string | null;
          characteristics: string[];
          features: Database["public"]["Enums"]["space_feature"][];
          fetched_on: string;
          floor_label: string | null;
          floor_map_url: string | null;
          layout_pdf_url: string | null;
          mclassrooms_id: number;
          notes: string | null;
          notes_updated_on: string | null;
          page_url: string;
          panorama_url: string | null;
          photos: Json;
          room_code: string;
          room_number: string | null;
          schedule_url: string | null;
          scheduling_contact: Json | null;
          school_or_college: string | null;
          seats: number | null;
          support_contact: Json | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          building_code?: string | null;
          building_match?: string | null;
          building_name: string;
          building_official_id: string;
          building_slug?: string | null;
          characteristics?: string[];
          features?: Database["public"]["Enums"]["space_feature"][];
          fetched_on: string;
          floor_label?: string | null;
          floor_map_url?: string | null;
          layout_pdf_url?: string | null;
          mclassrooms_id: number;
          notes?: string | null;
          notes_updated_on?: string | null;
          page_url: string;
          panorama_url?: string | null;
          photos?: Json;
          room_code: string;
          room_number?: string | null;
          schedule_url?: string | null;
          scheduling_contact?: Json | null;
          school_or_college?: string | null;
          seats?: number | null;
          support_contact?: Json | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          building_code?: string | null;
          building_match?: string | null;
          building_name?: string;
          building_official_id?: string;
          building_slug?: string | null;
          characteristics?: string[];
          features?: Database["public"]["Enums"]["space_feature"][];
          fetched_on?: string;
          floor_label?: string | null;
          floor_map_url?: string | null;
          layout_pdf_url?: string | null;
          mclassrooms_id?: number;
          notes?: string | null;
          notes_updated_on?: string | null;
          page_url?: string;
          panorama_url?: string | null;
          photos?: Json;
          room_code?: string;
          room_number?: string | null;
          schedule_url?: string | null;
          scheduling_contact?: Json | null;
          school_or_college?: string | null;
          seats?: number | null;
          support_contact?: Json | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "classrooms_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
        ];
      };
      favorites: {
        Row: {
          building_slug: string | null;
          created_at: string;
          id: number;
          is_demo: boolean;
          position: number;
          space_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          building_slug?: string | null;
          created_at?: string;
          id?: never;
          is_demo?: boolean;
          position?: number;
          space_id?: string | null;
          user_id?: string;
        };
        Update: {
          building_slug?: string | null;
          created_at?: string;
          id?: never;
          is_demo?: boolean;
          position?: number;
          space_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "favorites_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "favorites_space_id_fkey";
            columns: ["space_id"];
            isOneToOne: false;
            referencedRelation: "spaces";
            referencedColumns: ["id"];
          },
        ];
      };
      floor_alignments: {
        Row: {
          aligned_at: string;
          aligned_by: string;
          corners: Json;
          height: number;
          sha256: string;
          sheet: string;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          aligned_at?: string;
          aligned_by: string;
          corners: Json;
          height: number;
          sha256: string;
          sheet: string;
          width: number;
        };
        Update: {
          aligned_at?: string;
          aligned_by?: string;
          corners?: Json;
          height?: number;
          sha256?: string;
          sheet?: string;
          width?: number;
        };
        Relationships: [];
      };
      floor_plans: {
        Row: {
          building_slug: string;
          corners: Json | null;
          floor_label: string | null;
          floor_number: number;
          height: number;
          id: string;
          image_path: string;
          is_listed: boolean;
          mask_path: string;
          mprint_tag: string;
          source_sha256: string;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          building_slug: string;
          corners?: Json | null;
          floor_label?: string | null;
          floor_number: number;
          height: number;
          id?: string;
          image_path: string;
          is_listed?: boolean;
          mask_path: string;
          mprint_tag: string;
          source_sha256: string;
          width: number;
        };
        Update: {
          building_slug?: string;
          corners?: Json | null;
          floor_label?: string | null;
          floor_number?: number;
          height?: number;
          id?: string;
          image_path?: string;
          is_listed?: boolean;
          mask_path?: string;
          mprint_tag?: string;
          source_sha256?: string;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: "floor_plans_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
        ];
      };
      google_places: {
        Row: {
          address: string | null;
          building_slug: string;
          data_cid: string | null;
          data_id: string | null;
          extensions: NonNullable<Json>;
          fetched_at: string;
          hours_last_updated: string | null;
          lat: number | null;
          lng: number | null;
          located_in: string | null;
          name: string;
          phone: string | null;
          place_id: string;
          rating: number | null;
          review_count: number | null;
          review_topics: NonNullable<Json>;
          types: string[];
          typical_time_spent: string | null;
          unsupported_extensions: NonNullable<Json>;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          building_slug: string;
          data_cid?: string | null;
          data_id?: string | null;
          extensions?: NonNullable<Json>;
          fetched_at: string;
          hours_last_updated?: string | null;
          lat?: number | null;
          lng?: number | null;
          located_in?: string | null;
          name: string;
          phone?: string | null;
          place_id: string;
          rating?: number | null;
          review_count?: number | null;
          review_topics?: NonNullable<Json>;
          types?: string[];
          typical_time_spent?: string | null;
          unsupported_extensions?: NonNullable<Json>;
          website?: string | null;
        };
        Update: {
          address?: string | null;
          building_slug?: string;
          data_cid?: string | null;
          data_id?: string | null;
          extensions?: NonNullable<Json>;
          fetched_at?: string;
          hours_last_updated?: string | null;
          lat?: number | null;
          lng?: number | null;
          located_in?: string | null;
          name?: string;
          phone?: string | null;
          place_id?: string;
          rating?: number | null;
          review_count?: number | null;
          review_topics?: NonNullable<Json>;
          types?: string[];
          typical_time_spent?: string | null;
          unsupported_extensions?: NonNullable<Json>;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "google_places_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: true;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
        ];
      };
      opening_hours: {
        Row: {
          access: string;
          building_slug: string | null;
          closes: string | null;
          id: string;
          label: string | null;
          opens: string | null;
          source: string;
          source_url: string | null;
          space_id: string | null;
          valid_from: string;
          valid_until: string;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          access?: string;
          building_slug?: string | null;
          closes?: string | null;
          id?: string;
          label?: string | null;
          opens?: string | null;
          source: string;
          source_url?: string | null;
          space_id?: string | null;
          valid_from: string;
          valid_until: string;
          weekday: number;
        };
        Update: {
          access?: string;
          building_slug?: string | null;
          closes?: string | null;
          id?: string;
          label?: string | null;
          opens?: string | null;
          source?: string;
          source_url?: string | null;
          space_id?: string | null;
          valid_from?: string;
          valid_until?: string;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "opening_hours_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "opening_hours_space_id_fkey";
            columns: ["space_id"];
            isOneToOne: false;
            referencedRelation: "spaces";
            referencedColumns: ["id"];
          },
        ];
      };
      photos: {
        Row: {
          alt: string;
          building_slug: string | null;
          created_at: string;
          credit: string;
          floor: number | null;
          heading: number | null;
          height: number;
          id: string;
          is_listed: boolean;
          kind: string;
          lat: number | null;
          license: string;
          lng: number | null;
          path_prefix: string;
          room_number: string | null;
          sort_order: number;
          source_url: string | null;
          space_id: string | null;
          updated_at: string;
          uploaded: boolean;
          uploaded_by: string | null;
          width: number;
          widths: number[];
        };
        ComputedFields: never;
        Insert: {
          alt: string;
          building_slug?: string | null;
          created_at?: string;
          credit: string;
          floor?: number | null;
          heading?: number | null;
          height: number;
          id?: string;
          is_listed?: boolean;
          kind?: string;
          lat?: number | null;
          license: string;
          lng?: number | null;
          path_prefix: string;
          room_number?: string | null;
          sort_order?: number;
          source_url?: string | null;
          space_id?: string | null;
          updated_at?: string;
          uploaded_by?: string | null;
          width: number;
          widths: number[];
        };
        Update: {
          alt?: string;
          building_slug?: string | null;
          created_at?: string;
          credit?: string;
          floor?: number | null;
          heading?: number | null;
          height?: number;
          id?: string;
          is_listed?: boolean;
          kind?: string;
          lat?: number | null;
          license?: string;
          lng?: number | null;
          path_prefix?: string;
          room_number?: string | null;
          sort_order?: number;
          source_url?: string | null;
          space_id?: string | null;
          updated_at?: string;
          uploaded_by?: string | null;
          width?: number;
          widths?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "photos_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "photos_space_id_fkey";
            columns: ["space_id"];
            isOneToOne: false;
            referencedRelation: "spaces";
            referencedColumns: ["id"];
          },
        ];
      };
      printers: {
        Row: {
          building_name: string | null;
          building_record_number: string | null;
          building_slug: string | null;
          card_reader: boolean;
          color: boolean;
          copier: boolean;
          display_name: string;
          floor: number | null;
          floor_label: string | null;
          floor_map: string | null;
          floor_map_x: number | null;
          floor_map_y: number | null;
          id: number;
          mprint_name: string;
          notes: string | null;
          poster: boolean;
          price: number | null;
          price_unit: string | null;
          room_number: string | null;
          source: string;
          staple: boolean;
          tabloid: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          building_name?: string | null;
          building_record_number?: string | null;
          building_slug?: string | null;
          card_reader?: boolean;
          color?: boolean;
          copier?: boolean;
          display_name: string;
          floor?: number | null;
          floor_label?: string | null;
          floor_map?: string | null;
          floor_map_x?: number | null;
          floor_map_y?: number | null;
          id?: never;
          mprint_name: string;
          notes?: string | null;
          poster?: boolean;
          price?: number | null;
          price_unit?: string | null;
          room_number?: string | null;
          source?: string;
          staple?: boolean;
          tabloid?: boolean;
          updated_at?: string;
        };
        Update: {
          building_name?: string | null;
          building_record_number?: string | null;
          building_slug?: string | null;
          card_reader?: boolean;
          color?: boolean;
          copier?: boolean;
          display_name?: string;
          floor?: number | null;
          floor_label?: string | null;
          floor_map?: string | null;
          floor_map_x?: number | null;
          floor_map_y?: number | null;
          id?: never;
          mprint_name?: string;
          notes?: string | null;
          poster?: boolean;
          price?: number | null;
          price_unit?: string | null;
          room_number?: string | null;
          source?: string;
          staple?: boolean;
          tabloid?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "printers_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
        ];
      };
      room_zones: {
        Row: {
          bbox: number[];
          centroid_x: number;
          centroid_y: number;
          floor_plan_id: string;
          id: string;
          mask_index: number;
          name: string | null;
          room_number: string;
          space_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          bbox: number[];
          centroid_x: number;
          centroid_y: number;
          floor_plan_id: string;
          id?: string;
          mask_index: number;
          name?: string | null;
          room_number: string;
          space_id?: string | null;
        };
        Update: {
          bbox?: number[];
          centroid_x?: number;
          centroid_y?: number;
          floor_plan_id?: string;
          id?: string;
          mask_index?: number;
          name?: string | null;
          room_number?: string;
          space_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "room_zones_floor_plan_id_fkey";
            columns: ["floor_plan_id"];
            isOneToOne: false;
            referencedRelation: "floor_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "room_zones_space_id_fkey";
            columns: ["space_id"];
            isOneToOne: false;
            referencedRelation: "spaces";
            referencedColumns: ["id"];
          },
        ];
      };
      space_locations: {
        Row: {
          area: Json | null;
          created_at: string;
          created_by: string | null;
          floor: number;
          id: string;
          room_number: string | null;
          space_id: string;
        };
        ComputedFields: never;
        Insert: {
          area?: Json | null;
          created_at?: string;
          created_by?: string | null;
          floor: number;
          id?: string;
          room_number?: string | null;
          space_id: string;
        };
        Update: {
          area?: Json | null;
          created_at?: string;
          created_by?: string | null;
          floor?: number;
          id?: string;
          room_number?: string | null;
          space_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "space_locations_space_id_fkey";
            columns: ["space_id"];
            isOneToOne: false;
            referencedRelation: "spaces";
            referencedColumns: ["id"];
          },
        ];
      };
      spaces: {
        Row: {
          building_slug: string;
          capacity: number | null;
          description: string | null;
          edited_fields: string[];
          features: Database["public"]["Enums"]["space_feature"][];
          floor: number | null;
          floor_label: string | null;
          id: string;
          image_alt: string | null;
          image_url: string | null;
          is_listed: boolean;
          lat: number | null;
          light_level: Database["public"]["Enums"]["light_level"] | null;
          lng: number | null;
          name: string;
          noise_level: Database["public"]["Enums"]["noise_level"] | null;
          short_name: string | null;
          slug: string;
          source: Database["public"]["Enums"]["space_source"];
          source_url: string | null;
          summary: string | null;
          updated_at: string;
          waitz_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          building_slug: string;
          capacity?: number | null;
          description?: string | null;
          edited_fields?: string[];
          features?: Database["public"]["Enums"]["space_feature"][];
          floor?: number | null;
          floor_label?: string | null;
          id?: string;
          image_alt?: string | null;
          image_url?: string | null;
          is_listed?: boolean;
          lat?: number | null;
          light_level?: Database["public"]["Enums"]["light_level"] | null;
          lng?: number | null;
          name: string;
          noise_level?: Database["public"]["Enums"]["noise_level"] | null;
          short_name?: string | null;
          slug: string;
          source: Database["public"]["Enums"]["space_source"];
          source_url?: string | null;
          summary?: string | null;
          updated_at?: string;
          waitz_id?: string | null;
        };
        Update: {
          building_slug?: string;
          capacity?: number | null;
          description?: string | null;
          edited_fields?: string[];
          features?: Database["public"]["Enums"]["space_feature"][];
          floor?: number | null;
          floor_label?: string | null;
          id?: string;
          image_alt?: string | null;
          image_url?: string | null;
          is_listed?: boolean;
          lat?: number | null;
          light_level?: Database["public"]["Enums"]["light_level"] | null;
          lng?: number | null;
          name?: string;
          noise_level?: Database["public"]["Enums"]["noise_level"] | null;
          short_name?: string | null;
          slug?: string;
          source?: Database["public"]["Enums"]["space_source"];
          source_url?: string | null;
          summary?: string | null;
          updated_at?: string;
          waitz_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "spaces_building_slug_fkey";
            columns: ["building_slug"];
            isOneToOne: false;
            referencedRelation: "buildings";
            referencedColumns: ["slug"];
          },
        ];
      };
      user_settings: {
        Row: {
          settings: NonNullable<Json>;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          settings?: NonNullable<Json>;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          settings?: NonNullable<Json>;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      floor_alignment_authors: {
        Args: never;
        Returns: {
          aligned_by: string;
          sheet: string;
        }[];
      };
      photo_uploaders: {
        Args: { photo_ids: string[] };
        Returns: {
          id: string;
          uploaded_by: string;
        }[];
      };
      check_in_overview: {
        Args: { since?: string; target_kind: string };
        Returns: {
          check_in_count: number;
          ease_of_focus_median: number;
          last_at: string;
          target_id: string;
          typical_light: Database["public"]["Enums"]["light_level"];
          typical_noise: Database["public"]["Enums"]["noise_level"];
        }[];
      };
      check_in_summary: {
        Args: { since?: string; target_id: string; target_kind: string };
        Returns: Json;
      };
      classroom_availability: {
        Args: { as_of?: string };
        Returns: {
          building_slug: string;
          busy_until: string;
          current_course: string;
          free_until: string;
          in_class: boolean;
          room_code: string;
          room_number: string;
        }[];
      };
      hook_before_user_created: { Args: { event: Json }; Returns: Json };
      delete_my_account: { Args: never; Returns: undefined };
      is_admin: { Args: never; Returns: boolean };
      my_check_in_history: {
        Args: never;
        Returns: {
          check_in_count: number;
          last_visited_on: string;
          target_id: string;
          target_kind: string;
        }[];
      };
      submit_check_in: {
        Args: {
          busyness?: Database["public"]["Enums"]["busyness_level"];
          ease_of_focus?: number;
          features?: Database["public"]["Enums"]["space_feature"][];
          light?: Database["public"]["Enums"]["light_level"];
          natural_light?: boolean;
          noise?: Database["public"]["Enums"]["noise_level"];
          target_id: string;
          target_kind: string;
          visited_at?: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      busyness_level: "empty" | "some_seats" | "half_full" | "mostly_full" | "packed";
      light_level: "dim" | "moderate" | "bright";
      noise_level: "quiet" | "low_noise" | "conversational" | "loud";
      space_feature:
        | "natural_light"
        | "wheelchair_accessible"
        | "all_gender_restroom_on_floor"
        | "whiteboards"
        | "bookable"
        | "external_monitors"
        | "outlets"
        | "computers"
        | "printing"
        | "scanners"
        | "group_rooms";
      space_source: "um_library" | "mguide" | "manual";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      busyness_level: ["empty", "some_seats", "half_full", "mostly_full", "packed"],
      light_level: ["dim", "moderate", "bright"],
      noise_level: ["quiet", "low_noise", "conversational", "loud"],
      space_feature: [
        "natural_light",
        "wheelchair_accessible",
        "all_gender_restroom_on_floor",
        "whiteboards",
        "bookable",
        "external_monitors",
        "outlets",
        "computers",
        "printing",
        "scanners",
        "group_rooms",
      ],
      space_source: ["um_library", "mguide", "manual"],
    },
  },
} as const;
