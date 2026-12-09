---
title: Choose between VecToAngles, AngleVectors, and MakeVectors
description: Trace the GoldSrc and AMX Mod X implementations, compare shared globals with local outputs, and handle pitch without guessing.
---

These functions solve two different problems: **extract a heading from a direction**, or **build a basis from an orientation**. The second group has both local-output and shared-state variants. Similar names do not make them interchangeable.

## Pick the function by input, output, and side effects

| Input → output | AMX Mod X | What to know |
| --- | --- | --- |
| Direction → yaw only | [`EngFunc_VecToYaw`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_vectoyaw), `EF_VecToYaw`, or `floatatan2(dy, dx, degrees)` | For Fakemeta, supply the Pawn float output argument. If XY is zero, a heading is not defined by the direction. |
| Direction → angular description | [`vector_to_angle`](../../reference/amxx/vector/vector_to_angle/), [`EngFunc_VecToAngles`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_vectoangles) | Both reach the engine conversion. The output array contains degrees; roll is not recoverable from a direction. |
| Orientation → one axis | [`angle_vector`](../../reference/amxx/vector/angle_vector/) | Pick `ANGLEVECTOR_FORWARD`, `ANGLEVECTOR_RIGHT` or `ANGLEVECTOR_UP`. |
| Orientation → all three local axes | [`EngFunc_AngleVectors`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_anglevectors) or [`xs_anglevectors`](../../reference/amxx/xs/xs_anglevectors/) | Pass separate output arrays. The stock computes the math in Pawn rather than going through the engine native. |
| Orientation → shared engine axes | [`EngFunc_MakeVectors`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_makevectors), then [`global_get`](../../reference/amxx/fakemeta/global_get/) | Updates `glb_v_forward`, `glb_v_right`, and `glb_v_up`. The next call can overwrite them. |
| Player view → direction scaled by speed | [`velocity_by_aim`](../../reference/amxx/vector/velocity_by_aim/) | Returns a vector through an output parameter. In pinned AMXX it uses `MakeVectors` internally, so it also updates the shared basis. |

The two angle-to-basis APIs lead to the same math, but [ReHLDS `PF_makevectors_I`][global] writes to global engine fields, while [Fakemeta’s `EngFunc_AngleVectors` bridge][outputs] copies back to Pawn arrays. Copy needed globals immediately and do not assume they survive another engine call, hook, or plugin. Prefer local arrays when you only need a basis for your own calculation. A [solved AlliedModders conversion thread][conversion-thread] identifies the engine export; the pinned implementations below show the actual conventions instead of relying on the thread’s pasted formulas.

## Why vector → angles → forward can mirror Z

The pinned [ReHLDS `VectorAngles`][angles] computes pitch with `atan2(z, lengthXY)`, uses degrees, and sets roll to zero. A direction with positive Z therefore has positive elevation. [ReHLDS `AngleVectors`][basis] computes the forward Z component as `-sin(pitch)`, so **positive view pitch points down**.

For example, the direction `(1, 0, 1)` yields an elevation of +45°. Feed that raw result into `AngleVectors` and forward points down. To round-trip that direction as a **view basis**, negate the pitch at that boundary. A similarly named C++ helper, [ReGameDLL_CS’s `UTIL_MakeAimVectors`][aim], explicitly negates pitch before calling `MAKE_VECTORS`. It is not a separate Fakemeta native. A model or camera can have a different convention, so trace the exact receiving field or API before applying the same sign change there.

![Side view showing a rising vector at +45° elevation; raw +45° view pitch points down, while −45° points up](../../../assets/goldsrc-pitch-sign.svg)

**Player model pitch is not view pitch.** During a normal player movement update, [ReHLDS writes both values](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_user.cpp#L1010-L1017): `pev_angles[0] = -pev_v_angle[0] / 3.0`. Looking up at −30° can thus give a model pitch of +10°. For a view ray, feed `pev_v_angle` directly to `angle_vector` or `EngFunc_MakeVectors`: neither negate it nor divide it by three. This is separate from the vector-to-angles correction above.

:::tip[Why “stupid quake bug”?]
The name is straight from [id Software’s Quake renderer](https://github.com/id-Software/Quake/blob/bf4ac424ce754894ac8f1dae6a3981954bc9852d/WinQuake/gl_rsurf.c#L1143-L1146). When drawing a brush model, Quake flipped its pitch, called the rotation routine, then flipped it back. Both lines carry the same comment: `// stupid quake bug`. [Half-Life’s studio renderer](https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/cl_dll/StudioModelRenderer.cpp#L506-L514) also negates a local copy of pitch before building the model matrix. The old joke is about a renderer adjustment, not a rule to flip every angle in Pawn.
:::

## Probe the conversion with a fixed input

```pawn title="angle_conversion_probe.sma"
#include <amxmodx>
#include <fakemeta>
#include <xs>

public stock const PluginName[] = "Angle conversion probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/goldsrc-choose-vector-angle-apis/";
public stock const PluginDescription[] = "Compare local and shared GoldSrc angle-to-vector calculations.";

public plugin_init()
{
    register_srvcmd("angle_conversion_probe", "CmdProbe");
}

public CmdProbe()
{
    new Float:direction[3] = { 1.0, 0.0, 1.0 };
    new Float:angles[3], Float:raw[3], Float:corrected[3];
    new Float:right[3], Float:up[3];

    vector_to_angle(direction, angles);
    engfunc(EngFunc_AngleVectors, angles, raw, right, up);

    new Float:viewPitch = -angles[XS_PITCH];
    angles[XS_PITCH] = viewPitch;
    engfunc(EngFunc_AngleVectors, angles, corrected, right, up);
    server_print("Raw Z: %.3f; view-convention Z: %.3f", raw[2], corrected[2]);
    return PLUGIN_HANDLED;
}
```

Expected: about `-0.707` and `+0.707`, respectively. Compare direction, not magnitude: an angle encodes neither length nor the original roll. For a vertical direction, the engine chooses a fallback yaw of zero; keep your previous yaw if continuity matters. For a zero vector, skip conversion rather than relying on an arbitrary fallback.

See [how to compute a shortest yaw-only turn](../amxx-shortest-yaw-turn/) and [how to measure separation with a dot product](../amxx-local-offsets-and-view-cones/). If the next question is how these natives reach C++, see the [general Fakemeta and Ham trace](../goldsrc-trace-fakemeta-ham-calls/).

[global]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_cmds.cpp#L65-L68
[outputs]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/engfunc.cpp#L233-L273
[conversion-thread]: https://forums.alliedmods.net/showthread.php?t=234018
[angles]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/mathlib.cpp#L151-L183
[basis]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/mathlib.cpp#L208-L243
[aim]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/util.cpp#L434-L445
