/** Editable examples composed from the same layers as a regular project.
 * The editor assigns distinct classic HUD channels when loading a scene.
 */
export const hudMotionScenes = [
  {
    id: 'corner-cameo',
    label: 'Corner cameo · 2 layers',
    layers: [
      { type: 'hud', text: 'SURPRISE!', motion: 'peek-right', x: .62, y: .68, color: '#FFD184',
        delay: 0, motionTime: .55, motionStrength: 100, hold: 1.45, motionFadeOut: .30 },
      { type: 'hud', text: 'Style bonus +100', motion: 'wave', motionFadeIn: .2, motionEasing: 'ease-out', x: .60, y: .76, color: '#AACBFF',
        delay: .26, motionTime: .76, motionStrength: 58, hold: .97, motionFadeOut: .30 },
    ],
  },
  {
    id: 'reactor-online',
    label: 'Reactor online · 2 layers',
    layers: [
      { type: 'hud', text: '[ REACTOR ]', motion: 'bounce-left', x: .36, y: .32, color: '#9CEBDB',
        delay: 0, motionTime: .92, motionStrength: 92, hold: 1.55, motionFadeOut: .30 },
      { type: 'hud', text: 'SYSTEMS ONLINE', motion: 'spring-right', motionEasing: 'ease-in', x: .42, y: .42, color: '#E1F7AD',
        delay: .22, motionTime: .85, motionStrength: 76, hold: 1.40, motionFadeOut: .30 },
    ],
  },
  {
    id: 'dispatch-five',
    label: 'Dispatch · 5 layers',
    layers: [
      { type: 'hud', text: 'DISPATCH', motion: 'peek-right', x: .47, y: .52, color: '#F6D692',
        delay: 0, motionTime: .48, motionStrength: 100, hold: 2.55, motionFadeOut: .38 },
      { type: 'hud', text: '— RADIO TRAFFIC —', motion: 'enter-left', x: .40, y: .43, color: '#A8BBDB',
        delay: .18, motionTime: .62, motionStrength: 76, hold: 2.17, motionFadeOut: .29 },
      { type: 'hud', text: 'UNIT 07  /  ONLINE', motion: 'spring-right', x: .39, y: .60, color: '#83CBFF',
        delay: .40, motionTime: .90, motionStrength: 82, hold: 1.62, motionFadeOut: .35 },
      { type: 'hud', text: 'SECTOR 03  /  SIGNAL OK', motion: 'wave', x: .36, y: .68, color: '#AFD9F0',
        delay: .68, motionTime: .95, motionStrength: 56, hold: 1.39, motionFadeOut: .31 },
      { type: 'dhud', text: 'LINK ESTABLISHED', motion: 'none', x: .40, y: .77, color: '#9CF0BE',
        delay: 1.16, effect: 0, fadeIn: .25, hold: 1.58, fadeOut: .37 },
    ],
  },
];
