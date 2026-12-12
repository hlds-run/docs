---
title: "Before AMXX: the intertwined history of Admin Mod, Metamod, and AMX Mod"
description: "Trace GoldSrc server scripting from the early Admin Mod archives to OLO's AMX Mod and the AMX Mod X fork, using original release files, changelogs, and source code."
---

**The projects appeared in roughly that order, but they did not descend from one another in a single line.** Admin Mod was an early way to administer a Half-Life server from inside the game and became an early host for Small scripts. Metamod grew out of the loading problem Admin Mod had already tackled, then became a shared native plugin loader. OLO's AMX Mod was a separate Small host that ran on that loader. AMX Mod X was a direct fork of **AMX Mod**, not of Admin Mod. The original projects continued to release or be maintained independently after the fork.

The 1990s part needs a caveat. Half-Life's release in 1998 is certain. An Admin Mod source credit starts in 1999, but that is not a dated public release. The earliest Admin Mod package entry I could verify in the surviving project archive is version **0.72, dated 15 March 2000**. A later community history puts the first coding in February 2000 and likewise identifies 0.72 as the first official release. The agreement makes the public chronology firmer; it does not prove a day in 1999 on which people first downloaded it. [Valve's game release date][hl]; [Admin Mod 0.72 archive][admin-072]; [German community retrospective, p. 22][admin-history].

## A map of the relationships

The labels on the arrows are the story. One means that a loader was generalized. Another means that a project runs on that loader. Only one means that a project began from another project's codebase.

~~~mermaid
flowchart TD
    HL["Half-Life engine and GameDLL interface"]
    Early["Early Admin Mod: administration and DLL forwarding"]
    Meta["Metamod by Will Day: shared native loader"]
    Admin["Later Admin Mod: Metamod plugin and Small host"]
    AMX["AMX Mod by OLO: separate Small host"]
    AMXX["AMX Mod X: fork of AMX Mod"]
    Pawn["Small, later named Pawn: language and toolkit"]

    HL -->|"provides the interface"| Early
    Early -->|"earlier loader work"| Meta
    Meta -->|"loads"| Admin
    Meta -->|"loads"| AMX
    Meta -->|"loads"| AMXX
    AMX -->|"codebase fork, 2004"| AMXX
    Pawn -->|"used by"| Admin
    Pawn -->|"used by"| AMX
    Pawn -->|"used by"| AMXX
~~~

## Selected public milestones

The timeline shows when public milestones occurred; the relationship graph above shows which projects shared code or infrastructure. The spacing is not proportional to elapsed time.

~~~mermaid
timeline
    accTitle: Selected public milestones in GoldSrc server scripting
    accDescr: Half-Life shipped in 1998. Public records then show Admin Mod in 2000, Metamod 1.0 in 2001, AMX Mod 0.3 in 2002, and the first public AMX Mod X alpha in 2004. The table gives exact dates and evidentiary limits.
    1998 : Half-Life ships
    2000 : Admin Mod 0.72 and 0.73 archives
    2001 : Metamod 1.0
    2002 : OLO publishes AMX Mod 0.3 beta
    2004 : AMX Mod X 0.1 alpha : AMX Mod X 1.0
~~~

| Date | What the record supports | What it does not establish |
| --- | --- | --- |
| 19 November 1998 | Valve's release date for Half-Life. | An Admin Mod release in 1998 or 1999. |
| 15 March 2000 | Admin Mod 0.72 and 0.73 both have archive records: 11:31 and 15:05 UTC, respectively. | A 1999 public release, or the absence of earlier private builds. |
| February–March 2001 | Will Day's Metamod changelog records RC1 on 8 February and 1.0 on 30 March, prepared for inclusion with Admin Mod 2.50. | The first private prototype or the exact date Admin Mod 2.50 reached all users. |
| 10 October 2002 | The AMX Mod archive and its changelog identify OLO's 0.3 beta, the earliest known release in that chronology. | That its source started on that date or that no builds preceded it. |
| 8 March 2004 | AMX Mod X publicly announced its 0.1 alpha. | Full AMX plugin compatibility, which was a goal, not a guarantee. |
| 2004, March to November | AMXX went from the 0.16 bridge release through the 0.20 work to 1.0. | That the old AMX Mod stopped the moment the fork shipped. |
| 2005–2006 | AMXX changed compiler/runtime generation and later added a legacy compatibility option; AMX Mod still had its own releases. | A single clean switchover, or that all old scripts always worked unchanged. |
| 2007–2014 | AMXX 1.8-era development, a SteamCMD-era emergency release, and the announcement of a GitHub move. | That HLDS itself or other GoldSrc projects were rewritten as parts of AMXX. |

The confidence behind those dates varies. The dated October archive actually contains a README, includes and plugins that can be inspected. The 2004 announcement records what the team told users the day of a release. The modern AMX Mod site's account explains how later maintainers remembered the split, but cannot independently settle the exact revision the other team imported. Throughout this article, a dated release note is evidence of what the team announced. It is not necessarily a record of the first commit or the first public mirror. [Metamod changelog][meta-log]; [AMX Mod changelog][amx-log]; [AMXX 0.1 announcement][amxx01]; [AMX Mod retrospective][amx-about].

## 1. The 1998 starting point: what an add-on had to fit around

Without this part, the names sound like competing replacements for the same thing. Half-Life separates the engine from game-specific code. An HLDS instance runs the server and loads the game library for the mod in use. The game library supplies behavior such as spawning and calling game rules. The engine provides services the game code calls in the other direction. Valve's published SDK shows both sides of that relationship: the server library exports an entry point such as `GetEntityAPI` to supply a function table and receives the engine function pointers via `GiveFnptrsToDll`. The current public tree illustrates the family of interfaces; it is not being presented as a byte-for-byte snapshot of November 1998. [Valve SDK exports][hl-exports]; [Valve's GameDLL implementation][hl-game].

