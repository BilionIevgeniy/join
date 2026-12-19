import { describe, expect, it } from 'vitest';
import { permissionsFor } from './permissions';

describe('permissionsFor', () => {
  it.each([
    ['an owner', { role: 'owner', isDemo: false } as const, [true, true, false]],
    ['a member', { role: 'member', isDemo: false } as const, [false, false, true]],
    ['a demo visitor', { role: 'owner', isDemo: true } as const, [false, false, false]],
    ['nobody without a workspace', null, [false, false, false]],
  ])('lets %s do what the database allows', (_who, workspace, [invite, remove, leave]) => {
    expect(permissionsFor(workspace)).toEqual({
      canInvite: invite,
      canRemoveMembers: remove,
      canLeave: leave,
    });
  });
});
