---
title: Stop stale threaded SQL writes from overwriting newer snapshots
description: Reproduce a late AMX Mod X stats write in SQLite and guard the update with a revision checked by the database.
---

A GoldSrc plugin saves a **full stats snapshot**, such as a persistent profile's latest round total. The database already has revision 2 when a retry of revision 1 arrives. If that retry runs an unconditional `UPDATE`, it silently restores the earlier total.

Put the revision check in the same statement that writes the snapshot. This guide targets one existing row per persistent profile and one authority assigning increasing revisions per profile. It does **not** solve delta accounting, player-slot reuse, or conflicts between servers issuing their own revisions.

## Reproduce the stale write without a game server

The harness below runs two DB files in a temporary directory. Each write opens a new connection and commits before returning. It deliberately sends revision 2, then revision 1, then replays revision 2. That models delayed delivery or retries without assuming that AMX Mod X's own SQLite worker reorders its queue.

```python title="check_snapshot_writes.py"
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

SCHEMA = """
CREATE TABLE snapshots (
    profile_key INTEGER PRIMARY KEY,
    revision INTEGER NOT NULL,
    total INTEGER NOT NULL
);
INSERT INTO snapshots VALUES (7, 0, 0);
"""

UPDATE = "UPDATE snapshots SET revision=?, total=? WHERE profile_key=?"

def run_case(db, guarded):
    with closing(sqlite3.connect(db)) as connection, connection:
        connection.executescript(SCHEMA)

    statement = UPDATE + (" AND revision < ?" if guarded else "")
    print("guarded" if guarded else "unguarded")
    observed = []
    for revision, total in [(2, 20), (1, 10), (2, 20), (3, 30)]:
        parameters = (revision, total, 7)
        if guarded:
            parameters += (revision,)
        with closing(sqlite3.connect(db)) as connection, connection:
            rows = connection.execute(statement, parameters).rowcount
            current = connection.execute(
                "SELECT revision, total FROM snapshots WHERE profile_key=?", (7,)
            ).fetchone()
        observed.append((rows, current))
        print(f"  send r{revision} / total {total}: rows={rows}; stored={current}")

    return observed

print("SQLite", sqlite3.sqlite_version)
with TemporaryDirectory() as work:
    unguarded = run_case(Path(work) / "unguarded.sq3", False)
    guarded = run_case(Path(work) / "guarded.sq3", True)
    assert unguarded[1] == (1, (1, 10))
    assert guarded == [(1, (2, 20)), (0, (2, 20)), (0, (2, 20)), (1, (3, 30))]
print("Checks passed")
```

Run `python3 check_snapshot_writes.py`. Check the **stored row**, not just whether the request succeeded:

![Actual SQLite output compares unguarded and guarded writes: late r1 lowers the unguarded row to revision 1, while the guarded row stays at revision 2; duplicate r2 updates zero rows.](../../../assets/amxx-threaded-snapshot-revisions.webp)

*The output of this exact harness, shown in a log viewer. It verifies database behavior offline, not timing or callback delivery on an HLDS server. The same eight outcomes were independently checked against [SQLite 3.24.0 bundled in AMX Mod X 1.10.0.5490](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/third_party/sqlite/sqlite3.h).*

A separate `SELECT` in your plugin followed by a later unconditional `UPDATE` is not equivalent: another writer can change the row between those two statements. With the predicate in the update, SQLite tests the stored revision when it processes the write.

## Use the guarded statement in an AMX Mod X plugin

On a **test** server, create a fresh database named `snapshots_demo.sq3` under the default `addons/amxmodx/data/sqlite3/`. Execute the harness's `SCHEMA` SQL in it, without the Python quotes. This creates a known row with profile key 7. The test plugin intentionally doesn't run migrations or insert unknown profiles as part of the save path.

