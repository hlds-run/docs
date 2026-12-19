# Эталонные кадры CS 1.6 / CS 1.6 reference captures

## Как сравнивать

1. Снимите два кадра в одном контрольном месте из легально установленного Steam-клиента CS 1.6. Это покажет, насколько воспроизводим сам эталон. Запишите сборку и ветку Steam, ОС, GPU/драйвер, режим рендера, размер кадра, настройки яркости/гаммы, фильтрации и сглаживания. Сохраните исходные PNG, без JPEG и пересохранения редактором.
2. Зафиксируйте карту и зависимости, координаты/углы камеры, FOV и пропорции кадра, состояние HUD и оружия, время кадра и фазу световых стилей. Для модели отдельно запишите положение на карте, кадр анимации, skin и bodygroup. Повторите в Asset Studio, экспортируйте PNG в тех же физических пикселях. По возможности используйте контрольную сцену с фиксированными камерами и без динамики для первого прогона.
3. Сравните весь кадр. Если UI или HUD убрать нельзя, примените одинаковый явный кроп или маску (белый включает пиксели, чёрный и прозрачный исключают). Не используйте маску, чтобы скрыть ошибки рендера.

```sh
node scripts/compare-goldsrc-captures.mjs native.png browser.png --heatmap diff.png
node scripts/compare-goldsrc-captures.mjs native.png browser.png --crop 0,0,800,600 --mask include.png
```

Скрипт не масштабирует и не выравнивает кадры, сравнивает непрозрачные RGB-пиксели в sRGB, печатает точное совпадение (доля 0–1), MAE (0–255) и PSNR в дБ (`null` означает идеальное совпадение, бесконечный PSNR). Красный на тепловой карте показывает разницу по самому отличающемуся каналу (усиление ×4); исключённые пиксели прозрачны. Маска должна быть размером с исходный кадр. Цифры не заменяют просмотр: смещение края и неверное освещение могут дать одинаковую ошибку.

**Карты:** сначала проверьте геометрию, текстуры/WAD и небо, затем световые карты BSP, смену световых стилей, гамму, прозрачные материалы и декали. **Модели:** проверяйте один и тот же MDL в светлой, тёмной и цветной зонах карты; отдельно сравните режимы fullbright, flatshade, chrome, masked и additive. Модель вне карты с выставочным светом не является эталоном CS 1.6.

## English summary

Capture lossless PNGs from an authorized, pinned Steam CS 1.6 client and from Asset Studio. Take two native references first to check repeatability. Match build, assets, renderer and GPU settings, viewport, camera/FOV, HUD/viewmodel, map/lighting phase, and model pose/skin/bodygroup. Use the command above. Compare static BSP geometry and WAD textures before lightmaps, animated lightstyles, gamma and special materials. Judge Studio models in the same BSP light probes, not under a generic preview light. Crop/mask are explicit; the tool never aligns or resizes an image. RGB exact rate, MAE, PSNR, and the optional heatmap are checks, not a proof of native equivalence.

Valve's [Studio renderer SDK](https://github.com/ValveSoftware/halflife/blob/master/cl_dll/StudioModelRenderer.cpp) calls into the engine for lighting. [Xash3D-FWGS](https://github.com/FWGS/xash3d-fwgs/blob/master/ref/gl/gl_studio.c) is useful for understanding related rendering behavior, not as the CS 1.6 reference client. No native client or game assets are bundled with this tool.
