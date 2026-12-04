// Canonical tags for narrative articles. Blog posts use their own frontmatter
// tags, which are merged by topic URL instead of being copied here.
/** @type {Record<string, string[]>} */
export const articleTopics = {
  'tutorials/amxx-bounded-text-buffer': ["Pawn", "Getting started"],
  'tutorials/amxx-before-your-first-plugin': ['Getting started', 'Tooling', 'Documentation'],
  'tutorials/amxx-command-arguments': ['Pawn', 'Console commands'],
  'tutorials/amxx-count-death-messages': ['Pawn', 'Game messages'],
  'tutorials/amxx-first-map-plugin': ['Getting started', 'Lifecycle'],
  'tutorials/amxx-first-plugin': ['Getting started', 'Pawn', 'Compilation'],
  'tutorials/amxx-first-view-vectors': ['Getting started', 'Pawn', 'Vectors and angles'],
  'concepts/goldsrc-vectors-and-angle-units': ['GoldSrc', 'Pawn', 'Vectors and angles'],
  'concepts/goldsrc-custom-weapon-evolution': ['GoldSrc', 'Pawn', 'Plugin architecture'],
  'concepts/goldsrc-weaponlist-inventory-hud': ['Pawn', 'Game messages', 'HUD'],
  'concepts/amxx-snowball-weapon-identity': ['Pawn', 'Game messages', 'HUD'],
  'concepts/hedgehog-fog-zombie-panic-sprite-crosshair': ['Pawn', 'Game messages', 'HUD'],
  'concepts/hedgehog-fog-zombie-panic-objective-markers': ['Pawn', 'Entities', 'HUD'],
  'concepts/amxx-nova-pawn-compiler': ['Pawn', 'Compilation', 'Tooling'],
  'concepts/amxx-map-manager-time-window-lists': ['Pawn', 'Configuration', 'Lifecycle'],
  'concepts/amxx-map-manager-graphical-vote': ['Pawn', 'Engine hooks', 'Plugin architecture'],
  'concepts/amxx-client-signals-and-moderation': ['Pawn', 'Engine hooks', 'Server administration'],
  'concepts/amxx-box-with-boxes-world-space-editor': ['GoldSrc', 'Entities', 'Vectors and angles'],
  'concepts/next21-kart-racing-checkpoint-state': ['Pawn', 'Plugin architecture', 'Lifecycle'],
  'concepts/next21-lifebar-per-viewer-sprites': ['Pawn', 'Engine hooks', 'Entities'],
  'concepts/amxx-mapbalance-round-layouts': ['Pawn', 'Plugin architecture', 'Lifecycle'],
  'concepts/amxx-blockmaker-necro': ['Pawn', 'Entities', 'Plugin architecture'],
  'concepts/amxx-modern-blockmaker-editors': ['Pawn', 'Entities', 'Configuration'],
  'concepts/amxx-map-manager-online-checker': ['Pawn', 'Lifecycle', 'ConVars'],
  'concepts/hedgehog-fog-modding-kit-entity-lifecycle': ['Pawn', 'Entities', 'Lifecycle'],
  'concepts/hedgehog-fog-zombie-panic-infection-events': ['Pawn', 'Engine hooks', 'Lifecycle'],
  'guides/goldsrc-monitor-plugin-debugging': ['GoldSrc', 'Tooling', 'Entities'],
  'concepts/amxx-grab-depth-and-movement': ['Pawn', 'Vectors and angles', 'Entities'],
  'concepts/amxx-third-person-camera-collision': ['Pawn', 'Vectors and angles', 'Entities'],
  'concepts/regamedll-entity-classes': ['GoldSrc', 'Entities', 'Engine hooks'],
  'concepts/regamedll-entity-factory-index': ['GoldSrc', 'Entities'],
  'guides/amxx-shortest-yaw-turn': ['Pawn', 'Vectors and angles'],
  'guides/amxx-check-hull-clearance': ['Pawn', 'Vectors and angles', 'Entities'],
  'guides/amxx-choose-entity-base-class': ['Pawn', 'Entities', 'Engine hooks'],
  'guides/amxx-pick-or-place-at-crosshair': ['Pawn', 'Vectors and angles', 'Entities'],
  'guides/amxx-local-offsets-and-view-cones': ['Pawn', 'Vectors and angles', 'Entities'],
  'guides/goldsrc-choose-vector-angle-apis': ['GoldSrc', 'Vectors and angles', 'Engine hooks'],
  'tutorials/amxx-first-engine-and-game-dll-calls': ['Getting started', 'Pawn', 'Engine hooks'],
  'tutorials/amxx-vscode-workflow': ['Pawn', 'Tooling', 'Compilation'],
  'tutorials/amxx-watch-a-setting': ['Pawn', 'ConVars'],
  'tutorials/metamod-cpp-setup': ['Getting started', 'Metamod', 'Compilation'],
  'tutorials/metamod-first-plugin': ['Getting started', 'Metamod', 'Compilation'],
  'tutorials/metamod-observe-first-map-callback': ['Getting started', 'Metamod', 'Engine hooks'],
  'tutorials/amxx-check-plugin-startup-order': ["Getting started", "Lifecycle", "Pawn"],
  'tutorials/amxx-compare-output-destinations': ["Getting started", "Console commands", "Diagnostics"],
  'tutorials/amxx-first-hud-message': ["Getting started", "HUD", "GoldSrc"],
  'tutorials/amxx-first-pawn-condition': ["Pawn", "Getting started", "Console commands"],
  'tutorials/amxx-fix-first-compiler-warning': ["Pawn", "Compilation", "Diagnostics"],
  'tutorials/amxx-show-configured-message': ["Getting started", "ConVars", "Console commands"],
  'tutorials/goldsrc-start-a-private-half-life-server': ["GoldSrc", "Getting started", "Tooling"],

  'guides/amxx-fix-missing-include': ["Pawn", "Compilation", "Diagnostics"],
  'guides/amxx-cache-hot-hook-inputs': ['Performance', 'Engine hooks', 'ConVars'],
  'guides/amxx-check-http-response': ['HTTP', 'Asynchronous work', 'Diagnostics'],
  'guides/amxx-close-file-handles': ['Resource ownership', 'File I/O'],
  'guides/amxx-debugger-guide': ['Pawn', 'Tooling', 'Diagnostics'],
  'guides/amxx-easy-http-post-to-player': ['HTTP', 'Player sessions', 'Asynchronous work'],
  'guides/amxx-find-entity-under-crosshair': ['Entities', 'Engine hooks'],
  'guides/amxx-replace-pdata-offsets': ['Pawn', 'Entities', 'Migration'],
  'concepts/amxx-fakemeta-entity-gamedata': ['Pawn', 'Entities', 'Engine hooks'],
  'guides/amxx-fakemeta-ham-returns': ['Pawn', 'Engine hooks', 'Diagnostics'],
  'guides/goldsrc-trace-fakemeta-ham-calls': ['GoldSrc', 'Engine hooks', 'Diagnostics'],
  'guides/amxx-flush-round-stats': ['Performance', 'Asynchronous work'],
  'guides/amxx-menu-handle-lifetime': ['Menus', 'Resource ownership', 'Player sessions'],
  'guides/amxx-migrate-182-to-110': ['Pawn', 'Compilation', 'Migration'],
  'guides/amxx-module-resource-cleanup': ['Resource ownership', 'HTTP', 'Asynchronous work'],
  'guides/amxx-mrcatoff-extension': ['Pawn', 'Tooling'],
  'guides/amxx-plugin-wont-load': ['Diagnostics', 'Getting started', 'Lifecycle'],
  'guides/amxx-player-session-state': ['Player sessions', 'Asynchronous work'],
  'guides/amxx-pawn-bit-flags': ['Pawn'],
  'guides/amxx-player-task-ids': ['Player sessions', 'Asynchronous work', 'Timers'],
  'guides/amxx-read-cvars-after-configs': ['ConVars', 'Lifecycle'],
  'guides/amxx-restrict-admin-commands': ['Console commands', 'ConVars'],
  'guides/amxx-spider-online-compiler': ['Getting started', 'Tooling', 'Compilation'],
  'guides/amxx-vscode-extensions': ['Pawn', 'Tooling'],
  'guides/amxxpack-guide': ['Pawn', 'Tooling', 'Compilation'],
  'guides/goldsrc-compare-hud-text': ['GoldSrc', 'HUD', 'Diagnostics'],
  'guides/goldsrc-compare-client-traffic': ['Performance', 'Networking', 'Diagnostics'],
  'guides/goldsrc-measure-server-frame-stability': ['Performance', 'Diagnostics', 'GoldSrc'],
  'guides/metamod-plugin-wont-load': ['Metamod', 'Diagnostics', 'Compilation'],
  'guides/amxx-classic-hud-and-dhud-layers': ["GoldSrc", "HUD", "Diagnostics"],
  'guides/amxx-localized-dictionary': ["Pawn", "Diagnostics", "File I/O"],
  'guides/amxx-reload-dynamic-array': ["Pawn", "Resource ownership", "Console commands"],
  'guides/amxx-reload-json-snapshots': ["Pawn", "Resource ownership", "File I/O"],
  'guides/amxx-runtime-trace-symbols': ["Pawn", "Diagnostics", "Tooling"],
  'guides/metamod-linux-symbol-versions': ["Metamod", "Diagnostics", "Compilation"],
  'guides/reapi-audit-hook-signature': ["Engine hooks", "Pawn", "Diagnostics"],
  'guides/amxx-back-up-plugin-list': ["Getting started", "File I/O", "Lifecycle"],
  'guides/amxx-find-active-installation': ["Getting started", "File I/O", "Tooling"],
  'guides/amxx-verify-plugin-artifact': ["Compilation", "Diagnostics"],
  'guides/goldsrc-check-half-life-map-file': ["GoldSrc", "File I/O", "Diagnostics"],
  'guides/amxx-anchor-periodic-task-deadlines': ["Timers", "Performance", "GoldSrc"],
  'guides/amxx-bound-reentrant-forward': ["Pawn", "Plugin architecture", "Lifecycle"],
  'guides/amxx-gate-optional-native': ["Pawn", "Diagnostics", "Lifecycle"],
  'guides/amxx-guard-threaded-sql-snapshot-writes': ["Asynchronous work", "SQL", "Diagnostics"],
  'guides/goldsrc-diagnose-superceded-post-hook': ["GoldSrc", "Engine hooks", "Diagnostics"],
  'guides/amxx-decompile-with-lysis': ["Pawn", "Tooling", "Compilation", "Bytecode"],
  'guides/amxx-read-pawn-vm-opcodes': ["Pawn", "Compilation", "Bytecode", "Diagnostics"],

  'concepts/amxx-ai-assisted-workflow': ['Tooling', 'AI-assisted development', 'Documentation'],
  'concepts/amxx-client-identity': ['Player sessions', 'Lifecycle'],
  'concepts/amxx-compilation-pipeline': ['Pawn', 'Compilation'],
  'concepts/amxx-cvar-reading-and-binding': ['ConVars', 'Engine hooks'],
  'concepts/amxx-cvars-or-config-files': ['ConVars', 'File I/O'],
  'concepts/amxx-events-and-message-hooks': ['Game messages', 'Engine hooks'],
  'concepts/amxx-forward-lifecycle': ['Lifecycle', 'Player sessions', 'Engine hooks'],
  'concepts/amxx-glossary': ['Getting started', 'Pawn', 'Documentation'],
  'concepts/amxx-map-manager-vote-pipeline': ['Pawn', 'Plugin architecture'],
  'concepts/amxx-map-config-lifecycle': ['ConVars', 'Lifecycle'],
  'concepts/amxx-native-providers': ['Pawn', 'Lifecycle', 'Diagnostics'],
  'concepts/amxx-pawn-declarations-and-tags': ['Pawn', 'Getting started'],
  'concepts/pawn-enum-steps': ['Pawn'],
  'concepts/amxx-pawn-format-strings': ['Pawn', 'Getting started'],
  'concepts/amxx-pawn-declarations-and-tags': ['Pawn', 'Getting started'],
  'concepts/amxx-pawn-and-native-performance': ['Performance', 'Pawn', 'Metamod'],
  'concepts/amxx-resource-ownership': ['Resource ownership', 'Lifecycle'],
  'concepts/amxx-tooling-history': ['Tooling', 'Pawn', 'AI-assisted development'],
  'concepts/amxx-tooling-survey': ['Tooling', 'Pawn'],
  'concepts/goldsrc-alternative-plugin-languages': ['GoldSrc', 'Tooling'],
  'concepts/goldsrc-call-path-into-pawn': ['GoldSrc', 'Engine hooks', 'Pawn'],
  'concepts/goldsrc-callbacks-and-deferred-work': ['Asynchronous work', 'Engine hooks'],
  'concepts/goldsrc-hud-message-cadence': ['GoldSrc', 'HUD', 'Networking', 'Performance'],
  'concepts/goldsrc-server-frame-budget': ['Performance', 'GoldSrc', 'Engine hooks'],
  'concepts/goldsrc-server-plugin-layers': ['GoldSrc', 'Metamod', 'Engine hooks'],
  'concepts/metamod-sdk-and-module-choices': ['Metamod', 'GoldSrc', 'Compilation'],
  'concepts/redeathmatch-tickets-hud-layout': ['Pawn', 'HUD'],
  'concepts/amxx-pawn-compiler-directives': ["Pawn", "Compilation", "Bytecode"],
  'concepts/amxx-plugin-file-format': ["Pawn", "Compilation", "Bytecode"],

  'contributing': ['Documentation', 'Open source', 'Community'],
};

