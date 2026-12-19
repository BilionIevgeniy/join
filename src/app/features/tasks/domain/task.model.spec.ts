import { describe, expect, it } from 'vitest';
import { getCategoryModifierClass, getPriorityIconUrl } from './task.model';

describe('getPriorityIconUrl', () => {
  it('names the icon of the priority', () => {
    expect(getPriorityIconUrl('urgent')).toBe('urgent-prio-icon.svg');
  });
});

describe('getCategoryModifierClass', () => {
  it.each([
    ['User Story', 'task-card__category--user-story'],
    ['Technical Task', 'task-card__category--technical-task'],
  ] as const)('gives "%s" its class in the block', (category, className) => {
    expect(getCategoryModifierClass(category, 'task-card')).toBe(className);
  });
});
