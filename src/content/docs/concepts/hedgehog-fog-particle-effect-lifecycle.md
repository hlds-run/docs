---
title: A particle effect is not a particle system
description: See how Hedgehog Fog’s Particles API separates reusable effects, live emitters, and the entities a player sees.
---

If a map beacon never appears, check which part you created. In Hedgehog Fog’s [Particles API 1.0.1][upstream], registering an effect defines how it emits. Creating a system gives that definition an origin and its own state. Neither step starts emission. The provider creates each particle’s GoldSrc entity later, and only then can your hook give that entity a sprite.

```mermaid
stateDiagram-v2
    accTitle: One particle system's lifetime
    accDescr: A registered effect can be used to create multiple inactive systems. Activation permits emission when visible. Deactivation stops emission. Destroy can clean up either active or inactive systems without unregistering the reusable effect.
    state "Inactive" as Inactive
    state "Active" as Active
    state "Cleanup scheduled" as Cleanup
    [*] --> Inactive: Create from a named effect
    Inactive --> Active: Activate
    Active --> Active: Emit when visible
    Active --> Inactive: Deactivate
    Active --> Cleanup: Destroy
    Inactive --> Cleanup: Destroy
    Cleanup --> [*]: Provider removes the system and particles
```

Hedgehog Fog’s useful design choice is keeping one set of hooks and emission settings reusable across several live systems. Two map beacons can share a sprite and lifetime but have different positions and be removed independently. The [public declarations][include] expose those differences as a name, a `ParticleSystem:` handle and, in the entity-init callback, an actual GoldSrc entity index.

## What breaks if you mix the lifetimes

| Easy mistake | What to do instead |
| --- | --- |
| Treat the emission interval as “particles per second.” | The [update adds the interval to game time][emit] at the normal effect speed. An interval of `0.25` requests one batch every quarter-second when eligible, not a guaranteed frame rate or render rate. |
| Call `ParticleSystem_Create` and expect a sprite. | [New systems start inactive][create]. Activate explicitly and set the sprite on the **entity argument** to the [EntityInit hook][init-entity], not on the system handle or the first hook argument. |
| Use `Deactivate` as permanent cleanup. | Deactivation stops emission and the update removes its particles, but the system itself remains. [Destroy][destroy] invalidates the variable you pass by reference and schedules provider cleanup. Do not retain or reuse a copied handle. |
| Treat an activated system as visible to everyone. | The provider [periodically checks distance, view cone, and line of sight][visibility]. It gates emission on a nonempty visibility mask and uses that mask in its [AddToFullPack hook][pack]. See [why snapshots differ by viewer](../goldsrc-addtofullpack-per-viewer/). |

## Example: one movable test beacon

Load the pinned [Particles provider][upstream] and its dependencies before this plugin; the include alone does not provide the natives. Use the same sprite as the upstream example and confirm it is installed in your test game. As an admin with RCON access, run `beacon_demo` from the client console while alive to replace the previous emitter with one just above your position. Step back and look at the spot. There should be at most four live particles in the system. Run the command from another spot to check cleanup and relocation. This example was compiled with AMX Mod X 1.10.0.5490; the visual result is an expected server check, not an in-game capture.

```pawn title="particle_beacon.sma"
#include <amxmodx>
#include <amxmisc>
#include <fakemeta>
#include <api_particles>

#define BEACON_EFFECT "docs-beacon"
#define BEACON_SPRITE "sprites/animglow01.spr"

new ParticleSystem:g_beacon;
new bool:g_hasBeacon;

public plugin_precache()
{
    precache_model(BEACON_SPRITE);
    ParticleEffect_Register(BEACON_EFFECT, 0.25, 1.0, 4);
    ParticleEffect_RegisterHook(BEACON_EFFECT,
        ParticleEffectHook_Particle_EntityInit, "Beacon_EntityInit");
}

public stock const PluginName[] = "Particle beacon demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/hedgehog-fog-particle-effect-lifecycle/";
public stock const PluginDescription[] = "Create a test particle emitter and release it during plugin cleanup.";

public plugin_init()
{
    register_clcmd("beacon_demo", "Command_Beacon", ADMIN_RCON);
}

public Command_Beacon(id, level, cid)
{
    if (!cmd_access(id, level, cid, 1) || !is_user_alive(id))
        return PLUGIN_HANDLED;

    if (g_hasBeacon)
        ParticleSystem_Destroy(g_beacon);

    new Float:origin[3];
    pev(id, pev_origin, origin);
    origin[2] += 24.0;

    g_beacon = ParticleSystem_Create(BEACON_EFFECT, origin);
    g_hasBeacon = g_beacon != ParticleSystem:INVALID_HANDLE;
    if (g_hasBeacon)
        ParticleSystem_Activate(g_beacon);

    return PLUGIN_HANDLED;
}

public Beacon_EntityInit(_particle, entity)
{
    engfunc(EngFunc_SetModel, entity, BEACON_SPRITE);
    set_pev(entity, pev_rendermode, kRenderTransAdd);
    set_pev(entity, pev_renderamt, 220.0);
    set_pev(entity, pev_scale, 0.25);
}
```

For another example of a Pawn API separating reusable definitions from live objects, see [the Modding Kit’s custom entity lifecycle](../hedgehog-fog-modding-kit-entity-lifecycle/).

[upstream]: https://github.com/Hedgefog/amxx-modding-kit/tree/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/particles
[include]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/particles/include/api_particles.inc
[create]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/particles/api_particles.sma#L667-L701
[destroy]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/particles/api_particles.sma#L250-L268
[emit]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/particles/api_particles.sma#L759-L784
[visibility]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/particles/api_particles.sma#L897-L919
[pack]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/particles/api_particles.sma#L572-L586
[init-entity]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/particles/api_particles.sma#L990-L1000
