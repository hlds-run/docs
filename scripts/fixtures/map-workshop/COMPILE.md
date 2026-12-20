# Optional local BSP compile check

Map Workshop edits Valve 220 source. It does not execute a map compiler in the
browser, read the absolute paths authored in a map, or upload files. This
check uses only the first-party `workshop-yard.map` fixture and its generated
`workshop-demo.wad`. It is not a recipe for automatically compiling untrusted
or downloaded maps.

The [native Linux smoke run][native-smoke] built the pinned SDHLT source on
Ubuntu 24.04 and ran CSG → BSP → VIS → RAD on the unmodified synthetic sample
and its generated WAD. The verifier confirmed a GoldSrc BSP v30 with geometry,
visibility data and baked lighting. This run does not verify macOS, Windows,
opening the resulting BSP in a browser, or compiling arbitrary maps.

Use a separately installed copy of [SDHLT v1.3.0's upstream tools][release]
(`df45198b3c03a5a09e9d1aead9c9457e51753e39`) for your operating system. The
upstream checkout includes [its license notices][license]. The compiler is
not shipped in the site or in the fixture. The upstream GPLv2, Valve SDK and
id Software notices must be reviewed together before redistribution; a
successful local compile does not establish redistribution permission.

For a POSIX shell and Node.js, start at the Docs checkout. Set `SDHLT_BIN`
to a trusted, absolute directory containing the four locally installed
binaries under the names below. Set a private scratch directory as your
temporary location if needed. No browser upload is required.

```sh
set -eu
case "${SDHLT_BIN:-}" in
  /*) ;;
  *) printf '%s\n' 'Set SDHLT_BIN to an absolute directory.' >&2; exit 1 ;;
esac
repo="$(pwd -P)"
work="$(mktemp -d)"
cp "$repo/scripts/fixtures/map-workshop/workshop-yard.map" "$work/"
(
  cd "$repo"
  node --input-type=module - "$work/workshop-demo.wad" <<'JS'
import { writeFileSync } from 'node:fs'
import { createDemoStudioWad } from './src/lib/goldsrc-assets/studio-wad.mjs'
writeFileSync(process.argv[2], createDemoStudioWad())
JS
)
(
  cd "$work"
  "$SDHLT_BIN/sdHLCSG" -wadinclude workshop-demo.wad workshop-yard.map
  "$SDHLT_BIN/sdHLBSP" workshop-yard.bsp
  "$SDHLT_BIN/sdHLVIS" -full workshop-yard.bsp
  "$SDHLT_BIN/sdHLRAD" workshop-yard.bsp
)
node "$repo/scripts/studio-map-workshop-compile-verify.mjs" "$work/workshop-yard.bsp"
printf 'Local result: %s\n' "$work/workshop-yard.bsp"
```

Open the indicated BSP in Asset Studio's Maps tab locally. Check that the room,
crate and ramp are visible, and that Baked light differs from Textures only.
Do not place your private working map in this smoke check. For other local
projects, configure a dedicated isolated movement/compile workspace and
explicitly choose trusted assets rather than resolving external paths from
MAP entity values. Normal shell commands do not sandbox a native compiler.

[release]: https://github.com/seedee/SDHLT/releases/tag/v1.3.0
[license]: https://github.com/seedee/SDHLT/blob/df45198b3c03a5a09e9d1aead9c9457e51753e39/LICENSE.md
[native-smoke]: https://github.com/hlds-run/docs/actions/runs/50595637966
