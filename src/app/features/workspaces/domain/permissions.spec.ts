import { describe, expect, it } from 'vitest';
import { permissionsFor } from './permissions';

describe('permissionsFor', () => {
  it.each([
    ['an owner', { role: 'owner', isDemo: false } as const, true, false],
    ['a member', { role: 'member', isDemo: false } as const, false, true],
    ['a demo visitor', { role: 'owner', isDemo: true } as const, false, false],
    ['nobody without a workspace', null, false, false],
  ])('lets %s do what the database allows', (_who, workspace, canManage, canLeave) => {
    expect(permissionsFor(workspace)).toEqual({
      canInvite: canManage,
      canRemoveMembers: canManage,
      canRename: canManage,
      canDelete: canManage,
      canTransfer: canManage,
      canLeave,
    });
  });
});
