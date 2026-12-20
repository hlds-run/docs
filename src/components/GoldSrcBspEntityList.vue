<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  entities: { type:Array, required:true },
  selection: { type:Number, default:-1 },
  countId: { type:String, required:true },
});
const emit = defineEmits(['select']);
const ROW_HEIGHT = 46; // Shared by window math and pane CSS through --bsp-row-height.
const OVERSCAN = 4;
const viewport = ref(null);
const height = ref(0);
const offset = ref(0);
const focusedIndex = ref(-1);
let observer;
const positions = computed(() => new Map(props.entities.map((entity, index) => [entity.index, index])));
const visibleStart = computed(() => Math.min(props.entities.length-1, Math.max(0, Math.floor(offset.value / ROW_HEIGHT))));
const visibleEnd = computed(() => Math.min(props.entities.length, Math.ceil((offset.value + height.value) / ROW_HEIGHT)));
const rendered = computed(() => {
  const start = Math.max(0, visibleStart.value - OVERSCAN);
  const end = Math.min(props.entities.length, visibleEnd.value + OVERSCAN);
  const indexes = Array.from({length:Math.max(0,end-start)}, (_, i) => i+start);
  // A manually scrolled list must not remove the DOM button that currently has keyboard focus.
  const pinned = positions.value.get(focusedIndex.value);
  if (pinned != null) {
    if (pinned < start) indexes.unshift(pinned);
    if (pinned >= end) indexes.push(pinned);
  }
  return indexes.map(i => ({ entity:props.entities[i], position:i }));
});
const tabIndex = computed(() => {
  if (positions.value.has(focusedIndex.value)) return focusedIndex.value;
  const active = positions.value.get(props.selection);
  if (active != null && active >= visibleStart.value && active < visibleEnd.value) return props.selection;
  return props.entities[visibleStart.value]?.index;
});

function measure() {
  const element = viewport.value;
  if (!element) return;
  height.value = element.clientHeight;
  offset.value = element.scrollTop;
}
function reveal(position) {
  const element = viewport.value;
  if (!element?.clientHeight || position == null) return;
  const top = position * ROW_HEIGHT;
  if (top < element.scrollTop) element.scrollTop = top;
  else if (top + ROW_HEIGHT > element.scrollTop + element.clientHeight) {
    element.scrollTop = top + ROW_HEIGHT - element.clientHeight;
  }
  measure();
}
function navigate(event, position) {
  const count = props.entities.length;
  const step = Math.max(1, Math.floor(height.value / ROW_HEIGHT));
  const next = {
    ArrowDown:position+1, ArrowUp:position-1, PageDown:position+step, PageUp:position-step,
    Home:0, End:count-1,
  }[event.key];
  if (next == null || !count || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  const target = Math.max(0, Math.min(count-1, next));
  reveal(target);
  const index = props.entities[target].index;
  void nextTick(() => viewport.value?.querySelector('[data-entity-index="' + index + '"]')?.focus({preventScroll:true}));
}

watch(viewport, element => {
  observer?.disconnect();
  if (!element) return;
  measure();
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => {
      const wasHidden = !height.value;
      measure();
      if (wasHidden && height.value) reveal(positions.value.get(props.selection));
    });
    observer.observe(element);
  }
}, {flush:'post'});
watch(() => props.entities, async () => {
  if (viewport.value) viewport.value.scrollTop = 0;
  measure();
  await nextTick();
  reveal(positions.value.get(props.selection));
});
watch(() => props.selection, async () => {
  await nextTick();
  reveal(positions.value.get(props.selection));
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div ref="viewport" class="bsp-entity-scroll" :style="{ '--bsp-row-height': ROW_HEIGHT+'px' }" @scroll.passive="measure">
    <p v-if="!entities.length" class="bsp-no-entities">No entities match the class filter.</p>
    <ul v-else class="bsp-entity-list" role="list" aria-label="Map entities" :aria-describedby="countId"
        :style="{ height: entities.length * ROW_HEIGHT+'px' }">
      <li v-for="{entity,position} in rendered" :key="entity.index" :aria-posinset="position+1" :aria-setsize="entities.length"
          :style="{ top:position*ROW_HEIGHT+'px' }">
        <button type="button" :data-entity-index="entity.index" :aria-pressed="selection===entity.index"
                :tabindex="tabIndex===entity.index ? 0 : -1" @click="emit('select',entity.index)"
                @keydown="navigate($event,position)" @focus="focusedIndex=entity.index" @blur="focusedIndex=-1">
          <span class="bsp-row-main"><span>#{{ entity.index }} {{ entity.classname }}</span>
            <small v-if="entity.origin">({{ entity.origin.join(', ') }})</small>
          </span>
          <slot name="description" :entity="entity" />
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.bsp-entity-scroll { min-height:0; max-height:18rem; overflow:auto; overflow-anchor:none; overscroll-behavior:contain; }
.bsp-entity-list { position:relative; margin:0; padding:0; list-style:none; }
.bsp-entity-list li { position:absolute; inset-inline:0; min-width:0; height:var(--bsp-row-height); list-style:none; }
.bsp-entity-list button { display:flex; flex-direction:column; align-items:stretch; justify-content:center; width:100%; min-width:0;
  height:calc(var(--bsp-row-height) - 2px); padding:.22rem .4rem; overflow:hidden; border:1px solid transparent;
  border-radius:.35rem; background:transparent; color:inherit; font:inherit; font-size:.77rem; line-height:1.24; text-align:start; cursor:pointer; }
.bsp-entity-list button:is(:hover,[aria-pressed=true]) { background:var(--sl-color-bg-nav); border-color:var(--sl-color-gray-5); }
.bsp-entity-list button[aria-pressed=true] { border-inline-start-color:var(--sl-color-text-accent); color:var(--sl-color-text-accent); }
.bsp-entity-list button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:-2px; }
.bsp-row-main { display:flex; align-items:baseline; gap:.3rem; min-width:0; }
.bsp-row-main > span, .bsp-row-main small, .bsp-entity-list :slotted(small) { min-width:0; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.bsp-row-main small { flex:0 1 auto; font-size:.69rem; }
.bsp-entity-list :slotted(small),.bsp-no-entities { color:var(--sl-color-gray-2); font-size:.69rem; }
.bsp-no-entities { margin:.3rem 0; }
</style>
