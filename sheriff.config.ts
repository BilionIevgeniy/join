import { sameTag, SheriffConfig } from '@sheriff-arch/sheriff-core';

// The boundaries of context/architecture-rules.md (ADR 0009), checked by `npm run lint`.
// Every folder below is a module with tags; an import between modules has to be allowed for
// each tag of the importing module: `feature:*` decides the direction, `role:*` the layer.

type RuleMatcherFn = Extract<SheriffConfig['depRules'][string], (...args: never[]) => unknown>;

/** Another folder of the same feature, but not through the feature's own index.ts. */
const ownFeature: RuleMatcherFn = ({ from, to, toTags }) =>
  from === to && !toTags.includes('role:api');

/** Lower features through their index.ts. */
function entriesOf(...features: string[]): RuleMatcherFn {
  return ({ to, toTags }) =>
    toTags.includes('role:api') && features.some((feature) => to === `feature:${feature}`);
}

/** The components of a lower feature; only for a feature that has a ui/index.ts. */
function componentsOf(feature: string): RuleMatcherFn {
  return ({ to, toTags }) => toTags.includes('role:ui') && to === `feature:${feature}`;
}

const CORE_WITHOUT_SUPABASE = ['core:config', 'core:navigation', 'core:time'];

export const config: SheriffConfig = {
  enableBarrelLess: true,
  modules: {
    'src/app/core/<area>': 'core:<area>',
    'src/app/shared/<layer>': 'shared:<layer>',
    'src/app/shell': 'shell',
    'src/app/features/<feature>': ['feature:<feature>', 'role:api'],
    'src/app/features/<feature>/<role>': ['feature:<feature>', 'role:<role>'],
  },
  depRules: {
    // main.ts and the app files: the only place that imports pages.
    root: ['core:*', 'shared:*', 'shell', 'role:api', 'role:pages'],
    noTag: [],

    'core:*': [sameTag, 'core:config', 'shared:util'],
    'shared:util': [],
    'shared:ui': ['shared:util'],
    shell: ['shared:*', ...CORE_WITHOUT_SUPABASE, 'role:api', componentsOf('workspaces')],

    // Rule 3, the direction between features. A new feature needs a line here, or the lint fails.
    'feature:auth': [ownFeature, 'core:*', 'shared:*'],
    'feature:workspaces': [ownFeature, entriesOf('auth'), 'core:*', 'shared:*'],
    'feature:contacts': [ownFeature, entriesOf('workspaces', 'auth'), 'core:*', 'shared:*'],
    'feature:tasks': [
      ownFeature,
      entriesOf('contacts', 'workspaces', 'auth'),
      'core:*',
      'shared:*',
    ],
    'feature:board': [
      ownFeature,
      entriesOf('tasks', 'contacts', 'auth'),
      componentsOf('tasks'),
      'core:*',
      'shared:*',
    ],
    'feature:summary': [ownFeature, entriesOf('tasks', 'auth'), 'core:*', 'shared:*'],
    'feature:legal': [ownFeature, 'core:*', 'shared:*'],

    // The role table. `role:api` as a target is a lower feature: ownFeature refuses the own one.
    'role:api': ['role:data-access', 'role:domain', 'role:guards'],
    'role:pages': [
      'role:data-access',
      'role:domain',
      'role:ui',
      'role:api',
      'shared:*',
      ...CORE_WITHOUT_SUPABASE,
    ],
    'role:ui': ['role:domain', 'role:ui', 'role:api', 'shared:*'],
    'role:data-access': ['role:domain', 'role:api', 'core:*', 'shared:*'],
    'role:domain': ['role:api', 'shared:util'],
    'role:guards': ['role:data-access', 'core:navigation'],
  },
};
