---
title: Move a saved round counter from a file to SQLite
description: Import an existing AMX Mod X round count once, check it on a test server, and keep a rollback path.
---

Use this guide if you already have a saved count from the [file lesson](../../tutorials/amxx-course-rounds-file/) and want to switch to the [SQLite counter](../amxx-sqlite-round-counter-crud/) without resetting it. If you are starting from zero, skip the migration. If you only need to load a small value by a known key, [nVault](../../concepts/amxx-nvault-key-value/) may be a simpler storage choice.

This example imports the **total across all maps**. The old file has no history, so the migration cannot recover per-map or per-player counts.

## 1. Find the two files and stop the writer

1. On a private test server, run `course_rounds` and note the total. If the file counter logs a write error, resolve it first: the displayed total is in memory and may not match the saved value.
2. Stop the test server cleanly. Copy `course_rounds.txt` from the AMX Mod X data directory into a separate working directory. Keep the original unchanged.
3. Find the AMX Mod X SQLite database for the tuple name `hlds_course_rounds`. For the stock layout this is `addons/amxmodx/data/sqlite3/hlds_course_rounds.sq3`. With a custom data directory, use its `sqlite3` subdirectory. Do not copy just the main database file from a running server: use a [consistent SQLite backup](https://www.sqlite.org/backup.html), or shut down all writers first.

Import into a **new staging database**, not an existing live database. If you already ran the SQLite counter and it has a total, decide which value is authoritative. Do not blindly add two cumulative totals.

~~~mermaid
flowchart TD
    accTitle: Verify the imported total before switching plugins
    A["Copy the old counter with the server stopped"] --> B["Import into staging SQLite"]
    B --> C{"Does row 1 match the file?"}
    C -->|No| D["Keep the old plugin and investigate"]
    C -->|Yes| E["Switch to the SQLite plugin"]
    E --> F["Check the total after a new round and a restart"]
~~~

## 2. Import once, without replacing an existing row

Save this as `import_rounds.py`. Use Python 3 on the machine that has the copied text file. The script accepts the lesson's decimal values from 0 to 9999, refuses malformed input and a different existing total, and checks the result after reopening the database.

~~~python title="import_rounds.py"
import re
import sqlite3
import sys
from contextlib import closing
from pathlib import Path


def main():
    if len(sys.argv) != 3:
        raise SystemExit("Usage: python3 import_rounds.py SOURCE.txt STAGING.sq3")

    source, target = map(Path, sys.argv[1:])
    if source.resolve() == target.resolve():
        raise SystemExit("Source and destination must be different files.")

    value = source.read_bytes().strip()
    if not re.fullmatch(rb"[0-9]{1,4}", value):
        raise SystemExit("Source must contain one integer from 0 to 9999.")
    count = int(value)

    with closing(sqlite3.connect(target)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            "CREATE TABLE IF NOT EXISTS rounds "
            "(id INTEGER PRIMARY KEY, total INTEGER NOT NULL)"
        )
        row = db.execute("SELECT total FROM rounds WHERE id = 1").fetchone()
        if row is None:
            db.execute("INSERT INTO rounds (id, total) VALUES (1, ?)", (count,))
        elif row != (count,):
            raise SystemExit(f"Destination already contains {row[0]}; not overwritten.")

    with closing(sqlite3.connect(target)) as db:
        actual = db.execute("SELECT total FROM rounds WHERE id = 1").fetchone()
    if actual != (count,):
        raise SystemExit("Read-back did not match the source.")
    print(f"Verified round total: {count}")


if __name__ == "__main__":
    main()
~~~

~~~sh
python3 import_rounds.py course_rounds.txt hlds_course_rounds.sq3
~~~

If the source contained `42`, expect `Verified round total: 42`. Running the same import again leaves the row alone. If you change the input to `43` and retry against the same staging file, the script stops and keeps `42`. A missing or invalid source is an error, not a reason to seed zero.

## 3. Switch one plugin and verify the first new write

1. With the test server stopped, back up any previous SQLite database. Put the verified staging file in the correct SQLite directory. Set filesystem ownership and permissions so the server can write to the database **and its directory**.
2. Disable the file-counter entry and enable only the SQLite-counter entry. They intentionally share the same command and count the same round event. Start the server and wait for the SQLite plugin's ready message.
3. Run `course_rounds`. It should show the imported value for both the current and saved totals. If the imported value is below the demo limit of 9999, start one real round, wait for the SQLite write to succeed, and verify both totals increased by one. Restart the server and verify the count again. No HTTP or UDP fixture is needed.

If you imported a nonzero count and see zero, or the database does not open, stop before playing more rounds. Check the actual data directory, database name, SQLite module, write permissions, and plugin log. A second empty database in another directory can look like a successful startup.

Before the first new round, rolling back is just stopping the server and re-enabling the old file counter. **After the first new write**, that old file is stale: stop writes and explicitly reconcile the newer verified value before rolling back. Keep the original and the staged database until you have tested a restart.
