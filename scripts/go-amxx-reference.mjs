/**
 * Differential conformance for pure Go presets after the real ReHLDS smoke.
 * Use the same sources as Go Lab. Only ServerPrint is stubbed on the Go side.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { goAmxxExamples } from '../src/lib/go-amxx-examples.mjs';

const logPath = process.argv[2];
if (!logPath) throw new Error('Usage: node scripts/go-amxx-reference.mjs path/to/hlds.log');
const lines = readFileSync(logPath, 'utf8').split(/\r?\n/);
const cases = [
  ['helper-evaluation-order', 'order', 'ORDER'],
  ['signed-runtime-division', 'divide', 'DIVIDE'],
  ['variable-bit-shifts', 'shift', 'DYNAMIC-SHIFT'],
  ['fixed-array-sizes', 'sizes', 'SIZES'],
  ['fixed-array-range', 'array range', 'ARRAY-RANGE'],
  ['fixed-array-literals', 'literals', 'LITERALS'],
  ['fixed-array-values', 'array values', 'ARRAY-VALUES'],
  ['standard-for-loops', 'for', 'FOR'],
  ['iota-constant-groups', 'iota', 'IOTA'],
  ['parallel-scalar-assignment', 'parallel', 'PARALLEL'],
  ['inferred-fixed-array-lengths', 'inferred', 'INFERRED'],
  ['multi-name-short-declaration', 'short', 'SHORT'],
  ['compare-local-strings', 'compare text', 'COMPARE-TEXT'],
  ['concat-runtime-strings', 'concat text', 'CONCAT-TEXT'],
  ['index-runtime-string-bytes', 'string bytes', 'STRING-BYTES'],
  ['string-helper-values', 'string helpers', 'STRING-HELPERS'],
  ['slice-runtime-strings', 'string slices', 'STRING-SLICES'],
];
const env = { ...process.env, GOOS: 'linux', GOARCH: '386', CGO_ENABLED: '0',
  GO111MODULE: 'off', GOPROXY: 'off', GOTOOLCHAIN: 'local', GOFLAGS: '', GOWORK: 'off' };
const directory = mkdtempSync(join(tmpdir(), 'go-amxx-reference-'));
try {
  const localHarness = join(directory, 'harness.go');
  writeFileSync(localHarness, `package main
import (
    "fmt"
    "strconv"
)
func ServerPrint(format string, values ...any) {
    fmt.Printf(format + "\\n", values...)
}
func main() {
    if strconv.IntSize != 32 { panic("reference must use a 32-bit Go int") }
    PluginInit()
}
`);
  for (const [id, label, serverTag] of cases) {
    const preset = goAmxxExamples.find(({ id: candidate }) => candidate === id);
    assert.ok(preset, `Missing Go Lab example: ${id}`);
    const plugin = join(directory, 'plugin.go');
    writeFileSync(plugin, preset.source);
    const raw = execFileSync(process.env.GO_BIN || 'go', ['run', localHarness, plugin],
      { cwd: directory, env, encoding: 'utf8', timeout: 90000, maxBuffer: 128 * 1024 });
    const output = raw.trimEnd().split(/\r?\n/);
    const expectedPrefix = `AMXX ${label}: `;
    assert.ok(output.length && output.every(line => line.startsWith(expectedPrefix)), `Unexpected Go reference output for ${id}: ${raw}`);
    const expected = output.map(line => line.slice(expectedPrefix.length));
    const actualPrefix = `GO-HLDS-${serverTag}: `;
    const actual = lines.filter(line => line.startsWith(actualPrefix)).map(line => line.slice(actualPrefix.length));
    assert.deepEqual(actual, [...expected, ...expected], `${id}: AMXX output differs from 32-bit Go before and after map reload`);
    console.log(`PASS: ${id} matches 32-bit Go before and after ReHLDS map reload.`);
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