If you were writing a full Half-Life mod, replacing the GameDLL was a natural place to put game behavior. If you ran somebody else's game mod and just wanted your own administrative commands, that was a much bigger intervention than you needed. You did not want to reimplement Counter-Strike or Team Fortress Classic to add map administration. You wanted to keep the original game library and insert a small piece around it that could see and act on calls passing through.

That is the practical attraction of a proxy library. The engine loads a library that looks like the game library it expects. The proxy loads the real one and forwards the calls it does not need to handle itself. For the calls it does care about, it can do extra work before or after forwarding. In a simple conceptual example, the engine delivers a client command. The wrapper can see whether the command belongs to its administration system. If it does not, normal game code should still have its turn. Changes to ordinary game rules remain in the original library.

There is a hidden difficulty in this story. GoldSrc maps name entity classes, for instance a spawn point or a trigger. The GameDLL's exported entity factory entry points must still be visible through any intervening library. Knowing the general engine interface is not necessarily enough to make an unfamiliar mod's map work. Valve's SDK `LINK_ENTITY_TO_CLASS` macro shows where a named class turns into a callable factory; Metamod's 2001 notes distinguish being able to load an unfamiliar game library from being able to satisfy all of that mod's entity requests. A server starting and a server correctly running the map are two separate achievements. [Valve SDK entity export macro][hl-entities]; [Metamod changelog, 1.0-rc5][meta-log].

This also explains why the older documentation sometimes says `mod` three times while referring to three different things: the active game directory, a native library in or beside that game, and an add-on package with its own scripts. A modern explanation can flatten these into “the server plugin”, but a historical explanation cannot. Which component gets loaded first is exactly what changed between the early and later forms of Admin Mod.

## 2. Admin Mod: what is actually known about 1999 and 2000?

The project's own [team page][admin-team] credits **Alfred Reynolds** as founder. Its [credits][admin-credits] distinguish Alfred's administration and loader-port work from the loader and entity-handling work credited to **Jeffrey “botman” Broome**. That is firmer ground than deciding that one person invented every layer. The project was an administration system, with native work at the connection to the server and script work higher up. It was never necessary for the players to be running a different game client just because the server owner wanted a distinct set of admin commands.

Three pieces of evidence are often collapsed into one claim:

1. **1999 appears in source copyright notices.** For example, the preserved Admin Mod base script credits Alfred Reynolds, Florian Zschocke and Magua for a range beginning in 1999. Its CVS header identifies a revision in July 2004, not an original 1999 file. A copyright range may tell us that a work or a body of work includes material from that year. It does not show that the named package was publicly posted in 1999. Notice the same issue later in OLO's `amxmod.inc`: the copy in the 2002 archive carries a range beginning in 2000. It would be a mistake to date the 0.3 release from that header. [Admin Mod base script in the preserved source tree][admin-script-credit]; [AMX 0.3 package][amx03].
2. **February 2000 coding is a retrospective account.** The German Admin Mod community history gives that month, credits botman's early help, and names 0.72 as the first official release in March. The surviving project catalogue corroborates the version and month, but it does not independently date the first day Alfred wrote code. [Community history, p. 22][admin-history].
3. **15 March 2000 is the earliest public package date I could verify.** SourceForge's main version catalogue lists `halflife-admin-0.72.tgz` at 11:31:45 UTC and `halflife-admin-0.73.tgz` at 15:05:31 UTC on the same day. The separate `OldFiles` folder, looked at on its own, misleadingly ends at a later item: an mSQL 0.79 package from 25 March. It is not the full project archive. That folder also lists 0.80 packages on 16 April, then 2.01 and a 2.02 MySQL package in July. Two packages dated the same day show a quick succession in the published file record, but we cannot infer the reason for the second build from the timestamps. [Version 0.72][admin-072]; [version 0.73][admin-073]; [the separate OldFiles directory][admin-files].

So did it start in the nineties? **Possibly, depending on whether “start” means ideas or early code; there is not enough here to say it shipped then.** The contemporaneous distribution record we have starts in early 2000. Half-Life itself is solidly a 1990s release. Both can be true without assigning Admin Mod a false birthday.

The early downloads already say something about the problem people were trying to solve. There is a general set of binaries for admins to install, and a variant with a database in its name. For a casual standalone server a local configuration might be enough. In a setup with multiple servers, there is an obvious reason to want a shared source for administrative policy. The archive establishes that people were packaging database support; it does not establish how common a particular deployment was or which variants any host had enabled.

The project description explains administration from a player's console and compatibility with Half-Life-based games supported by Metamod. Admin Mod's own [complete script collection][admin-scripts] also preserves a whole script from version 2.10, under Alfred's name. That is a different kind of evidence from observing that the later project calls itself programmable: a reader can see that administration actions, argument parsing and policy were already being expressed as Small script. The page also carries other contributors' versions. Do not use the date an archive service crawled that page as the date the original script was written. [Admin Mod overview][admin-overview]; [project scripts][admin-scripts].

The distinction between admin actions and extensibility is worth dwelling on. An in-game admin console gives a chosen user permission to invoke predefined actions. A script platform lets the server operator change how a request is interpreted, when a rule applies, or what gets announced. To do the latter you need a point where the game hands your add-on an event, a language in which you can describe policy, and a set of ways for that policy to call back into the host. A script that parses an argument and then invokes a map action is already crossing all three layers. The later names differ, but that division is visible before AMX Mod X existed.

### The 0.72 tarball shows a pre-Metamod server layout

I retrieved the actual [0.72 tarball][admin-072] and inspected its directory and text entries. In its Counter-Strike subtree, `cstrike/liblist.gam` identifies Counter-Strike Beta 6.0 and points the game's Windows and Linux library settings to `dlls/admin.dll` and `dlls/admin_i386.so`. The real Linux Counter-Strike library, `dlls/cs_i386.so`, is named in `cstrike/admin.ini`. That is the proxy relationship in two small files: what the engine is told to load and what the wrapper is told to load. There is also a separate `phineas/` layout in the same tarball. Neither subtree lists Metamod or ships a `.sma` example; do not project the later documented Small scripting interface backward onto this packaging record. The SHA-256 for the inspected tarball is `b9ec7f1154503b45b7870b2f75fc102a886fa93b1560309d21a5c75525038f78`. No binary in the archive was run. The 0.73 tarball from later that day retains byte-identical `liblist.gam` files in both directories but does not include either `admin.ini` member from 0.72. This is a package-level difference; without a matching explanation or source diff, I would not infer an implementation change from it.

