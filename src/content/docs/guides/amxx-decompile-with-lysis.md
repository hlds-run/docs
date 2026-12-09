---
title: Inspect your own AMX Mod X build with Lysis
description: Decompile a small .amxx locally, compare output with and without debug symbols, and recognize what Lysis cannot recover.
---

Suppose you have two builds of your own GoldSrc plugin and want to see whether a callback, a constant, or a call survived compilation. Lysis can reconstruct Pawn-like text from an `.amxx`. It isn't an exact inverse of the compiler, and it doesn't prove what a server will do. In this guide, you will compare two builds of one small plugin without loading either into HLDS.

Only inspect artifacts you created or have permission to inspect. Use a disposable working directory, keep the input untouched, and prefer local tooling to upload services. Don't feed Lysis untrusted binaries or use this workflow to bypass protections. For the information available before decompilation, read [what is inside an AMX Mod X plugin file](../../concepts/amxx-plugin-file-format/).

## 1. Choose an implementation that actually opens .amxx

Lysis is a family of tools, not an AMX Mod X component. The following distinctions are based on the projects' repositories and histories checked in December 2026.

| Implementation | What the repository establishes |
| --- | --- |
| [BAILOPAN's original Lysis announcement](https://forums.alliedmods.net/showthread.php?t=170898) | BAILOPAN’s original experimental C# tool targeted SourceMod `.smx` files. For the `.amxx` example below, use a build with explicit AMX Mod X support. |
| [Peace-Maker's lysis-java](https://github.com/peace-maker/lysis-java) | The Java port has a dedicated [AMX Mod X file reader](https://github.com/peace-maker/lysis-java/blob/b8ba93c10b93f33c69012244bdf8485a62170448/src/main/java/lysis/amxmodx/AMXModXFile.java) and is the version tested here. Its checked default-branch tip was from June 2023, and [GitHub lists no releases](https://github.com/peace-maker/lysis-java/releases). Pin a known commit instead of assuming it is actively maintained. |
| [UnrealKaraulov's fork](https://github.com/UnrealKaraulov/lysis-java) and [Giferns' downstream fork](https://github.com/Giferns/lysis-java-karaulov) | The former was archived in September 2023. GitHub lists the latter as its fork, not a new AMXX upstream. Neither was used to generate the output below. |
| [krotter0/lysis-java-ma](https://github.com/krotter0/lysis-java-ma) | A later commit adds [Metal Arms support](https://github.com/krotter0/lysis-java-ma/commit/f6d035eafab26c5f6408a7933c7cfd6e85a27604) for that game's own format. It's not evidence of newer GoldSrc AMXX support. |

An `.smx`-only tool, for example [Peace-Maker's separate TypeScript disassembler](https://github.com/peace-maker/sourcepawn-disassembler-js), isn't a substitute for an `.amxx` parser. Don't rename the artifact to suit the tool.

## 2. Make two builds from one source

Save this original sample in your AMX Mod X scripting directory. It only registers a server command and prints a bounded integer, but there is no need to run it.

~~~pawn title="lysis_probe.sma"
#include <amxmodx>

#define BONUS_LIMIT 5

public stock const PluginName[] = "Lysis proof";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-decompile-with-lysis/";
public stock const PluginDescription[] = "Print a bounded command argument for a local decompilation exercise.";

public plugin_init()
{
    register_srvcmd("lysis_probe", "command_lysis_probe");
}

public command_lysis_probe()
{
    new inputText[8];
    read_argv(1, inputText, charsmax(inputText));
    new requestedBonus = str_to_num(inputText);

    // Keep this demonstration bounded before logging.
    if (requestedBonus > BONUS_LIMIT)
    {
        requestedBonus = BONUS_LIMIT;
    }

    server_print("[lysis probe] bonus %d", requestedBonus);
    return PLUGIN_HANDLED;
}
~~~

Use the same compiler and includes for both builds. With AMX Mod X 1.10.0.5490, these options change whether symbolic debug information is included; both retain checks. See [the pinned compiler options](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L1112-L1125).

~~~sh
./amxxpc lysis_probe.sma -d1 -olysis-d1.amxx
./amxxpc lysis_probe.sma -d2 -olysis-d2.amxx
~~~

## 3. Run the pinned Java port locally

The port's [build file](https://github.com/peace-maker/lysis-java/blob/b8ba93c10b93f33c69012244bdf8485a62170448/build.gradle) declares Guava 26.0-jre and an older Gradle repository. This Linux shell recipe compiles the source in a separate directory with Eclipse's Java compiler and the Maven Central artifacts. It was checked with Java 21. Put the two `.amxx` files in this new working directory first. These commands run the Java decompiler, **not** the Pawn plugin.

~~~sh
revision=b8ba93c10b93f33c69012244bdf8485a62170448
curl -fsSLo lysis-source.tar.gz "https://codeload.github.com/peace-maker/lysis-java/tar.gz/$revision"
tar -xzf lysis-source.tar.gz

central=https://repo.maven.apache.org/maven2
curl -fsSLo ecj.jar "$central/org/eclipse/jdt/ecj/3.39.0/ecj-3.39.0.jar"
curl -fsSLo guava.jar "$central/com/google/guava/guava/26.0-jre/guava-26.0-jre.jar"

mkdir -p classes
find "lysis-java-$revision/src/main/java" -name '*.java' > java-files.txt
java -jar ecj.jar -nowarn -1.8 -cp guava.jar -d classes @java-files.txt

java -cp classes:guava.jar lysis.Lysis lysis-d1.amxx > lysis-d1.txt 2> lysis-d1.log
java -cp classes:guava.jar lysis.Lysis lysis-d2.amxx > lysis-d2.txt 2> lysis-d2.log
~~~

Check both the output and diagnostics. The [CLI walks the file's functions](https://github.com/peace-maker/lysis-java/blob/b8ba93c10b93f33c69012244bdf8485a62170448/src/main/java/lysis/Lysis.java); a readable callback isn't proof the entire file was reconstructed. If a target is unsupported, stop and verify tool and compiler compatibility. For a lower-level comparison on another artifact you built yourself, [read the Pawn VM opcodes](../amxx-read-pawn-vm-opcodes/).

## 4. Separate recovered behavior from reconstructed source

![Actual Lysis callback excerpts side by side: the build without symbols shows var1 and var2, while the build with symbols shows inputText and requestedBonus. Both show the upper bound of 5.](../../../assets/amxx-lysis-compare-debug-builds.webp)

*Earlier output captured with the same Lysis commit and AMXX 1.10.0.5490. Each pane shows only the command callback; the move to public metadata declarations does not change that callback. Neither plugin was run.*

- **Useful evidence:** both outputs show a check against `5` and the call that prints the bonus. The public callback name is visible in both outputs.
- **Information loss:** the non-symbolic build shows `var1` and `var2`; the symbolic build retains `inputText[8]` and `requestedBonus` in this example. Neither recovers the source comment, the name `BONUS_LIMIT`, or the original include layout. The [compiler directives guide](../../concepts/amxx-pawn-compiler-directives/) explains why the preprocessor leaves only the substituted value here.
- **Potential errors in reconstruction:** the complete output invents declarations and presents extra or differently typed arguments for startup native calls compared with this source. In the test, adding `#include <amxmodx>` to the `-d2` output and trying to compile it produced duplicate-symbol and argument-type errors. Read it as an inspection aid, not a replacement `.sma`.

If you need to maintain a plugin later, keep the source, includes, compiler version, and build command with the artifact. Debug symbols can preserve some names, but they cannot substitute for your source repository.