// Rate the prerequisites, not the section or the length of the article.
export const articleDifficulty = {
  Beginner: [
    'tutorials/amxx-first-view-vectors',
    'concepts/goldsrc-vectors-and-angle-units',
    'tutorials/metamod-observe-first-map-callback',
    'guides/goldsrc-check-half-life-map-file',
    'tutorials/goldsrc-start-a-private-half-life-server',
    'guides/amxx-back-up-plugin-list',
    'tutorials/amxx-check-plugin-startup-order',
    'guides/amxx-find-active-installation',
    'tutorials/amxx-show-configured-message',
    'tutorials/amxx-compare-output-destinations',
    'tutorials/amxx-first-hud-message',
    'tutorials/amxx-first-pawn-condition',
    'tutorials/amxx-fix-first-compiler-warning',
    'guides/amxx-verify-plugin-artifact',
    'tutorials/amxx-bounded-text-buffer',
    'guides/amxx-fix-missing-include',
    'tutorials/amxx-before-your-first-plugin',
    'tutorials/amxx-command-arguments',
    'tutorials/amxx-count-death-messages',
    'tutorials/amxx-first-map-plugin',
    'tutorials/amxx-first-plugin',
    'tutorials/amxx-first-engine-and-game-dll-calls',
    'tutorials/amxx-vscode-workflow',
    'tutorials/amxx-watch-a-setting',
    'guides/amxx-plugin-wont-load',
    'guides/amxx-spider-online-compiler',
    'guides/amxx-vscode-extensions',
    'concepts/amxx-client-identity',
    'concepts/amxx-glossary',
    'concepts/amxx-pawn-declarations-and-tags',
    'concepts/amxx-tooling-history',
    'concepts/goldsrc-server-plugin-layers',
  ],
  Intermediate: [
    'concepts/goldsrc-custom-weapon-evolution',
    'concepts/amxx-mapbalance-round-layouts',
    'concepts/next21-kart-racing-checkpoint-state',
    'concepts/amxx-blockmaker-necro',
    'concepts/amxx-modern-blockmaker-editors',
    'concepts/amxx-client-signals-and-moderation',
    'concepts/amxx-map-manager-time-window-lists',
    'concepts/hedgehog-fog-modding-kit-entity-lifecycle',
    'concepts/amxx-nova-pawn-compiler',
    'guides/goldsrc-monitor-plugin-debugging',
    'concepts/amxx-grab-depth-and-movement',
    'concepts/amxx-third-person-camera-collision',
    'concepts/regamedll-entity-classes',
    'concepts/regamedll-entity-factory-index',
    'guides/amxx-shortest-yaw-turn',
    'guides/amxx-check-hull-clearance',
    'guides/amxx-choose-entity-base-class',
    'guides/amxx-pick-or-place-at-crosshair',
    'guides/amxx-local-offsets-and-view-cones',
    'guides/amxx-decompile-with-lysis',
    'concepts/amxx-plugin-file-format',
    'guides/amxx-localized-dictionary',
    'guides/amxx-runtime-trace-symbols',
    'guides/amxx-reload-dynamic-array',
    'guides/amxx-classic-hud-and-dhud-layers',
    'tutorials/metamod-cpp-setup',
    'tutorials/metamod-first-plugin',
    'guides/amxx-check-http-response',
    'guides/amxx-close-file-handles',
    'guides/amxx-find-entity-under-crosshair',
    'guides/amxx-fakemeta-ham-returns',
    'guides/amxx-replace-pdata-offsets',
    'guides/amxx-menu-handle-lifetime',
    'guides/amxx-migrate-182-to-110',
    'guides/amxx-mrcatoff-extension',
    'guides/amxx-player-session-state',
    'guides/amxx-player-task-ids',
    'guides/amxx-pawn-bit-flags',
    'guides/amxx-read-cvars-after-configs',
    'guides/amxx-restrict-admin-commands',
    'guides/amxxpack-guide',
    'guides/goldsrc-compare-client-traffic',
    'guides/goldsrc-compare-hud-text',
    'concepts/amxx-ai-assisted-workflow',
    'concepts/amxx-cvar-reading-and-binding',
    'concepts/amxx-cvars-or-config-files',
    'concepts/amxx-events-and-message-hooks',
    'concepts/amxx-forward-lifecycle',
    'concepts/amxx-map-config-lifecycle',
    'concepts/amxx-map-manager-vote-pipeline',
    'concepts/amxx-native-providers',
    'concepts/amxx-pawn-format-strings',
    'concepts/pawn-enum-steps',
    'concepts/amxx-resource-ownership',
    'concepts/amxx-tooling-survey',
    'concepts/goldsrc-alternative-plugin-languages',
    'concepts/goldsrc-callbacks-and-deferred-work',
    'concepts/metamod-sdk-and-module-choices',
  ],
  Advanced: [
    'concepts/goldsrc-weaponlist-inventory-hud',
    'concepts/amxx-snowball-weapon-identity',
    'concepts/hedgehog-fog-zombie-panic-sprite-crosshair',
    'concepts/hedgehog-fog-zombie-panic-objective-markers',
    'concepts/next21-lifebar-per-viewer-sprites',
    'concepts/amxx-map-manager-graphical-vote',
    'concepts/amxx-box-with-boxes-world-space-editor',
    'concepts/amxx-map-manager-online-checker',
    'concepts/hedgehog-fog-zombie-panic-infection-events',
    'guides/goldsrc-choose-vector-angle-apis',
    'concepts/amxx-pawn-compiler-directives',
    'guides/amxx-read-pawn-vm-opcodes',
    'guides/amxx-guard-threaded-sql-snapshot-writes',
    'guides/amxx-anchor-periodic-task-deadlines',
    'guides/goldsrc-diagnose-superceded-post-hook',
    'guides/amxx-bound-reentrant-forward',
    'guides/amxx-gate-optional-native',
    'guides/reapi-audit-hook-signature',
    'guides/goldsrc-trace-fakemeta-ham-calls',
    'concepts/amxx-fakemeta-entity-gamedata',
    'guides/metamod-linux-symbol-versions',
    'guides/amxx-reload-json-snapshots',
    'guides/amxx-cache-hot-hook-inputs',
    'guides/amxx-debugger-guide',
    'guides/amxx-easy-http-post-to-player',
    'guides/amxx-flush-round-stats',
    'guides/amxx-module-resource-cleanup',
    'guides/goldsrc-measure-server-frame-stability',
    'guides/metamod-plugin-wont-load',
    'concepts/amxx-compilation-pipeline',
    'concepts/amxx-pawn-and-native-performance',
    'concepts/goldsrc-call-path-into-pawn',
    'concepts/goldsrc-hud-message-cadence',
    'concepts/goldsrc-server-frame-budget',
    'concepts/redeathmatch-tickets-hud-layout',
  ],
};

