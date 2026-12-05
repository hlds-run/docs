<script setup lang="ts">
import { computed } from 'vue';

type Diagnostic = { file: string; line: number; severity: string; code?: string | number; message: string; logIndex: number };
type SourceTarget = { file: string; line: number };

const props = withDefaults(defineProps<{
  lines: string[];
  diagnostics: Diagnostic[];
  sourceTarget: (diagnostic: Diagnostic) => SourceTarget | undefined;
  label?: string;
}>(), { label: 'Compiler log' });

const emit = defineEmits<{ jump: [diagnostic: Diagnostic] }>();
const rows = computed(() => {
  const indexed = new Map<number, Diagnostic>();
  const legacy: Diagnostic[] = [];
  for (const diagnostic of props.diagnostics) {
    if (diagnostic.logIndex === undefined) legacy.push(diagnostic);
    else indexed.set(diagnostic.logIndex, diagnostic);
  }

  // Static worker modules can stay cached while a new editor bundle loads.
  // Older workers return the same diagnostics but don't attach row indexes.
  let legacyIndex = 0;
  return props.lines.map((text, index) => {
    let item = indexed.get(index);
    const next = legacy[legacyIndex];
    if (!item && next) {
      const match = /^(.*?)\((\d+)(?:\s*--\s*(\d+))?\)\s*:\s*(fatal error|error|warning)\s+(\d+):\s*(.*)$/i.exec(text);
      if (match
        && match[1].replace(/^\/(?:work|extra|include)\//, '') === next.file
        && Number(match[3] ?? match[2]) === next.line
        && match[4].toLowerCase() === next.severity
        && match[5] === String(next.code)
        && match[6] === next.message) {
        item = next;
        legacyIndex++;
      }
    }
    return { text, item, target: item && props.sourceTarget(item) };
  });
});
</script>

<template>
  <pre class="pg-log" tabindex="0" role="region" :aria-label="label"><template v-for="({ text, item, target }, index) in rows" :key="index"><button v-if="item && target" type="button" class="pg-log-jump" :data-severity="item.severity" :title="`Go to ${target.file}:${target.line}`" @click="emit('jump', item)">{{ text }}</button><span v-else-if="item" class="pg-log-diagnostic" :data-severity="item.severity">{{ text }}</span><template v-else>{{ text }}</template>{{ index < rows.length - 1 ? '\n' : '' }}</template></pre>
</template>

<style scoped>
.pg-log {
  overflow: auto;
  max-width: 100%;
  max-height: 14rem;
  background: var(--pg-panel);
  border-radius: 0 0 .35rem .35rem;
  margin-block: 0;
  padding: .5rem .65rem;
  font: .81rem/1.55 var(--__sl-font-mono);
}

.pg-log-jump,
.pg-log-diagnostic {
  color: var(--sl-color-red-high, var(--sl-color-text));
}

[data-severity='warning'] {
  color: var(--sl-color-orange-high, var(--sl-color-text));
}

.pg-log-jump {
  appearance: none;
  border: 0;
  border-radius: .2rem;
  padding: 0;
  margin: 0;
  min-height: 0;
  font: inherit;
  white-space: pre;
  background: transparent;
  cursor: pointer;
  text-align: start;
  text-decoration: underline;
  text-underline-offset: .15em;
}

.pg-log-jump:hover,
.pg-log-jump:focus-visible {
  background: var(--sl-color-bg-nav);
  outline: 1px solid currentColor;
  outline-offset: 1px;
}

@media (pointer: coarse) {
  .pg-log-jump { min-height: 1.5rem; }
}
</style>
