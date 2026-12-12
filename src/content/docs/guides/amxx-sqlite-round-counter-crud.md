---
title: Store a round counter in SQLite
description: Learn create, read, update, and delete with a local relational database and a threaded SQLX counter.
---

[Course](../../tutorials/amxx-scripting-course/) · Previous practice: [Exchange a round count over a UDP socket](../../tutorials/amxx-course-rounds-udp/).

The file lesson stored one integer. Now give the same value a **row key** in a local relational database. SQLite stores tables in a file used by the AMX Mod X module itself. You do not need MySQL, a remote service, a listening database port, or a database password. You still gain typed columns, uniqueness constraints, indexes, joins and transactions. This demo needs one table; a production design might give each map a separate row and link it to a map catalog rather than inventing a filename per map.

Use a private CS 1.6 server, AMX Mod X 1.10.0.5490 and the **SQLite** AMX Mod X module. Check it in `amxx modules`. Stop the UDP and HTTP fixtures; this example needs neither.

```mermaid
sequenceDiagram
    accTitle: SQLite startup and writes are acknowledged separately
    participant Game as Pawn plugin
    participant SQL as SQLite worker
    Game->>Game: Bind SQLX to SQLite
    Game->>SQL: Create the table if missing
    SQL-->>Game: Successful completion
    Game->>SQL: Read row 1
    SQL-->>Game: Read completes successfully
    Game->>Game: Mark ready and accept round events
    Game->>SQL: Save one snapshot
    Game->>Game: Keep counting, with only one write pending
    SQL-->>Game: Save completes
    alt Success
        Game->>Game: Acknowledge only that snapshot
    else Failure
        Game->>Game: Log failure, keep the old confirmed count
    end
```

If your plugin only loads one preference or record by a known key, [nVault](../../concepts/amxx-nvault-key-value/) may be simpler. Use SQLite when you need table constraints, filters, or relationships.

## Keep the observed and saved counts separate

~~~pawn playground title="course_rounds_sqlite.sma"
#include <amxmodx>
#include <sqlx>

const MAX_ROUNDS = 9999;
new Handle:g_database = Empty_Handle;
new g_rounds, g_saved, g_writing;
new bool:g_ready;
new bool:g_pending;

public stock const PluginName[] = "Course round counter: SQLite";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-sqlite-round-counter-crud/";
public stock const PluginDescription[] = "Create, query, update, and delete a round counter asynchronously.";

public plugin_init()
{
    register_srvcmd("course_rounds", "ShowRounds");
    register_logevent("RoundStarted", 2, "0=World triggered", "1=Round_Start");

    if (!SQL_SetAffinity("sqlite"))
        set_fail_state("Load the SQLite AMX Mod X module first.");

    g_database = SQL_MakeDbTuple("", "", "", "hlds_course_rounds");
    SQL_ThreadQuery(g_database, "TableReady",
        "CREATE TABLE IF NOT EXISTS rounds (id INTEGER PRIMARY KEY, total INTEGER NOT NULL)");
}

public TableReady(failState, Handle:query, error[], errorCode, data[], dataSize, Float:queueTime)
{
    if (QueryWorked(failState, errorCode))
        SQL_ThreadQuery(g_database, "CountLoaded", "SELECT total FROM rounds WHERE id = 1");
}

public CountLoaded(failState, Handle:query, error[], errorCode, data[], dataSize, Float:queueTime)
{
    if (!QueryWorked(failState, errorCode))
        return;

    g_rounds = SQL_NumResults(query) ? clamp(SQL_ReadResult(query, 0), 0, MAX_ROUNDS) : 0;
    g_saved = g_rounds;
    g_ready = true;
    server_print("[course] SQLite ready: %d.", g_rounds);
}

public RoundStarted()
{
    if (!g_ready || g_rounds >= MAX_ROUNDS)
        return;

    g_rounds++;
    SaveIfNeeded();
}

