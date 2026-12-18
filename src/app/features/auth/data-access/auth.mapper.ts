import { Database } from '@core/supabase/database.types';
import { Account } from '../domain/account.model';
import { CurrentUser } from '../domain/current-user.model';

export type OwnContactRow = Pick<
  Database['public']['Tables']['contacts']['Row'],
  'id' | 'first_name' | 'last_name' | 'color' | 'initials'
>;

/** @param user - The part of a Supabase Auth user that the app needs. */
export function toAccount(user: { id: string; is_anonymous?: boolean }): Account {
  return { id: user.id, isAnonymous: user.is_anonymous === true };
}

export function toCurrentUser(row: OwnContactRow): CurrentUser {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    color: row.color,
    initials: row.initials,
  };
}
