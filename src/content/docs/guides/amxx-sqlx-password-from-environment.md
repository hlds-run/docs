---
title: Keep a database password out of the plugin
description: Pass a MySQL credential from the server process environment instead of embedding it in Pawn, ConVars, or plugin configuration.
---

[Course](../../tutorials/amxx-scripting-course/) · Previous: [Store a round counter in SQLite](../amxx-sqlite-round-counter-crud/).

**Skip this chapter if SQLite meets your needs.** The previous plugin has no database password. This optional deployment exercise validates a credential for a shared MySQL installation; it does not convert the SQLite SQL or connect to a DB. Install AMX Mod X 1.10.0.5490, its MySQL module, and [EnvironmentVariables 0.0.2](../../guides/amxx-read-server-environment/) with its include.

```mermaid
flowchart LR
    A["Secret store or restricted service configuration"] --> B["Game server process environment"]
    B --> C["Plugin reads one variable at startup"]
    C --> D["SQLX keeps connection settings"]
    C -->|Missing or outside policy| E["Fail without printing the value"]
```

If you use **Open in Playground**, **EnvironmentVariables** is already selected in the API include library for compilation. Playground does not run the plugin or receive your server password.

## Give only the game server process the value

Configure `HLDS_COURSE_DB_PASSWORD` through your service manager or orchestrator's secret injection, then restart the **server process**, not just the map. A variable set in a different terminal does not change an already running process. Use a least-privilege database account. If an operator uses a restricted secret file under the service manager instead, it is still a file and must be protected; the point is to keep credentials out of the plugin source, AMXX configs, ConVars, command-line arguments, logs and shell history.

~~~pawn playground title="course_mysql_env.sma" include-packages="environmentvariables@0.0.2"
#include <amxmodx>
#include <sqlx>
#include <EnvironmentVariables>

public stock const PluginName[] = "Course SQLX environment check";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-sqlx-password-from-environment/";
public stock const PluginDescription[] = "Pass an environment-provided password to a threaded MySQL connection.";

public plugin_init()
{

    new password[128];
    new copied = GetEnvironmentVariable("HLDS_COURSE_DB_PASSWORD", password, charsmax(password));
    if (copied < 1 || copied > 96)
    {
        arrayset(password, 0, sizeof(password));
        set_fail_state("Configure HLDS_COURSE_DB_PASSWORD for the server process.");
    }

    // This example accepts only generated printable ASCII passwords up to 96 bytes.
    for (new i = 0; i < copied; i++)
    {
        if (password[i] < 33 || password[i] > 126)
        {
            arrayset(password, 0, sizeof(password));
            set_fail_state("HLDS_COURSE_DB_PASSWORD does not match the course input policy.");
        }
    }

    if (!SQL_SetAffinity("mysql"))
    {
        arrayset(password, 0, sizeof(password));
        set_fail_state("Load the MySQL AMX Mod X module first.");
    }

    new Handle:tuple = SQL_MakeDbTuple("127.0.0.1", "rounds_app", password, "rounds", 5);
    arrayset(password, 0, sizeof(password));
    // A real plugin would keep the tuple for authenticated queries and free it on unload.
    SQL_FreeHandle(tuple);
    server_print("[course] MySQL tuple configured. No connection attempted.");
}
~~~

[`GetEnvironmentVariable`](../../reference/environmentvariables/EnvironmentVariables/GetEnvironmentVariable/) returns the number of cells copied in this module version. Missing and empty both produce zero; this lesson fails closed on either. The example uses a 128-cell buffer and only allows 1–96 printable ASCII bytes, leaving headroom below the copy limit: never accept a result just because it is nonempty or truncate it into a new password. The complete example clears its local Pawn buffer after building the tuple; SQLX retains the connection information until the tuple is freed. Clearing the buffer does not erase the process environment or other copies.

Verify on a private server: with the variable unset the plugin fails without showing a value. With an acceptable operator-injected value, the console reports that the tuple was configured. It does **not** prove that the database exists, that authentication works, or that a query succeeded.

**Common mistake:** The process environment is a delivery mechanism, not a vault. Admins, sufficiently privileged processes, and tooling that exposes environment or crash data may be able to read it. Keep secrets restricted and rotate them if exposed. Never use a player command to dump or change password variables.

Return to the [course](../../tutorials/amxx-scripting-course/) to choose the next topic.