The package also illustrates what date stamps can and cannot tell us. Its tar members have March 2000 timestamps, with the Counter-Strike `admin.ini` dated 7 March and the two native libraries dated 14 March in the listing. Those dates are consistent with a package posted on 15 March. They do not independently fix a development start date; even the timestamps of the files that got copied into a release are not evidence of when the first prototype was written.

## 3. Metamod: the part that came out of Admin Mod and then loaded it

On first read, “Metamod was based on work in Admin Mod” and “Admin Mod requires Metamod” look contradictory. They refer to different times. Early Admin Mod needed to load or forward to the real game library to provide its own server features. Metamod generalized that slot into a native plugin manager so the admin add-on no longer had to be the one special owner of it. Metamod's preserved [About document][meta-about] explicitly contrasts the single admin add-on's built-in features with the ability to load several feature libraries. [Will Day's changelog][meta-log] supplies the dated evidence.

Two entries are especially revealing:

- **8 February 2001, 1.0-rc1.** The changelog covers both Windows compilation and example configuration, alongside a small stub plugin. This is already a framework someone else is supposed to target, not just an internal change in the admin commands.
- **30 March 2001, 1.00.00.** The log says the release was prepared for inclusion with Admin Mod 2.50. By then the loader and the admin add-on have their own version numbers. Users could encounter them in a single package without them being the same program. [Metamod changelog][meta-log].

Between those entries, the 7 March notes talk about making the real GameDLL's API tables available to each plugin when attaching, and loading the game library first so the tables exist when needed. The 27 March notes discuss a separate way to point Metamod at a game library not already in its recognition list, with an explicit caveat about entity factories. These matter because a loader does more than call `dlopen` or `LoadLibrary`: it manages who sees which interface, when initialization happens and which calls survive the wrapper. In a single-admin-DLL arrangement each add-on had to solve such questions itself. With a native host the rules can be shared. [Metamod changelog, March 2001][meta-log].

The practical result is two independently meaningful lists. The Metamod list answers which native add-ons have loaded. A script system's plugin list answers which scripts **that system** has loaded. If both Admin Mod and AMX Mod X are installed, they are siblings as far as Metamod is concerned. Metamod does not take each script in the AMXX folder as a new engine-level plugin. Instead it loads AMXX once, and AMXX loads those scripts itself.

Think of a server with three native add-ons: administration, statistics, and a web-facing service. Each may need to observe some server callbacks. Installing a separate proxy replacement DLL for each one would leave the operator to build a fragile chain and guess which one forwards to which. With Metamod the add-ons target a defined interface. This does not guarantee their behaviors are composable. Two add-ons can still want to handle the same command or disagree about whether a particular callback ought to proceed. It does mean they need not all independently pretend to be the only GameDLL.

A 2005 [support thread][parallel-forum] is a concrete artifact from the overlap years. A server operator's console output lists AMX Mod X 1.00, StatsMe and WebMod, while a separately configured Admin Mod entry is not loading. What matters here is not the eventual support diagnosis. The operator and the replies treated all of these as entries in the native layer. This is direct evidence of how people thought about installing them, and not proof that this particular operator managed to run both successfully. It is much stronger than a modern screenshot of an imagined 2005 setup.

It is easy to misread that history in the opposite direction too. Metamod did not come from AMX Mod merely because AMX Mod used it. Metamod 1.0 predates the earliest documented AMX Mod distribution by over a year. And the dependency never implies that Metamod and Pawn are intrinsically connected: a native add-on that implements everything in C or C++ can use Metamod without running any Pawn machine.

## 4. Small, AMX and Pawn: the language is another family tree

Before we get to OLO, one more naming problem. **Small** is the language name used in period documentation. **Pawn** is its later name, as its author **Thiadmer Riemersma** explains on the CompuPhase site. **AMX** may refer to the abstract machine or its compiled image, as well as being part of the name of a specific Half-Life add-on. **AMX Mod** and **AMX Mod X** are hosts: they supply the plugin API, events, and the surrounding component lifecycle. Neither team invented the language by naming its add-on after the machine. [CompuPhase's account of the rename][small-rename]; [embedding features][pawn-doc].

The separate roles are visible in what you could distribute. A `.sma` is source for a compiler. An include can declare APIs supplied by the host. The compiler emits a program for the abstract machine. The host resolves native calls, invokes entry points, and provides runtime context such as a player slot. An include describing a message function is not itself the implementation that will send a message on the server. An abstract machine which can execute the compiled instruction stream does not automatically understand the game world's concepts.

This is why the old stack could be attractive to server owners. Small had a C-like syntax and a compact execution model aimed at embedding. The server-specific code, including its operating-system concerns, could stay in a native library, while a script could be compiled separately. AMX Mod 0.3's README explicitly intended its compiled scripts to travel across the Windows and Linux distributions of that host. That is an operating-system portability statement within a supported host. It is not a claim that the same file will work in the different runtime on the next download page. [CompuPhase Pawn description][pawn-main]; [AMX Mod 0.3 README in the original package][amx03].

There are at least four distinct compatibility questions, all of which show up in the archives:

| Question | A reason the answer can be no |
| --- | --- |
| Can I compile this source? | The target include set lacks a declaration or the compiler generation rejects the syntax. |
| Can the host load the compiled program? | The file format, bytecode, or required native list is different. |
| Will the host call the same entry points with the same meaning? | A forward evolved, a module is absent, or its event rules differ. |
| Does it behave the same on this server? | A different game mod, engine build, authentication mode or configuration changes what the plugin sees. |

In other words, a resemblance between two snippets, and even a resemblance between two binary headers, does not answer the host compatibility question. That's the key to understanding why Admin Mod and AMX Mod could use the same style of scripting and still draw a firm line between their respective plugins. Later in the AMXX story, the reverse surprise also occurs: a build can intentionally restore support for some artifacts without reuniting the projects that produced them.

## 5. OLO's AMX Mod: open the October 2002 package

The [AMX Mod project history][amx-about] names **Aleksander “OLO” Naszko** as creator and places the start in 2002. The [preserved changelog][amx-log] calls **0.3**, dated **10 October 2002**, the first *known* release. The word “known” is doing real work: the version is already 0.3. We should not invent 0.1 and 0.2 releases, claim they were private, or declare that they never existed. We should open the thing we actually have.

The [archived `amx-0.3.zip`][amx03] is small enough to inspect without running anything. I read its directory and text entries rather than launching its old executables. The layout is a self-contained snapshot of what an AMX Mod user needed:

- `addons/amx/dlls/` holds a Windows library and a Linux shared object. Those are what Metamod loads.
- `addons/amx/plugins/` holds a `plugins.ini` and compiled `.amx` example plugins. This is the list **AMX Mod** reads.
- `addons/amx/examples/` holds the corresponding `.sma` files, includes and the Windows and Linux builds of `sc`, the Small compiler. The example names include `glow`, `slay`, `bomb`, and `tkrevenge`.
- `addons/amx/amxmod.txt` describes how to install the native library through Metamod, how to find the native declarations, and how to compile the examples. The path in a prose instruction and the actual member path are not consistent everywhere; use the archive listing for what's really present. [0.3 package][amx03].

The README contains the most decisive contemporary statement about its relationship to Admin Mod: **“Scripting is the same as it is in ADMINMOD.”** OLO immediately points out that the structure is different and that plugins from the two hosts are not interchangeable. Both halves belong together. Quoting only the first turns shared language and familiar writing style into an unwarranted compatibility claim; ignoring it erases the practical continuity an experienced Admin Mod scripter would have recognized. In the verified 0.3 distribution Metamod is required, but Admin Mod is not listed as a prerequisite. [0.3 package, `addons/amx/amxmod.txt`][amx03].

The include is another valuable viewpoint. It declares `plugin_init`, callbacks for player connection and user-info changes, and constants such as `PLUGIN_CONTINUE` and `PLUGIN_HANDLED`. An AMXX programmer can recognize these ideas today. That does not make the entire early API identical. The [March 2004 AMXX release list][amxx01] goes out of its way to distinguish functions moved into modules from functions being added, and most intervening AMX releases changed the API too. The useful comparison is between a particular file and a particular later include.

An interesting archival trap is that some binaries inside the 0.3 ZIP carry 2001 timestamps, while the README and several `.sma` and `.amx` entries carry October 2002 timestamps. A per-file date is weaker evidence than it looks. A build machine clock, a copied tool, or a ZIP repack can preserve or alter it. The release changelog, the package README identifying 0.3, the directory structure, and several consistent source dates together are a better account of the release than taking the minimum timestamp in the directory. For reproducibility a SHA-256 of the specific ZIP inspected is given below.

### Why the 0.3 layout mattered

A player wanted a better server, not a new game install. The operator could keep the game as it was and replace or add a server-side script. A scripter could publish the source file with instructions for one or two includes, without building a shared object on every supported operating system. And the people maintaining the host could add a native once and expose it to many plugins. This does not mean all AMX Mod development was easy or portable, but it explains why the shape of the package could support an ecosystem.

Consider the difference between downloading one archive that “does admin things” and downloading a script that deliberately does just one thing. In a script ecosystem, the small add-on can be enabled on one server and not another; it can rely on common permission behavior; another person can learn from its source. Its author need not own the GameDLL boundary to write it. Function names, example scripts, include comments and error messages become infrastructure because they tell third parties how to build on the host.

Versions after 0.3 expanded that surface. The [original AMX changelog as preserved by AlliedModders][amx-log] records multiple 0.x releases in late 2002 and 2003. Look at the kinds of change rather than only the numbers: declarations acquire flags or different parameters, core and optional modules change what they own, and scripts in the base distribution evolve. By the time the fork appears, there is already code to reuse, users with existing configurations, and a library of third-party expectations. The dependency is not just that someone wants a particular new command. They want their existing server to stay intelligible through the change.

The earliest artifact also explains why “AMX is a command prefix” is not a reliable classification. A project can keep commands beginning with `amx_` after it renames a directory or changes its filename extension. The console name is a contract with whoever typed it or put it in a config; the filename extension is a contract with the loader and tooling. Renaming one can be valuable while retaining the other is a feature. That tension becomes visible again in AMX Mod X.

## 6. The fork: what AMX Mod X inherited, and why it split

The fork is the part of the familiar story that can be stated without qualification: the [AMX Mod X changelog][amxx-log] records the AMX Mod code import, and the [pinned AMXX source][amxx-inc] still credits OLO's project. The AMX Mod retrospective identifies **SniperBeamer and BAILOPAN** with the creation of the fork. AMXX's own history presents the split as a response to governance and development concerns: a more open project, a central codebase, and a place for community contributions. The later AMX Mod account acknowledges the fork and describes the original project continuing. The convergence of these accounts is useful; neither side's assessment of the other is neutral testimony. [AMXX's account][amxx-about]; [AMX Mod's account][amx-about].

That wording makes room for a question people still ask: **which exact AMX version became AMXX?** The later AMX Mod history uses 0.9.9 when discussing resemblance and provenance. The AMXX FAQ also compares its March 0.16 to both AMX Mod 0.9.8 and 0.9.9. But the preserved AMX changelog dates the **final public release of 0.9.9 to 2 August 2004**, after AMXX 0.1 and 0.16 were already available. That rules out a literal reading in which the public August ZIP was the starting package for March. It does not rule out common code, a pre-release snapshot, or a later retrospective using the familiar final version as shorthand. Without an unambiguous original revision pointer I would credit the late AMX Mod 0.9.x codebase, not claim the exact final 0.9.9 package as the common ancestor. [Original branch release date][amx-log]; [AMXX compatibility FAQ][amxx-faq]; [AMX Mod retrospective][amx-about].

It is worth separating several claims here:

- **“The two projects had much of the same code.”** This is what an initial import and surviving attribution support. It is not a verdict on each later file.
- **“They were close enough that old scripts could often be adapted.”** This is an engineering goal consistent with early release notes and comparisons, but different compiler and module versions already mattered.
- **“The original stopped immediately and everybody joined the fork.”** The dates contradict it. A new AMX Mod package still had a distinct version and release story in 2005 and 2006.

To a server owner, the choice to fork created a migration problem before it created a new feature list. Existing commands live in guides, admin habits, automation, and server configurations. The team could preserve names and many scripts so that learning the new system did not mean relearning the console from scratch. At the same time it needed a way to move game-specific functionality out of places that no longer made sense for a multi-game project. That combination explains why early notes contain both calls that look familiar and changes that invalidate an old assumption.

Open development had a concrete archival consequence. When a project has identifiable releases, source files with author credits and a shared revision history, a later reader can test a story against several artifacts. It does not make old claims infallible. It does make the difference between “the project said we support this” and “here is the declaration or implementation that does it” possible to examine. The early AMXX [comparison chart][amxx-chart] advertises the public revision system as a benefit. The chart is useful as a period document precisely because it is a pitch: it shows what the fork's maintainers considered a reason to migrate, not an independent benchmark of project quality.

## 7. 2004 month by month: from imported code to a separate platform

### March 8: the first release, and why there were two packages

The [0.1 announcement][amxx01] calls the release an alpha and explicitly warns against deploying it in production. Compatibility with AMX Mod was an objective, not a result the team claimed to have finished. The announcement offered separate **Steam** and **WON** downloads. That detail anchors AMXX in a continuity problem already facing operators: which server generation, authentication and packaging assumptions does this add-on match? A 2020s reader opening a single archive from an old mirror can miss that a release title alone did not identify the right artifact even at the beginning.

The change list also gives a better explanation of the fork than “they added an X.” It records a Small compiler and abstract-machine update, admin and configuration work, and visible **Engine** and **Counter-Strike** module boundaries. The same announcement lists the former kind of API handling entities and messages, and the latter kind handling mod-specific equipment, team, hostage and other state. A generic GoldSrc script should not depend on Counter-Strike state by accident. Keeping the two API families separate makes those boundaries easier to see. [AMXX 0.1 announcement and change list][amxx01].

Two of the console entries mentioned in the 0.1 notes are the plugin and module inventories. That separation was already useful in the first public release. A script that failed to load could have a source-level problem, or it could have a missing module. A native plugin loaded by Metamod could in turn be a different thing from either. The operator needed three questions, rather than a single “is AMX loaded?”: did the native host attach, are the providers it expects visible, and did the particular script load?

As a result, early instructions for WON are not a recipe to follow on a SteamCMD server today. They are evidence that the author had users on more than one distribution channel. For reconstructing an issue, the pairing of the archive and the engine is information. For publishing a modern guide, copy the insight about pinning the pair, not the historical path or executable.

### March 25–26: 0.16 and the limits of compatibility by naming

The news archive timestamps the 0.16 announcement on March 25, while the bundled documentation changelog indexes the release on March 26. The SourceForge old-files list has upgrade packages dated March 26. This is a small but instructive discrepancy. A news post, an archive upload, and a changelog heading need not use the same local clock or mark the same event. They agree on the release window; they do not justify inventing a timezone to make the visible dates identical. [0.16 announcement][amxx016]; [bundled changelog][amxx-log]; [SourceForge distribution records][amxx-files].

The article announced that `amx.cfg` moved to `addons/amxx/configs/amxx.cfg`, configuration helpers were used more deliberately, and custom files got their own place. The code changes were primarily practical fixes while the new module API was still ahead. Look at that change through an administrator's eyes. A plugin can compile and load and still look broken because it reads the wrong configuration directory or a setup script executes the old filename. Syntax compatibility cannot save a path that no longer resolves. Directory helpers, a documented layout, and release notes are part of runtime compatibility. [March 0.16 release note][amxx016].

This is also an instance where a modern name would lead you astray at an archaeological dig. Do not silently normalize an early `addons/amxx/` path to today's `addons/amxmodx/` when reporting what the March announcement said. Preserve historical filenames in source notes, then use the present layout if you provide present-day instructions. They answer different questions.

### Spring to autumn: the long 0.20 work

The AMXX FAQ points readers to the 0.20 generation as the substantial break from the close early resemblance with AMX Mod. The [release archive][amxx-preview] records multiple technology previews and release candidates. It even records reversals: the September preview note discusses ordinary users' complaints about a newer compiler and a return to the previous one. That is a more useful picture of software evolution than a neat progression of upload dates. The project was trying to change its platform while still accepting scripts written by a live community. [AMXX FAQ][amxx-faq]; [0.20 preview announcements][amxx-preview].

The [module development documentation][amxx-sdk] captures one important architectural outcome. A module can ask for exported core functions through the module interface, rather than requiring every client to be rebuilt merely because the core adds an internal slot to a fixed interface structure. This does not abolish ABI compatibility work, but it does give the core more room to evolve without turning every module into a synchronized build of the same source tree. Think of it as making the boundary explicit: which capabilities may a separately distributed module ask the host to provide, and how should it fail when they are not there?

Mod-specific support, permissions, text and configuration made this more than a compiler project. The closer the frontend experience of upgrading could remain to familiar AMX Mod behavior, the more room the team had to change the bottom of the stack. Conversely, when the new host could actually expose a new event or support a mod cleanly, the cost of migration became easier to justify. That is a reading of the engineering tradeoff, not a claim that every contributor had a shared master plan.

### November: the 1.0 name and the Half-Life 2 backdrop

The AMXX changelog labels **1.00** with 14 November; the [final public announcement][amxx100] is dated 15 November on the site and in the forum archive. The latter explicitly discusses the imminent release of Half-Life 2 before affirming work on Half-Life 1. The release naming is telling in a different way too: the preview line the team had called 0.20 is followed in the public record by a 1.0 release. A version jump is an editorial signal about maturity and intended use; it is not evidence that the codebase was thrown away between two uploads. [Bundled release changelog][amxx-log]; [final release thread][amxx100].

Read the final announcement and the forum replies together. The former gives a reassuring release message; the latter includes concrete questions about installation and upgrade behavior. For history, both are useful. A team shipping a stable addon is selling a reliable path from one deployment to another, not merely a working compiler. A report about an installer error does not negate the release or prove the whole addon was broken. It illustrates the gap between having new binaries and making sure the audience can use them.

And what of the new engine? Being able to write scripts in a language with a familiar syntax does not bridge an engine boundary. A different engine and native plugin interface call for different hosts. Later tooling can share compiler work or community infrastructure, but AMX Mod X remains about Half-Life 1 and its family of GoldSrc games. Treating SourceMod as a renamed AMXX would repeat exactly the category error that makes Admin Mod, AMX Mod and AMXX sound like consecutive versions. [AMXX project scope][amxx-about]; [SourceMod project's scope][sourcemod].

## 8. The split did not end in 2004: parallel versions, breakage and compatibility

AMX Mod's release list continues after the first AMXX announcement. Its preserved changelog has 0.9.9 in August 2004, plus a 2005 branch. The later maintainers' history credits a wider group around the 2005 work, including dJeyL and KRoT@L, and describes KRoT@L's subsequent 2006 releases. The project files catalogue still lists original-era releases and later repackages. This does not prove that the two communities were the same size, or that momentum stayed the same throughout. It proves that you cannot date the original project's end by the fork's existence. [AMX Mod changelog][amx-log]; [AMX Mod files catalogue][amx-files]; [later maintainer account][amx-retro].

Admin Mod is an independent counterexample too. The official SourceForge project still shows the 2.50 branch and an Admin Mod 2.50.59 release notice in early 2004. The AMXX 0.1 date therefore sits within an era of overlap. Old server advertisements and instructions may mention the three names in the same year without any contradiction. Look for actual required components and filenames. [Admin Mod 2.50.59 release notice][admin-259]; [Admin Mod file archive][admin-releases].

### 2005: a compiler upgrade changes what a binary can mean

The AMXX FAQ used to discuss loading old AMX programs; it also records that its earlier compatibility feature was removed in the **1.5** generation because the Pawn upgrade broke backward compatibility for that route. The bundled changelog describes the move to **Small 3.0**, newly called **Pawn** by CompuPhase, with compiler changes that affected the kinds of source the new compiler accepted. Treat the language rename and the host's decision to take a particular compiler/runtime version as two events. Renaming a language does not alone invalidate an old plugin. A concrete change in compiler, output or VM support can. [AMXX FAQ][amxx-faq]; [1.50 release changelog][amxx-log]; [CompuPhase][small-rename].

This matters when someone says, “I have a 2003 plugin and it still works.” Do they have the identical compiled file? A recompile of old source with new includes? A port with one changed callback? A newer distribution containing the same idea under the same name? Those are all reasons an operator might say the plugin “still works”; only the first demonstrates byte-for-byte compatibility. Keeping those levels separate makes old success reports useful instead of contradictory.

The surviving 1.60 announcement also thanks **Faluco** for making remaining OLO-style files conform to the project's coding conventions, alongside debugger and tool changes. This is another kind of continuity: when a codebase is reformatted, it can become easier to maintain without losing credit for its origin. Neither a different style nor a rewritten debugger erases the import. And a credit header does not imply the old and new implementations are now identical. [AMX Mod X 1.60 announcement][amxx160].

### 2006: what AMXX's legacy layer proves, and what it does not

The [September 2006 1.76 announcement][amxx176] calls `amxmod_compat.amxx` an optional, experimental compatibility layer. The [project wiki guide][compat] describes enabling it and discusses loading or working with legacy scripts. Grouping adaptations in a separate plugin lets the new host stay coherent without pretending that every old API is still a native part of the core. It also lets a server operator decide whether the benefits of retaining a particular old plugin are worth the additional surface.

There is a subtle trap here: compatibility can be *reintroduced* after an older route is lost. Saying “1.5 dropped compatibility” and “1.76 offered a compatibility layer” is not contradictory, and neither statement authorizes the sentence “AMXX always ran every old AMX binary.” A layer can deal with a range of native names and formats without reproducing every undocumented behavior of every old module on every game. This is evidence for an engineering bridge between the projects, not for a rebranding or a merger of every source tree and every maintainer.

Even the first-party labels differ. An old SourceForge description loosely describes the projects as one in effect after the fork. The AMX Mod archive continued to offer a distinct product and its later operators explicitly distinguish it from AMXX. Both records can be true as descriptions of how the authors positioned their projects; as exact genealogy, the archived releases are stronger. The useful claim is that AMXX became an important continuation with an actual codebase fork and some compatibility work, while AMX Mod retained its name, releases, and later revival. [AMXX SourceForge project description][amxx-sf]; [AMX Mod project history][amx-about].

The AMX Mod site's retrospective attributes an announcement ending the then-current development effort to **m0gely** in December 2006 and describes an independent revival in 2010 with `2010.1`. I did not verify an original intact December announcement on the old forum, so this is a later maintainer's account, not a verbatim first-hand chronology of the shutdown. The 2010 site and download listings do show the continued public product. It is safer to write that a line of maintenance ended and that a later team announced a revival than to assign a permanent date of death to a program whose archive is still distributed. [AMX Mod retrospective][amx-about]; [revival announcements][amx-revival]; [files catalogue][amx-files].

## 9. 2007 and after: the layer outlived its original job

The 1.8-era release notes make clear how far AMXX had moved beyond administration. The [1.8.0 announcement][amxx18] calls out dynamic arrays and Ham Sandwich. An array handle matters when a plugin needs to own a collection whose size is not fixed at compile time. Ham Sandwich lets scripts hook or call virtual functions on game entities, going beyond what a newcomer might think of as an “admin menu plugin.” The current [Ham interface][ham] also documents the mod-specific data it needs. This is a continuation of the original engine/GameDLL constraint: a script cannot make a game-specific position in the interface universal just by naming it.

That path also suggests why the older layers did not become obsolete when the language acquired a new trick. Consider what happens when someone presses a console command and a script wants a game action. At the top, the script can validate permissions and arguments; the host manages how the callback is dispatched and how its native dependencies are resolved. Further down, the module may cross a game-specific boundary. Mechanics differ by command, but the history remains readable if you ask where the decision happens. Adding dynamic arrays or a new type of hook expands what the script host provides. It does not move that entire stack into the language.

In **February 2013** AMXX 1.8.2 was announced as an emergency bug-fix release during Half-Life servers' move to SteamCMD. A server owner could use the same concepts and the same script sources across the transition, but still need a corrected native host for the new environment. The platform changes around the add-on matter even when the language edition does not. This is the later echo of maintaining two archive variants at the first public release. [Official 1.8.2 announcement][amxx-news].

In **May 2014** BAILOPAN announced **Arkshine** as maintainer and the move to GitHub. Continuing to make progress relied on changing maintainers and hosting, not preserving every process from the first team indefinitely. In **2018** the development update made explicit that the line previously labeled 1.8.3 was renamed to 1.9; subsequent build channels are a different kind of story from the early standalone release names. The [version comparison](../amxx-version-comparison/) tests those labels against specific compiler builds so that the history does not turn into a deployment recommendation based on minor numbers alone. [Maintainer and GitHub announcement][amxx-news]; [2018 developer announcement][roundup].

Separate projects also kept working on the lower stack. [ReHLDS][rehlds] is an engine project. [Metamod-r][metar] describes itself as based on Will Day's Metamod with work from Jussi Kivilinna's Metamod-P. [ReGameDLL_CS][regame] is the game library side for Counter-Strike and Condition Zero. Those are changes on different sides of the diagram. A modern deployment might combine those pieces with AMXX, and an extension can depend on only some of them. None should be put on the one line between Admin Mod and AMX Mod X simply because it appears beside them in a server pack.

## 10. Follow one feature through three layers

First look at the preserved Admin Mod base script. It uses `plugin_init` to register plugin information and uses `plugin_registercmd` to bind a command, callback and permission. For example, the map-list command has a specific access constant. That is a host-level contract visible right in the script. Now open `glow.sma` in the October 2002 AMX ZIP. [Admin Mod base script, initialization][admin-init]. In its initialization callback, it registers a console command. Another callback then reads arguments, obtains the players to process, and asks the host to set a visual effect. The code only needs the include from that package to express this policy. It does not open the GameDLL, discover entity factories or install its own native hook. Those are properties of the environment the script is running in. This is the arrangement that made a small community script different from a full native mod. [AMX Mod 0.3 example source][amx03].

Follow the same intention today, without copying that script's signatures. In AMXX a plugin can still use `plugin_init` and `register_srvcmd`, but today's `get_players` declaration has the output array and count before optional filtering arguments. In the 0.3 example the filter came first. Modern code can set the effect through a documented native such as `set_user_rendering` in Fun, rather than expecting the old `user_glow` in the core. Even the concept of stopping command handling is recognizable, although the exact contract must come from the target host. [Pinned modern include][amxx-inc]; [modern Fun rendering API][fun-render].

This difference gives a more useful working definition of “legacy” than the year on the filename. A plugin that uses a modern compiler but still assumes an old signature is a legacy porting job. A 2002 source file that has been deliberately ported, compiled against the declared SDK and tested on the target server is not risky merely because of its origin. With old binaries, one cannot decide that from an author name or command name. Read the expected native and callback contract and identify the layer that supplies it.

Now compare it with a native Metamod plugin. There is no Small script to load at all if the author implements the policy directly in the native library. Metamod still manages the native boundary. Conversely, if the policy is in a Pawn plugin, Metamod still sees the **host** at that boundary, not the individual scripts. You can debug neither setup well by asking only “which AMX is it?” Ask where the input goes, which component invokes the callback, and which binary supplies the native. The [GoldSrc server layers guide](../goldsrc-server-plugin-layers/) covers that lookup for present-day systems.

## How to verify the historical trail yourself

Start with records close to the event, then read the retrospectives. This order matters. If you start from a modern About page, it is easy to look for only the lines that confirm its explanation. If you start with the actual contents of an archive, the file names, dependencies and API change lists constrain which interpretations are possible.

1. **Check the earliest Admin Mod package entry.** Open the [0.72 directory][admin-072] and find the 15 March 2000 tarball entry. If you inspect the tarball, compare `cstrike/liblist.gam` with `cstrike/admin.ini` without executing the libraries. Compare it with the [0.73 entry][admin-073] and the later mSQL file in [OldFiles][admin-files]. Then read the [team credits][admin-team] and [German history][admin-history] to see which parts of those accounts the archive can corroborate.
2. **Check Metamod's link to Admin Mod from the loader side.** Search the [original changelog][meta-log] for the 30 March 2001 section, then read the earlier February/March releases without using a Git import date as a release date. Read the [About document][meta-about] for the author's proposed generalization. The loader notes and Admin Mod's [own overview][admin-overview] describe the same relationship from opposite sides.
3. **Inspect AMX Mod 0.3 without running it.** The [ZIP][amx03] inspected for this article has SHA-256 `667a0ff990c6d3e14af2206b1da896f0be0f6aba36885437433a12bf705654ea`. Read `addons/amx/amxmod.txt`, `addons/amx/examples/include/amxmod.inc`, and the examples and plugin inventory. The digest identifies these bytes; it is not an authenticity certificate or a reason to run an obsolete executable. The two README paragraphs about shared scripting and different structure are the shortest way to check the article's core distinction.
4. **Read both sides of the fork.** Compare the [March 2004 announcement][amxx01], the [initial-import record in the project changelog][amxx-log], the [AMX Mod team's later retrospective][amx-about], and the original branch's [0.9.9 release entry][amx-log]. A real fork is clear. The exact starting revision is not; the public August 0.9.9 release date is why the distinction matters.
5. **Compare the practical meanings of “compatible.”** Put the [FAQ][amxx-faq] and the [1.76 compatibility layer][compat] beside the [November 2004 release discussion][amxx100]. A target release saying it accepts some old programs makes a narrower historical claim than a user today saying all old mods are the same thing.

Three pieces would materially improve this reconstruction if they turn up: a contemporary release announcement or an identifiable pre-0.72 Admin Mod distribution, an attributable pre-0.3 AMX Mod artifact, and a source snapshot that identifies the exact base of the AMXX fork. An older filename alone would not be enough. An unchanged archive with readable docs, contemporary announcement and provenance could move one of those dates from plausible to documented.

**The answer to the original question:** Admin Mod is first among those three named scripting systems in the surviving record, but we can verify its public archive only back to 0.72 on 15 March 2000 here. Some of its native loading work led to Metamod. OLO then built a distinct AMX Mod on that shared loader. In 2004 AMX Mod X forked AMX Mod; meanwhile Admin Mod and AMX Mod did not vanish. That is why today's AMXX code still carries OLO's credit, why a separate Metamod sits underneath it, and why all three could speak a related scripting language without having interchangeable plugins.

[hl]: https://store.steampowered.com/app/70/HalfLife/
[hl-exports]: https://github.com/ValveSoftware/halflife/blob/master/dlls/hl.def
[hl-game]: https://github.com/ValveSoftware/halflife/blob/master/dlls/cbase.cpp
[hl-entities]: https://github.com/ValveSoftware/halflife/blob/master/dlls/util.h
[admin-files]: https://sourceforge.net/projects/halflifeadmin/files/OldFiles/
[admin-072]: https://sourceforge.net/projects/halflifeadmin/files/halflifeadmin/0.72/
[admin-073]: https://sourceforge.net/projects/halflifeadmin/files/halflifeadmin/0.73/
[admin-history]: https://www.forum.adminmod.de/doku/adminmod-handbuch.pdf#page=22
[admin-team]: https://halflifeadmin.sourceforge.net/index.php?go=team
[admin-credits]: https://halflifeadmin.sourceforge.net/index.php?go=credits
[admin-overview]: https://halflifeadmin.sourceforge.net/index.php?go=overview
[admin-scripts]: https://halflifeadmin.sourceforge.net/ascript/complete.html
[admin-script-credit]: https://github.com/APGRoboCop/halflifeadmin/blob/f5820f5a8d882605e98ad1c193460d49ae0b56ea/S-line/scripting/examples/plugin_base.sma
[admin-init]: https://github.com/APGRoboCop/halflifeadmin/blob/f5820f5a8d882605e98ad1c193460d49ae0b56ea/S-line/scripting/examples/plugin_base.sma#L828-L843
[admin-259]: https://sourceforge.net/p/halflifeadmin/news/2004/01/admin-mod-version-25059-released/
[admin-releases]: https://sourceforge.net/projects/halflifeadmin/files/halflifeadmin/
[meta-about]: https://metamod-p.sourceforge.net/doc/html/about.html
[meta-log]: https://github.com/alliedmodders/metamod-hl1/blob/master/doc/Changelog
[parallel-forum]: https://forums.alliedmods.net/archive/index.php/t-9523.html
[small-rename]: https://www.compuphase.com/small.htm
[pawn-main]: https://compuphase.com/pawn/pawn.htm
[pawn-doc]: https://compuphase.com/pawn/pawnfeatures.htm
[amx-log]: https://wiki.alliedmods.net/AMX_Mod_Changelog
[amx03]: https://www.amxmodx.org/downloads/amx-0.3.zip
[amx-files]: https://www.amxmod.net/amx-files-main-amx-versions.php
[amx-about]: https://amxmod.net/amx-about.php
[amx-retro]: https://www.amxmod.net/forum/showthread.php?tid=1095
[amx-revival]: https://www.amxmod.net/amx-news.php
[amxx01]: https://www.amxmodx.org/index.php?page=25
[amxx016]: https://www.amxmodx.org/index.php?page=22
[amxx-preview]: https://www.amxmodx.org/index.php?page=15
[amxx100]: https://forums.alliedmods.net/archive/index.php/t-7635.html
[amxx160]: https://forums.alliedmods.net/archive/index.php/t-18308.html
[amxx176]: https://www.amxmodx.org/index.php?page=4
[amxx18]: https://www.amxmodx.org/index.php?page=2
[amxx-log]: https://amxmodx.org/doc/source/appendix/changelog.htm
[amxx-faq]: https://www.amxmodx.org/doc/source/appendix/faq.htm
[amxx-chart]: https://www.amxmodx.org/chart.htm
[amxx-sdk]: https://www.amxmodx.org/doc/source/module_writing/intro.htm
[amxx-about]: https://www.amxmodx.org/about.php
[amxx-inc]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmodx.inc
[fun-render]: https://hlds-run.github.io/docs/reference/amxx/fun/set_user_rendering/
[ham]: https://www.amxmodx.org/api/hamsandwich
[amxx-news]: https://www.amxmodx.org/index-real.php
[amxx-files]: https://sourceforge.net/projects/amxmodx/files/OldFiles/
[amxx-sf]: https://sourceforge.net/p/amxmodx/news/
[compat]: https://wiki.alliedmods.net/AMX_Mod_Compatibility_Layer_(AMX_Mod_X)
[roundup]: https://forums.alliedmods.net/showthread.php?t=310564
[sourcemod]: https://www.sourcemod.net/about.php
[rehlds]: https://github.com/rehlds/ReHLDS
[metar]: https://github.com/rehlds/Metamod-R
[regame]: https://github.com/rehlds/ReGameDLL_CS
