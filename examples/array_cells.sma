#include <amxmodx>
#include <cellarray>

public plugin_init()
{
    new Array:items = ArrayCreate();
    ArrayPushCell(items, 42);
    new first = ArrayGetCell(items, 0);
    ArrayDestroy(items);
}
