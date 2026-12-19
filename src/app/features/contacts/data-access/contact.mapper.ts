import { Database } from '@core/supabase/database.types';
import { generateAvatarColor, generateInitials } from '../domain/contact-avatar';
import { Contact, ContactDraft } from '../domain/contact.model';

type ContactTable = Database['public']['Tables']['contacts'];
export type ContactRow = ContactTable['Row'];

export function toContact(row: ContactRow): Contact {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    color: row.color,
    initials: row.initials,
    authUserId: row.auth_user_id,
  };
}

/** A new contact; its color is chosen here once and never changes with the name. */
export function toContactInsert(workspaceId: string, draft: ContactDraft): ContactTable['Insert'] {
  return {
    ...toColumns(draft),
    workspace_id: workspaceId,
    color: generateAvatarColor(draft.firstName),
  };
}

export function toContactUpdate(draft: ContactDraft): ContactTable['Update'] {
  return toColumns(draft);
}

function toColumns(draft: ContactDraft) {
  return {
    first_name: draft.firstName,
    last_name: draft.lastName,
    email: draft.email,
    phone: draft.phone,
    initials: generateInitials(draft.firstName, draft.lastName),
  };
}
