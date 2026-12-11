---
title: Drain a bounded work queue in AMX Mod X
description: Build a FIFO ring buffer in Pawn, limit jobs per timer tick, and choose what happens when producers outrun the server.
---

Use a FIFO queue when several callbacks can produce small jobs but you want to run those jobs later, in arrival order. For example, a map plugin can enqueue individual diagnostic checks and process a few on each timer tick instead of running the entire list from an admin command. Use it for work that does not need to finish before the producer returns.

A queue is not a worker thread. AMX Mod X runs [its task manager from the frame hook](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L1351-L1360), and [the task manager runs due callbacks](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CTask.cpp#L119-L132) on that thread. A count limit bounds the number of items dispatched per tick, not their execution time. Do not put blocking I/O in the consumer.

~~~mermaid
flowchart LR
    Event["Producer copies a job"] --> Room{"Queue has room?"}
    Room -->|No| Reject["Reject the new job"]
    Room -->|Yes| Tail["Append at tail"]
    Tail --> Timer["One timer while work is pending"]
    Timer --> Take["Snapshot batch size; pop from head"]
    Take --> Work["Run bounded work on the game thread"]
    Work -->|Pending jobs| Timer
~~~

## 1. Decide what to keep when the queue is full

Give the queue a fixed capacity. This recipe refuses the newest job, leaving previously accepted work in order. Propagate that failure back to the producer; silently discarding an administrative action gives a misleading success response. For work such as updating a preview, keeping only the latest item may be better. If updates for the same key are interchangeable, consider coalescing instead of preserving duplicates.

A ring buffer stores a head, a tail, and a count. Each advance wraps around at capacity. The count distinguishes an empty buffer from a full one when the two positions coincide. There is no need to move the other items after popping one.

## 2. Drain a snapshot of the pending count

Use a one-shot [`set_task_ex`](../../reference/amxx/amxmisc/set_task_ex/) to start the consumer. Do not schedule another drain while one is already scheduled or the consumer is running. On entry, record the smaller of the pending count and the budget. Pop each item **before** dispatching it. If dispatch calls code that enqueues a new item, that item appends at the tail and waits until a later batch. This avoids turning a single drain into an open-ended call chain.

The example uses a scalar job so ownership is visible: the queue contains the value itself. In a real plugin, copy the fields you need at enqueue time. A player index is not a persistent identity. If the work needs a particular connection, enqueue its session identity and [revalidate it during the drain](../amxx-player-session-state/) before applying a result. Cancel the timer and discard transient work when the plugin ends; do not keep queued entity or player references across a map change.

~~~pawn playground title="bounded_work_queue.sma"
#include <amxmodx>
#include <amxmisc>

const CAPACITY = 4;
const BATCH_LIMIT = 2;
const TASK_DRAIN = 2701;
const Float:DRAIN_DELAY = 0.1;

new g_Jobs[CAPACITY], g_Head, g_Tail, g_Pending;
new bool:g_Scheduled, bool:g_Draining;

public stock const PluginName[] = "Bounded work queue";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-drain-a-bounded-work-queue/";
public stock const PluginDescription[] = "Demonstrate FIFO, overflow, and an enqueue during dispatch.";

public plugin_init()
{
    register_srvcmd("queue_demo_full", "CommandQueueFull");
    register_srvcmd("queue_demo_short", "CommandQueueShort");
}

public plugin_end()
{
    remove_task(TASK_DRAIN);
    g_Head = g_Tail = g_Pending = 0;
    g_Scheduled = g_Draining = false;
}

public CommandQueueFull()
{
    if (g_Pending || g_Draining)
    {
        server_print("Try again after the current demo finishes.");
        return PLUGIN_HANDLED;
    }

    for (new id = 1; id <= 5; id++)
    {
        if (!TryEnqueue(id))
        {
            server_print("rejected: %d", id);
        }
    }
    return PLUGIN_HANDLED;
}

public CommandQueueShort()
{
    if (!g_Pending && !g_Draining)
    {
        TryEnqueue(1);
    }
    else
    {
        server_print("Try again after the current demo finishes.");
    }
    return PLUGIN_HANDLED;
}

bool:TryEnqueue(job)
{
    if (g_Pending == CAPACITY)
    {
        return false;
    }

    g_Jobs[g_Tail] = job;
    g_Tail = (g_Tail + 1) % CAPACITY;
    g_Pending++;
    ScheduleDrain();
    return true;
}

ScheduleDrain()
{
    if (!g_Pending || g_Scheduled || g_Draining)
    {
        return;
    }

    g_Scheduled = true;
    set_task_ex(DRAIN_DELAY, "DrainWorkQueue", TASK_DRAIN);
}

public DrainWorkQueue(taskId)
{
    if (taskId != TASK_DRAIN || g_Draining)
    {
        return;
    }

    g_Scheduled = false;
    g_Draining = true;

    new batch = min(g_Pending, BATCH_LIMIT);
    server_print("batch begin: %d", batch);
    for (new i; i < batch; i++)
    {
        new job = g_Jobs[g_Head];
        g_Head = (g_Head + 1) % CAPACITY;
        g_Pending--;
        RunJob(job);
    }

    g_Draining = false;
    ScheduleDrain();
}

RunJob(job)
{
    server_print("ran: %d", job);

    // Stand-in for a handler that requests more work.
    if (job == 1 && !TryEnqueue(6))
    {
        server_print("rejected follow-up: 6");
    }
}
~~~

## 3. Check both the order and the batch boundaries

Run `queue_demo_full` from the server console. Expect the following output, excluding any server log prefixes:

~~~text
rejected: 5
batch begin: 2
ran: 1
ran: 2
batch begin: 2
ran: 3
ran: 4
batch begin: 1
ran: 6
~~~

Then run `queue_demo_short`. Expect one batch of size 1 containing job 1, followed by another batch of size 1 containing job 6. The second test shows what a count budget alone would miss: although the first timer still had room under its limit, it did not consume work added during that dispatch. Run the full demo twice to check that emptying the queue and wrapping its indices do not affect FIFO order.

For production, choose capacity and budget after observing job duration, queue depth, oldest pending age, and rejects under load. A queue absorbs bursts; it cannot sustain a producer that consistently outruns the consumer. If a job goes to a genuinely asynchronous API, the queue can order **submission**, but completion order depends on that API and your coordination. If order matters to the application, use an explicit single in-flight operation or another documented completion policy.

## A different drain trigger: storage readiness in ChatAdditions

ChatAdditions' [CA Gag CSBans adapter](https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/3fbafda4780530a1ea846aa338de909d976d3d1d/cstrike/addons/amxmodx/scripting/ChatAdditions/Storage/CA_Storage_CSBans.sma#L123-L166) waits for storage initialization instead of a timer tick. It holds pending loads and saves in separate queues, then submits the loads and saves when storage is ready. Within each queue, the [`cellqueue.inc` stocks](https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/3fbafda4780530a1ea846aa338de909d976d3d1d/cstrike/addons/amxmodx/scripting/include/cellqueue.inc#L23-L49) append at the end and read and remove the first record. Two queues do not preserve one combined arrival order or establish database completion order. This guide uses a ring for a different requirement: steady, bounded work across later frames.

See [callbacks and deferred work](../../concepts/goldsrc-callbacks-and-deferred-work/) for the thread distinction, [bounding a synchronous forward](../amxx-bound-reentrant-forward/) for a design that *rejects* re-entry rather than deferring it, or [flushing round stats](../amxx-flush-round-stats/) when the actual workload is persistent SQL writes.
