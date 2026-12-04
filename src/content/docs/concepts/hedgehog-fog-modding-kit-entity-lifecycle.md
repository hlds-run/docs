---
title: How Hedgehog Fog’s Modding Kit gives GoldSrc entities a lifecycle
description: Follow a custom entity from its Pawn class registration to GoldSrc allocation, spawn and cleanup in AMXX Modding Kit 1.0.4.
---

Hedgehog Fog’s AMXX Modding Kit is a collection of Pawn plugins, not a replacement Game DLL. One plugin can provide an API, another can implement a game object, and the mod can decide where to use that object. The Custom Entities API is a good place to see these responsibilities separate: GoldSrc still allocates the real entity, while a provider plugin keeps the Pawn instance and routes calls to its class.

This article follows [AMXX Modding Kit 1.0.4][kit]. The [Zombie Panic case study](../hedgehog-fog-zombie-panic-infection-events/) follows the same kit version into a real mod.

| Layer | Owns | Evidence |
| --- | --- | --- |
| GoldSrc and Game DLL | The engine entity, its slot, and normal game lifecycle callbacks. | [Engine and Game DLL callback tables](../../reference/hlsdk/eiface/) |
| Custom Entities provider | The registry of custom classes, per-entity Pawn instances, and dispatch from selected native hooks to Pawn methods. | [Hook setup][hooks] and [native registration][natives] |
| Class plugin | The callbacks and data that distinguish an object from its engine backing class. | [Method registration in the kit’s Fire entity][fire-class] |
| Caller or map | The requested type, the spawn point, and the values the class should receive for a particular object. | [Runtime creation of a Fire child][fire-child] and [map key handling][key-values] |

## Three identities, not one

[The public include][include] separates a classname, a `CE:` class handle and an entity index. Calling [`CE_RegisterClass`][register] gives the kit a class definition. It does not create an object in the world. [`CE_Create`][create-decl] looks up such a definition by name and returns an engine entity index. The provider also stores its own Pawn instance for that index. The class can be reused; the engine slot and its Pawn instance can be recycled or destroyed.

This boundary matters at compile time too: the include declares a required library, and the provider actually registers that library and its natives with AMX Mod X. A successful compile shows that the declarations were available. It does not show that the provider plugin has loaded on the server.

## Allocate, initialize, then spawn

The name of [`CE_Create`][create-decl] is not sufficient to tell you what it does. In the [1.0.4 implementation][create-body], the provider rejects null or abstract definitions, checks the entity budget and chooses an engine classname to allocate. It then sets the custom classname and origin, creates a Pawn instance, and removes the just-allocated engine entity if that instance could not be created. [Instance creation][instance] attaches the data to the engine slot and calls the class’s **Create** method.

**That is not Spawn.** The kit’s own [Fire child creation][fire-child] checks for allocation failure, copies values such as lifetime from the parent, and only then calls the Game DLL’s Spawn through [`dllfunc`][dllfunc]. This lets the Spawn method see configuration already in place. If you have an entity index but not a working object, examine that handoff before changing the class callback.

~~~mermaid
flowchart TD
  accTitle: Runtime creation of a Modding Kit entity
  A["Caller requests a registered class"] --> B["Provider allocates GoldSrc entity"]
  B --> C["Provider stores Pawn instance and calls Create"]
  C --> D["Caller sets per-instance values"]
  D --> E["Caller dispatches Game DLL Spawn"]
  E --> F["Ham hook dispatches class Spawn"]
  F --> G["Engine frees private data"]
  G --> H["Provider dispatches Destroy and clears slot"]
~~~

There are other entrances. During map loading, the [key-value handler][key-values] recognizes a registered classname and can create its instance before routing keys to the class. The [post-create hook][create-hook] takes care of registered engine-linked objects created on the fly that do not yet have a Pawn instance. Both paths lead to the same dispatcher: the [base Spawn hook][spawn] runs the custom reset and Spawn methods for a managed entity that is valid and not marked for removal. It leaves unmanaged entities to the game.

## Follow removal back to the owner

The provider watches [the private-data free hook][free] and calls its [destruction path][destroy] for managed entities. That path calls the class’s Destroy method, frees the Pawn instance and clears the association with the engine slot. The distinction is useful when a class owns extra state: the kit can release the instance it created, but the class still has to clean up resources that only its own callbacks know about.

If your code stores an engine index for later use, remember that indexing the same slot is not proof that the original instance is still there. Keep delayed work tied to its owner or cancel it during destruction. The [resource ownership concept](../amxx-resource-ownership/) explains how to decide which code should release a handle.

:::tip[Read someone else’s kit plugin in four passes]
Start with the call site for the object you care about. Find its class registration, then its Create and Spawn methods, then its Destroy method. Make a note of anything acquired between those callbacks. On a private server, log once at those boundaries and test one successful spawn and one removal. Logging every Think call can change the timing you are measuring.
:::

[kit]: https://github.com/hedgefog/amxx-modding-kit/tree/60562248ba5e1c769b99a676fe593e323ef5938f
[hooks]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L174-L182
[natives]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L204-L249
[include]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/include/api_custom_entities.inc
[register]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/include/api_custom_entities.inc#L11-L19
[create-decl]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/include/api_custom_entities.inc#L71-L80
[create-body]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L1633-L1666
[instance]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L1433-L1480
[fire-class]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/entities/entity_fire.sma#L82-L98
[fire-child]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/entities/entity_fire.sma#L426-L442
[key-values]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L1483-L1522
[create-hook]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L1178-L1202
[spawn]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L1204-L1228
[free]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L1122-L1127
[destroy]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-entities/api_custom_entities.sma#L1524-L1539
[dllfunc]: ../../reference/amxx/fakemeta/dllfunc/