```pawn title="snapshot_guard.sma"
#include <amxmodx>
#include <sqlx>

enum _:SnapshotContext
{
    SnapshotProfile,
    SnapshotRevision
}

new Handle:g_Tuple = Empty_Handle;

public stock const PluginName[] = "Snapshot guard probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-guard-threaded-sql-snapshot-writes/";
public stock const PluginDescription[] = "Write snapshots with a revision guard in a threaded SQLite query.";

public plugin_init()
{

    if (!SQL_SetAffinity("sqlite"))
    {
        set_fail_state("The SQLite module is required");
        return;
    }

    g_Tuple = SQL_MakeDbTuple("", "", "", "snapshots_demo");
    register_srvcmd("amxx_snapshot_probe", "run_snapshot_probe");
}

public run_snapshot_probe()
{
    queue_snapshot(7, 2, 20);
    queue_snapshot(7, 1, 10);
    queue_snapshot(7, 2, 20);
}

stock queue_snapshot(profileKey, revision, total)
{
    new statement[192], context[SnapshotContext];
    context[SnapshotProfile] = profileKey;
    context[SnapshotRevision] = revision;

    formatex(statement, charsmax(statement),
        "UPDATE snapshots SET revision=%d, total=%d WHERE profile_key=%d AND revision<%d",
        revision, total, profileKey, revision);

    SQL_ThreadQuery(g_Tuple, "snapshot_saved", statement, context, sizeof context);
}

public snapshot_saved(failstate, Handle:query, error[], errnum,
    data[], size, Float:queuetime)
{
    if (failstate != TQUERY_SUCCESS)
    {
        log_amx("Snapshot write failed: state=%d code=%d error=%s", failstate, errnum, error);
        return;
    }

    server_print("[snapshot] profile=%d revision=%d updated=%d",
        data[SnapshotProfile], data[SnapshotRevision], SQL_AffectedRows(query));
}

public plugin_end()
{
    if (g_Tuple != Empty_Handle)
        SQL_FreeHandle(g_Tuple);
}
```

The example was compiled with AMX Mod X 1.10.0.5490. Install it following [the first-plugin tutorial](../../tutorials/amxx-first-plugin/), then run `amxx_snapshot_probe` once from the server console. On a freshly seeded database, the first revision 2 should affect one row; revision 1 and the duplicate revision 2 should affect zero. To confirm the stored result, read `SELECT revision, total FROM snapshots WHERE profile_key=7;` on the test database. You should get `2|20` with the default SQLite CLI separator. A second command run against that same database should produce only zero-row updates.

The payload and revision belong together; capture both at the time you take the snapshot. Here the SQL text substitutes only Pawn integers. If you expand it to accept strings, don't reuse this numeric formatting as a general SQL builder.

[`SQL_ThreadQuery`](../../reference/amxx/sqlx/SQL_ThreadQuery/) carries the identifying values to the callback. That callback checks failure first, then reads [`SQL_AffectedRows`](../../reference/amxx/sqlx/SQL_AffectedRows/) while its borrowed query handle is valid. It does not free the callback handle. The pinned [SQLite driver records `sqlite3_changes`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/sqlite/sqlitepp/SqliteQuery.cpp#L83-L105), and the [SQLite API](https://www.sqlite.org/c3ref/changes.html) defines that count for the completed statement.

## Decide what a zero-row result means

A successful query that changed zero rows did **not** commit this proposed snapshot. It can mean the snapshot was stale, the same revision was replayed, **or the key was missing**. In the seeded test the last case is excluded. In production, provision rows before saving, or design a guarded upsert; never report “duplicate” solely because the count is zero.

Keep revisions increasing for a given profile even across plugin reloads, map changes and process restarts. A local counter initialized to zero on every launch will cause fresh saves to be skipped once the database holds higher revisions. A single writer can load the last revision before issuing new snapshots, provided older queued writes cannot use the same range; across multiple writers, use a shared authority or a separate concurrency design. Do not retry an old payload under a new revision. For non-idempotent operations like adding one win, use an operation ID and duplicate protection rather than replacing a complete snapshot.