export const difficultyLevels = Object.keys(articleDifficulty);
const difficultiesById = new Map(
  Object.entries(articleDifficulty).flatMap(([level, ids]) => ids.map((id) => [id, level])),
);

export function difficultyForArticle(id) {
  return difficultiesById.get(id);
}

export function isDifficulty(label) {
  return Object.hasOwn(articleDifficulty, label);
}

export const topicSections = {
  tutorials: 'Tutorials',
  guides: 'Guides',
  concepts: 'Concepts',
  blog: 'Blog',
  contributing: 'About the docs',
};

export function topicsForArticle(id) {
  return Object.hasOwn(articleTopics, id) ? articleTopics[id] : [];
}

export function topicSlug(label) {
  return label.normalize('NFKC').toLowerCase().replace(/\+/g, ' plus ')
    .replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}

export function topicUrl(base, topic = '') {
  return `${base.replace(/\/$/, '')}/topics/${topic ? encodeURIComponent(topic) + '/' : ''}`;
}

/**
 * @template {{ id: string, data: { tags?: string[] } }} Entry
 * @param {Entry[]} entries
 */
export function collectTopics(entries) {
  /** @type {Map<string, { slug: string, label: string, entries: Set<Entry> }>} */
  const topics = new Map();
  for (const entry of entries) {
    const difficulty = difficultyForArticle(entry.id);
    const labels = entry.id.startsWith('blog/') ? entry.data.tags ?? [] : [
      ...topicsForArticle(entry.id),
      ...(difficulty ? [difficulty] : []),
    ];
    for (const label of labels) {
      const slug = topicSlug(label);
      if (!slug) continue;
      const topic = topics.get(slug) ?? { slug, label, entries: new Set() };
      topic.entries.add(entry);
      topics.set(slug, topic);
    }
  }
  return [...topics.values()].sort((a, b) => a.label.localeCompare(b.label, 'en'));
}
