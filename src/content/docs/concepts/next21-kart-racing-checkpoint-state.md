---
title: How Next21Team’s Kart Racing tracks checkpoints without counting shortcuts
description: Follow a mapped checkpoint through a GoldSrc touch, ordered race state, authored recovery pose and the public Kart Racing lap forward.
---

A kart can cross a finish trigger without having driven the course. It can also fall off the track after a valid checkpoint and need to recover without gaining or losing progress. **Kart Racing** distinguishes these problems: the next checkpoint is a rule of the race, while the reset position is a place the mapper chose for the car to reappear.

This case study follows [Kart Racing][project] at commit `5ee1fb0`. The plugin is credited to **Quake’R** [in its source][credit] and is published by the [Next21Team community][team]. It is one example of their GoldSrc work; the [official project README][readme] links a demonstration. The trace below is from the pinned code, not a local game run.

Also in this series: [how the kart drives](../next21-kart-racing-physics/) and [how its camera and race panel stay aligned](../next21-kart-racing-sprite-ui/).

## A checkpoint is a trigger, not a spawn point

During map setup, [the loader][load] scans `trigger_multiple` entities and looks for targetnames with the `checkpoint` prefix. It parses the numeric suffix, marks the entity as a checkpoint and computes a reference point from the midpoint of the trigger’s bounds. It also looks up separately named markers for that number: `resetN` for the recovery pose and `ufoN` for a different game mechanic. A trigger flags where progress can occur; it doesn’t have to be a safe location or orientation for a car to resume.

[The track setup][layout] orders checkpoint records by their numeric IDs using [two comparators][sort]. The state machine then advances by **position in that ordered array**, not by adding one to the number in the map name. It stores the expected **entity index** for the next physical touch. Those are three distinct identities:

| Identity | Example | What it answers |
| --- | --- | --- |
| Map author’s numeric suffix | The number in `checkpoint20` | Where is this record in the map’s declared order? |
| Position in the sorted list | Second record | Which record follows an accepted checkpoint? |
| GoldSrc entity index | The loaded trigger’s runtime slot | Did the car touch the expected trigger this time? |

Circuit mode uses the first trigger as both start and finish. Trial course uses the last configured checkpoint as a separate finish. In reverse mode the code sorts in descending order and moves the smallest numeric ID back to the front: a course with IDs 1, 2 and 3 becomes 1, 3, 2. That preserves the start line instead of accidentally turning the largest number into the new start. The [same setup][reverse] repositions facing-sensitive markers when direction changes. The [helper][pivot] turns them 180° around a selected horizontal pivot and reverses yaw; it preserves height. Changing list order alone would not turn a reset car to face the new direction.

## Touch is a candidate. Progress is a decision.

A [Ham touch hook][hook] is registered for `trigger_multiple`. The [dispatcher][dispatch] ignores non-kart touchers and then routes checkpoint hits, reset zones and boosters according to the trigger’s assigned marker. The checkpoint handler gets the kart’s owner and checks that the player is racing and not already finished. Only then does it [compare the touched entity to the expected checkpoint][accept].

~~~mermaid
flowchart TD
  accTitle: How Kart Racing validates progress and keeps recovery separate
  A["Kart touches a mapped trigger"] --> B{"Checkpoint or reset zone?"}
  B -->|"Checkpoint"| C{"Expected trigger for active racer?"}
  C -->|"No"| D["Ignore touch; keep progress and recovery"]
  C -->|"Yes"| E["Read optional recovery marker pose"]
  E --> F["Advance expected trigger or record lap or finish"]
  B -->|"Reset zone"| G["Restore saved position and angles"]
  G --> H["Zero velocity; keep expected checkpoint"]
~~~

For a circuit with three triggers, the first start-line touch changes the completed-lap counter from −1 to 0; it starts progression rather than granting a completed lap. The next accepted triggers are the second and third in the configured order. If the car goes from the start to the finish while checkpoint two is still expected, the finish touch does nothing. Only after the last intermediate checkpoint does the start/finish line become valid again. See [race initialization][race-init], the [accepted-touch branch][accept], and the [lap update][circuit].

A tempting shortcut is to add one to a lap counter whenever the finish trigger fires, perhaps guarded by a one-second cooldown. That solves duplicate notifications but still allows a shortcut that takes more than a second. Kart Racing instead checks the transition it expects. Ordinary duplicate touches and skip attempts fail for the same reason: they are not the current expected trigger. This does not claim that every route between two accepted checkpoints is enforced; the mapper still has to place the triggers so the required route is actually represented.

## Reset the car without resetting the race

After an accepted touch, the mod copies the position **and angles** from its reset marker, when one exists. If it has no marker, the saved pose remains unchanged even though progress advances. Both the [held reset input][button] and the [reset-zone handler][zone] reach [the same recovery function][recover]. That function puts the kart at the stored pose, clears velocity and resets motion-related state. It does not update the expected checkpoint or the lap counter.

This is why a good reset marker is usually distinct from the trigger volume and faces the route ahead. Putting a car at the center of the latest touched brush is the wrong default: a brush midpoint might be in midair, against a wall or facing backwards, and a reset may trigger another touch. A deliberate pose can be tuned without changing what counts as valid race progress.

## Extend the race without polling checkpoint entities

The project’s [`kart.inc`][api] exposes `kart_on_player_lap_pass` for a separate results or presentation plugin. [Kart Racing registers it][create-forward] as a three-cell AMX Mod X forward. Its arguments are player index, current lap and finished flag. In circuit mode the [forward is sent on a valid finish-line crossing][circuit]; in trial-course mode the [finish handler][trial] invokes it with lap 1 and finished true. On a circuit’s initial start-line crossing, the implementation can deliver lap 0. A completed-lap counter should not treat that notification as a scored lap.

The circuit implementation updates the lap and finished values **before** dispatching the forward, but writes the next-checkpoint field **after** it. Subscribers can use the callback’s three values without guessing at transient internal state. If a subscriber queues work beyond the callback, [capture a connection identity rather than relying on a recycled slot](../../guides/amxx-player-session-state/).

A small private-server test is enough to check those boundaries. Use a track with three numbered triggers. Cross them in order and note the first lap-0 notification, then the first lap-1 notification. Try skipping the second trigger and confirm neither the result nor recovery advances. Compare a reset with and without a `resetN` marker. Finally test reverse order and a trial-course finish; those exercise the mapper’s decisions separately from the forward consumers.

Another Next21Team example uses state quite differently: see [how Lifebar renders one health bar differently for each viewer](../next21-lifebar-per-viewer-sprites/).

[project]: https://github.com/Next21Team/Kart-Racing/tree/5ee1fb04db791d3a33d69ae9e622a4d543318d64
[team]: https://github.com/orgs/Next21Team/repositories
[readme]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/README.md
[credit]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L10-L14
[load]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L535-L570
[layout]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L989-L1022
[sort]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1206-L1222
[reverse]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1024-L1055
[pivot]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L4533-L4549
[hook]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L619-L626
[dispatch]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L3846-L3861
[accept]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L3863-L3902
[race-init]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1133-L1147
[circuit]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L3981-L4057
[button]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1966-L1974
[zone]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L4060-L4070
[recover]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2531-L2554
[api]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/include/kart.inc#L34-L42
[create-forward]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L517-L520
[trial]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L3904-L3962
