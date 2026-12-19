export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      contacts: {
        Row: {
          auth_user_id: string | null;
          color: string;
          created_at: string | null;
          email: string | null;
          first_name: string;
          id: string;
          initials: string;
          last_name: string;
          phone: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          auth_user_id?: string | null;
          color: string;
          created_at?: string | null;
          email?: string | null;
          first_name: string;
          id?: string;
          initials: string;
          last_name: string;
          phone?: string | null;
          workspace_id?: string;
        };
        Update: {
          auth_user_id?: string | null;
          color?: string;
          created_at?: string | null;
          email?: string | null;
          first_name?: string;
          id?: string;
          initials?: string;
          last_name?: string;
          phone?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contacts_member_fkey';
            columns: ['workspace_id', 'auth_user_id'];
            isOneToOne: false;
            referencedRelation: 'workspace_members';
            referencedColumns: ['workspace_id', 'user_id'];
          },
          {
            foreignKeyName: 'contacts_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      task_contacts: {
        Row: {
          contact_id: string;
          task_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id: string;
          task_id: string;
          workspace_id: string;
        };
        Update: {
          contact_id?: string;
          task_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'task_contacts_contact_fkey';
            columns: ['workspace_id', 'contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['workspace_id', 'id'];
          },
          {
            foreignKeyName: 'task_contacts_task_fkey';
            columns: ['workspace_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      tasks: {
        Row: {
          category: string;
          created_at: string | null;
          description: string | null;
          due_date: string | null;
          files: NonNullable<Json>;
          id: string;
          priority: string;
          status: string;
          subtasks: NonNullable<Json>;
          title: string;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          created_at?: string | null;
          description?: string | null;
          due_date?: string | null;
          files?: NonNullable<Json>;
          id?: string;
          priority?: string;
          status?: string;
          subtasks?: NonNullable<Json>;
          title: string;
          version?: number;
          workspace_id?: string;
        };
        Update: {
          category?: string;
          created_at?: string | null;
          description?: string | null;
          due_date?: string | null;
          files?: NonNullable<Json>;
          id?: string;
          priority?: string;
          status?: string;
          subtasks?: NonNullable<Json>;
          title?: string;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tasks_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      workspace_invitations: {
        Row: {
          answered_at: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string;
          status: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by: string;
          status?: string;
          workspace_id: string;
        };
        Update: {
          answered_at?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string;
          status?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'workspace_invitations_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      workspace_members: {
        Row: {
          joined_at: string;
          role: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          joined_at?: string;
          role?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          joined_at?: string;
          role?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'workspace_members_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      workspaces: {
        Row: {
          created_at: string;
          demo_user_id: string | null;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          demo_user_id?: string | null;
          id?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          demo_user_id?: string | null;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_invitation: { Args: { p_id: string }; Returns: string };
      create_task_with_contacts:
        | {
            Args: { contact_ids: string[]; task_data: Json };
            Returns: {
              category: string;
              created_at: string | null;
              description: string | null;
              due_date: string | null;
              files: NonNullable<Json>;
              id: string;
              priority: string;
              status: string;
              subtasks: NonNullable<Json>;
              title: string;
              version: number;
              workspace_id: string;
            };
            SetofOptions: {
              from: '*';
              to: 'tasks';
              isOneToOne: true;
              isSetofReturn: false;
            };
          }
        | {
            Args: { contact_ids: string[]; p_workspace_id: string; task_data: Json };
            Returns: {
              category: string;
              created_at: string | null;
              description: string | null;
              due_date: string | null;
              files: NonNullable<Json>;
              id: string;
              priority: string;
              status: string;
              subtasks: NonNullable<Json>;
              title: string;
              version: number;
              workspace_id: string;
            };
            SetofOptions: {
              from: '*';
              to: 'tasks';
              isOneToOne: true;
              isSetofReturn: false;
            };
          };
      decline_invitation: { Args: { p_id: string }; Returns: undefined };
      invite_member: { Args: { p_email: string; p_workspace_id: string }; Returns: undefined };
      leave_workspace: { Args: { p_workspace_id: string }; Returns: undefined };
      my_invitations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          expires_at: string;
          id: string;
          inviter_name: string;
          workspace_name: string;
        }[];
      };
      remove_member: { Args: { p_user_id: string; p_workspace_id: string }; Returns: undefined };
      update_task_with_contacts:
        | {
            Args: { contact_ids: string[]; p_task_id: string; task_data: Json };
            Returns: {
              category: string;
              created_at: string | null;
              description: string | null;
              due_date: string | null;
              files: NonNullable<Json>;
              id: string;
              priority: string;
              status: string;
              subtasks: NonNullable<Json>;
              title: string;
              version: number;
              workspace_id: string;
            };
            SetofOptions: {
              from: '*';
              to: 'tasks';
              isOneToOne: true;
              isSetofReturn: false;
            };
          }
        | {
            Args: {
              contact_ids: string[];
              expected_version: number;
              p_task_id: string;
              task_data: Json;
            };
            Returns: {
              category: string;
              created_at: string | null;
              description: string | null;
              due_date: string | null;
              files: NonNullable<Json>;
              id: string;
              priority: string;
              status: string;
              subtasks: NonNullable<Json>;
              title: string;
              version: number;
              workspace_id: string;
            };
            SetofOptions: {
              from: '*';
              to: 'tasks';
              isOneToOne: true;
              isSetofReturn: false;
            };
          };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
