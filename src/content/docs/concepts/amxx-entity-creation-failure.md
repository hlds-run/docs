---
title: When to check the result of create_entity
description: See when AMX Mod X can get a zero entity index, why running out of edicts is different, and when a creation guard adds nothing.
---

An `if (!entity)` after `create_entity()` does not catch an engine crash. It only catches a call that **returns** zero. That distinction tells you whether a check belongs in the plugin and what the plugin should do when it runs.

## A missing factory and an exhausted pool are different failures

AMX Mod X documents [`create_entity()`](../../reference/amxx/engine/create_entity/) as returning a positive entity index on success and zero otherwise. The Engine module [calls the named entity factory][amxx-native] and converts a null entity to zero. This is the contract of a call that returns; it is not a promise that every failure returns to Pawn.

On the pinned ReHLDS build, [`CreateNamedEntity`][factory] first obtains an edict (an engine entity slot) and looks up the game DLL's initializer for the requested class. If the DLL does not register that class, ReHLDS frees the slot and returns null. A non-empty misspelling such as `info_targte` can therefore return zero even when the server has plenty of room. The same can happen to a valid factory name from a different mod.

If the [allocator][allocator] has no slot to allocate, it calls [`Sys_Error`][fatal]. It does not hand a zero result back to the plugin. The check after `create_entity()` never runs on that path, so printing “could not create entity” there cannot diagnose or prevent `no free edicts`. An empty or invalid input is not a useful readiness probe either; validate inputs you accept rather than assuming every bad request takes the missing-class path.

~~~mermaid
flowchart TD
  accTitle: The two failure paths of named entity creation on ReHLDS
  A["Pawn calls create_entity with a non-empty class name"] --> B{"Engine can allocate an edict?"}
  B -->|No| C["Fatal Sys_Error; no return to Pawn"]
  B -->|Yes| D{"Game DLL has a factory for this class?"}
  D -->|No| E["Free the edict; AMXX returns 0"]
  D -->|Yes| F["Run the initializer; return the entity index"]
~~~

## Keep a check when zero changes what you do

| What the plugin supports | Does a local check earn its place? |
| --- | --- |
| A fixed game DLL with a known, hardcoded factory such as `info_target` on ReGameDLL_CS | Usually not as a routine fallback. The factory is a deployment prerequisite. A check that only prints a generic message at every call site does not handle a likely failure and does not protect the engine. |
| Several supported mods, or a class selected from configuration | Yes. A factory can be missing on that deployment. Skip the optional feature, use a fallback you've tested on that mod, or reject the configuration with a useful diagnostic. |
| An entity required for the plugin to work | Check at the setup boundary if that deployment can reject the factory. Stop that feature or fail plugin initialization with the class name and setup context; don't silently retry on every use. |
| An entity passed to a timer, or used after dispatching Spawn | That is a different check. Successful creation is not a lifetime guarantee; a spawn method can remove the entity, and a slot can later be reused. |

For a plugin deliberately tied to ReGameDLL_CS, [`info_target` is registered as a point entity][cs-factory]. You can write the straightforward operation below if you've made that DLL a requirement. If you choose to keep a diagnostic, make it about an unexpected factory result on the supported stack, not a supposed safeguard against exhaustion.

```pawn
// The deployment requires ReGameDLL_CS and its info_target factory.
new marker = create_entity("info_target");
entity_set_int(marker, EV_INT_solid, SOLID_NOT);
```

By contrast, this check protects a feature whose documented factory comes from configuration. The caller treats zero as “markers unavailable” and disables that feature for the session, so no setters or subsequent retries use the failed result.

```pawn
TryCreateOptionalMarker(const base_class[])
{
    // Configuration validation must run before asking the engine for a factory.
    if (!base_class[0])
    {
        log_amx("Optional marker disabled: no base class configured");
        return 0;
    }

    new marker = create_entity(base_class);
    if (!marker)
    {
        log_amx("Optional marker disabled: the game DLL did not create '%s'", base_class);
        return 0;
    }

    entity_set_int(marker, EV_INT_solid, SOLID_NOT);
    return marker;
}
```

Validate configured choices against the mods and classes you actually support. The caller should own and remove any returned marker when it is done with it. For a required marker, report one setup error instead of treating zero as success or repeating the call in a hot path.

## Don't use a return check as a capacity policy

If your concern is entities accumulating during a match, limit how many helpers the plugin owns, reuse persistent helpers where appropriate, and release them at known lifecycle boundaries. Monitor the trend on a test server. A count of live entities is useful evidence, but subtracting it from the configured limit does not give a guarantee that the next call can allocate. See [Diagnose ReHLDS edict exhaustion](../../guides/goldsrc-diagnose-edict-exhaustion/) for the diagnostic workflow.

These details describe the pinned ReHLDS implementation and AMXX Engine native, not every custom engine, hook chain, or entity-creation API. For picking the right factory and deciding whether to dispatch Spawn, see [Choose a base class for a custom GoldSrc entity](../../guides/amxx-choose-entity-base-class/).

[amxx-native]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/engine/entity.cpp#L107-L119
[factory]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_cmds.cpp#L896-L918
[allocator]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_edict.cpp#L44-L75
[fatal]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sys_dll.cpp#L426-L499
[cs-factory]: https://github.com/rehlds/ReGameDLL_CS/blob/1f16a7f25c14225931f8df1abc51f68d18ded839/regamedll/dlls/subs.cpp#L18-L24
