# Shared GoldSrc Asset Resolver

The dependency-free ESM in this directory is a byte-for-byte copy of the
canonical module in [Replay Lab](https://github.com/hlds-run/replay-lab).
`resolver-pin.json` records its immutable Git revision, source path and SHA-256.
Keep provider policy, package validation, CRC and caching in the canonical
module. The Studio adapter should only translate archive and VFS interfaces.

To update after a Replay Lab change, use a verified local clone and run:

```sh
node scripts/sync-studio-asset-resolver.mjs /path/to/replay-lab <full-commit-sha>
node --test scripts/studio-asset-resolver.test.mjs
```

The library is linked into Studio's ordinary build, not loaded from a mutable
third-party script URL. The Replay Lab MIT license is preserved alongside it.
