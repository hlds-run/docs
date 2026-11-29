#include <amxmodx>
#include <geoip>

public show_country(id)
{
    new ip[32], country[48];
    get_user_ip(id, ip, charsmax(ip), 1);
    geoip_country(ip, country, charsmax(country));
    client_print(id, print_chat, "%s", country);
}
