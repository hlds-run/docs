---
title: Set up a lab for GoldSrc Metamod C++
description: Check the target server, identify the C++ toolchain, and fetch the exact headers before building a first native plugin.
sidebar:
  order: 6
---

In this course you will build a small C++ library and load it with GoldSrc Metamod. You do not need an IDE. Start with **a second, private server instance**, a text editor, a Linux terminal, Git, Make, and a C++ compiler. Keep your public server separate. The first example uses [AlliedModders Metamod 1.21.1-am](../../reference/metamod/), not Metamod:Source.

:::tip[Docker is optional]
A [Docker build container](https://docs.docker.com/learn/content/what-is-a-container/) can keep the compiler and build libraries separate from your host and make it easier to share the same setup. It does not change the required target: a 32-bit x86 GoldSrc server still needs a 32-bit x86 plugin. This lesson uses a Linux toolchain directly; you do not need to install Docker to continue.

For a real build-image example, see [hun1er’s Oracle Linux 7 C/C++ toolchain](https://github.com/hun1er/cxx-build-env#prebuilt-images) (`hun1er/oracle-7-cxx-build-env-gnu`). It pairs a modern GCC with glibc 2.17 for builds targeting older Linux hosts. Before deploying, check the finished plugin’s architecture and library requirements, and test it on a server that matches your target.
:::

## Know where to type each command

A **system shell** runs programs on Linux and sees files. The **server console** accepts game-server commands. First use the server console:

~~~text
version
meta version
meta list
~~~

Record the engine version and Metamod version. If the two commands beginning with `meta` do not work, do not start debugging C++ yet: check which server you started and whether it is running Metamod. Use [the loader troubleshooting guide](../../guides/metamod-plugin-wont-load/) for the checks.

In the Linux shell, run `file` on the actual **server executable**. Replace the sample path with yours; the startup shell script is not the executable:

~~~sh
file /path/to/your/server/hlds_linux
~~~

If the output includes `ELF 32-bit` and `Intel 80386`, the plugin must target 32-bit x86. This is still true on a 64-bit Linux host. For the Linux walkthrough below, use a host or VM with an x86 toolchain and 32-bit build libraries. If your server uses a different architecture, match its process architecture instead of copying the i386 flags blindly.

~~~mermaid
flowchart TD
  accTitle: Check the Metamod development lab
  A["Server console: identify engine and Metamod"] --> B["Linux shell: check the server executable"]
  B --> C["Get the matching toolchain and headers"]
  C --> D["Build a native plugin for that target"]
  D --> E["Load it only in the private lab"]
~~~

## Put the sources in two folders

Run this from a parent directory where you want to keep projects. This pairs the plugin stub with the Half-Life SDK mirror used for this lesson:

~~~sh
mkdir -p goldsrc-lab
cd goldsrc-lab
git clone https://github.com/alliedmodders/metamod-hl1.git
git -C metamod-hl1 checkout 18a10db686702e8ae9e0fcb5b5febf8881dc9c2d
git clone https://github.com/alliedmodders/hlsdk.git
git -C hlsdk checkout a0edb7792a96998d349325bebab8ea41ec5cb239
~~~

You should now have two sibling directories. In `metamod-hl1/stub_plugin`, open `meta_api.cpp`. In `hlsdk/engine`, find `eiface.h`. Seeing both files is your first check: the former is the plugin's entry point code, the latter supplies the engine and game callback types. The SDK folders are build inputs, not files to copy onto the running server.

## Check the compiler before building the stub

On the 32-bit x86 path, save this one-line program from the shell and compile it with the same architecture you'll use for the plugin. In a Linux distribution that splits out 32-bit compiler libraries, install that distribution's C++ multilib packages if the probe reports missing headers or libraries.

~~~sh
printf 'int main() { return 0; }\n' > toolchain-check.cpp
g++ -m32 toolchain-check.cpp -o toolchain-check
file toolchain-check
~~~

Your probe should now report the same ELF class and machine as the server. You do not need to deploy or run it. A compiler failure here is a toolchain issue, not a mistake in Metamod's callbacks.

Next, build and load the stub in [Your first Metamod plugin](../metamod-first-plugin/). If you're deciding between Pawn, an AMX Mod X module and a Metamod plugin, start with [Choose the native or scripting layer](../../concepts/metamod-sdk-and-module-choices/).