public ShowRounds()
{
    if (g_ready)
        server_print("[course] Rounds observed: %d. SQLite confirmed: %d.", g_rounds, g_saved);
    else
        server_print("[course] SQLite is not ready.");
    return PLUGIN_HANDLED;
}

stock SaveIfNeeded()
{
    if (g_pending || g_rounds == g_saved)
        return;

    new sql[96];
    g_writing = g_rounds;
    formatex(sql, charsmax(sql), "INSERT OR REPLACE INTO rounds (id, total) VALUES (1, %d)", g_writing);
    g_pending = true;
    SQL_ThreadQuery(g_database, "CountSaved", sql);
}

public CountSaved(failState, Handle:query, error[], errorCode, data[], dataSize, Float:queueTime)
{
    g_pending = false;
    if (!QueryWorked(failState, errorCode))
        return;
    g_saved = g_writing;
    SaveIfNeeded();
}

stock bool:QueryWorked(failState, errorCode)
{
    if (failState == TQUERY_SUCCESS)
        return true;
    log_amx("[course] SQLite query failed (state %d, code %d).", failState, errorCode);
    return false;
}

public plugin_end()
{
    if (g_database != Empty_Handle)
        SQL_FreeHandle(g_database);
}
~~~

[Bind the plugin once](../../reference/amxx/sqlx/SQL_SetAffinity/) before creating a tuple. [`SQL_MakeDbTuple`](../../reference/amxx/sqlx/SQL_MakeDbTuple/) stores connection settings; it does not open a connection. [`SQL_ThreadQuery`](../../reference/amxx/sqlx/SQL_ThreadQuery/) runs off the game thread and reports success in the callback. The callback query handle is borrowed: read it there and do not free it. The plugin owns the tuple and frees it when unloaded.

The demo reads row 1 at startup and replaces that row with a new snapshot when saving. The game-side count advances immediately, but the saved count changes only on a successful callback. The next write waits for the current one and saves the newest observed number. Rounds before initialization completes and writes still pending when the test ends are not promised durable. Wait for the values to agree before changing maps. This is one plugin with one writer, not a multi-server counter.

1. Load only this version. Wait for `SQLite ready`, then run `course_rounds` in the server console.
2. Start a normal round and run the command again. Once the callback succeeds, observed and confirmed counts agree.
3. Change maps and wait for `SQLite ready` again. The confirmed total should reload from the SQLite file. The stock driver's database path is `<AMXX data directory>/sqlite3/hlds_course_rounds.sq3`.

## Practice CRUD on a separate row

Use the `sqlite3` CLI, if installed. Stop the test server and open the **dedicated lesson database** created above, or work on a copy. Do not run these commands against another application's database. Leave the plugin's row 1 alone.

~~~sql
-- Create a row: INSERT (CREATE TABLE above creates the schema, not a row).
INSERT INTO rounds (id, total) VALUES (2, 3);

-- Read: expect 2 | 3.
SELECT id, total FROM rounds WHERE id = 2;

-- Update: expect 2 | 4.
UPDATE rounds SET total = 4 WHERE id = 2;
SELECT id, total FROM rounds WHERE id = 2;

-- Delete: the final SELECT returns no row; row 1 is untouched.
DELETE FROM rounds WHERE id = 2;
SELECT id, total FROM rounds WHERE id = 2;
~~~

**Common mistake:** An `UPDATE` or `DELETE` without `WHERE` can affect every row. Use a fixed test key, inspect the row first, and never splice untrusted player text into SQL. The plugin formats only a bounded integer. For example, selecting several rows and using `ORDER BY total DESC` sorts counts directly in SQL instead of sorting a flat text file in Pawn.

You can end the course project here without any external database. To deploy against a shared MySQL database later, [read the password from the server environment](../amxx-sqlx-password-from-environment/). For a more advanced persistence failure, see [prevent stale SQL writes](../../guides/amxx-guard-threaded-sql-snapshot-writes/).
