---
title: Return a REST POST result to the right AMX Mod X player
description: Send sample JSON with Easy HTTP, read the echoed body, and deliver it only to the original connection.
---

Use a private test server with [AMX Mod X 1.10.0.5490](../../reference/amxx/) and [Easy HTTP 1.5.0](https://github.com/Next21Team/AmxxEasyHttp/releases/tag/1.5.0). Type `/postdemo` in chat to send a JSON POST to [JSONPlaceholder's fake posts endpoint](https://jsonplaceholder.typicode.com/guide/). It simulates creating the post and returns it without persisting it in its example dataset.

The request sends a fixed fake API `userId: 1` and demo text. The engine's `userid` stays on the game server in the request's local context. No player name, account ID, IP address, or secret is added to the body. The service still sees an ordinary incoming HTTP request from the game server.

## Send sample data and read the reply

Save as `postdemo_player.sma` and [compile and load the plugin](../../tutorials/amxx-first-plugin/). The example allows one request in flight and never retries automatically.

~~~pawn
#include <amxmodx>
#include <easy_http>

public stock const PluginName[] = "REST POST session demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds.run/";
public stock const PluginDescription[] = "Returns a test REST response to the original connection.";

new bool:g_postPending;

public plugin_init()
{
    register_clcmd("say /postdemo", "post_demo");
}

public post_demo(id)
{
    new context[1];
    context[0] = get_user_userid(id);
    if (context[0] <= 0)
    {
        return PLUGIN_HANDLED;
    }

    if (g_postPending)
    {
        client_print(id, print_chat, "A demo request is already in progress.");
        return PLUGIN_HANDLED;
    }

    new EzHttpOptions:options = ezhttp_create_options(false);
    ezhttp_option_set_timeout(options, 5000);
    ezhttp_option_set_header(options, "Content-Type", "application/json");
    ezhttp_option_set_body(options, "{^"title^":^"amxx-demo^",^"body^":^"synthetic example^",^"userId^":1}");
    ezhttp_option_set_user_data(options, context, sizeof context);

    new EzHttpRequest:request = ezhttp_post("https://jsonplaceholder.typicode.com/posts", "post_done", options);
    ezhttp_destroy_options(options);
    if (request == EzHttpRequest:0)
    {
        client_print(id, print_chat, "Could not start the demo request.");
        return PLUGIN_HANDLED;
    }

    g_postPending = true;
    return PLUGIN_HANDLED;
}

public post_done(EzHttpRequest:request)
{
    g_postPending = false;

    new context[1];
    ezhttp_get_user_data(request, context);
    if (context[0] <= 0)
    {
        return;
    }

    new id = find_player_ex(FindPlayer_MatchUserId, context[0]);
    if (id == 0)
    {
        return;
    }

    if (ezhttp_get_error_code(request) != EZH_OK)
    {
        client_print(id, print_chat, "Demo request failed at the network layer.");
        return;
    }

    new status = ezhttp_get_http_code(request);
    if (status != 201)
    {
        client_print(id, print_chat, "Demo API returned HTTP %d instead of 201.", status);
        return;
    }

    new EzJSON:response = ezhttp_parse_json_response(request);
    if (response == EzInvalid_JSON)
    {
        client_print(id, print_chat, "Demo API did not return valid JSON.");
        return;
    }

    new postId;
    new echoedBody[48];
    if (ezjson_is_object(response)
        && ezjson_object_has_value(response, "id", EzJSONNumber)
        && ezjson_object_has_value(response, "body", EzJSONString))
    {
        postId = ezjson_object_get_number(response, "id");
        ezjson_object_get_string(response, "body", echoedBody, charsmax(echoedBody));
    }
    ezjson_free(response);

    if (postId <= 0 || !equal(echoedBody, "synthetic example"))
    {
        client_print(id, print_chat, "Demo response did not contain the expected data.");
        return;
    }

    client_print(id, print_chat, "Demo post %d: %s", postId, echoedBody);
}
~~~

- [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) calls [`register_clcmd`](../../reference/amxx/amxmodx/register_clcmd/) to add the command. [`client_print`](../../reference/amxx/amxmodx/client_print/) with [`print_chat`](../../reference/amxx/amxconst/enum-L277/#print_chat) shows the result, and [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) consumes the command.
- [`ezhttp_create_options`](../../reference/amxxeasyhttp/easy_http/ezhttp_create_options/) allocates the options. [`ezhttp_option_set_timeout`](../../reference/amxxeasyhttp/easy_http/ezhttp_option_set_timeout/), [`ezhttp_option_set_header`](../../reference/amxxeasyhttp/easy_http/ezhttp_option_set_header/), and [`ezhttp_option_set_body`](../../reference/amxxeasyhttp/easy_http/ezhttp_option_set_body/) configure the request. [`ezhttp_post`](../../reference/amxxeasyhttp/easy_http/ezhttp_post/) snapshots the options, so [`ezhttp_destroy_options`](../../reference/amxxeasyhttp/easy_http/ezhttp_destroy_options/) can release them immediately.
- Save the ID from [`get_user_userid`](../../reference/amxx/amxmodx/get_user_userid/) with [`ezhttp_option_set_user_data`](../../reference/amxxeasyhttp/easy_http/ezhttp_option_set_user_data/). Read it back with [`ezhttp_get_user_data`](../../reference/amxxeasyhttp/easy_http/ezhttp_get_user_data/). Resolve [`find_player_ex`](../../reference/amxx/amxmodx/find_player_ex/) with [`FindPlayer_MatchUserId`](../../reference/amxx/amxconst/FindPlayerFlags/#findplayer_matchuserid) before reporting success **or failure**. If the original client has gone, send nothing.
- Check transport with [`ezhttp_get_error_code`](../../reference/amxxeasyhttp/easy_http/ezhttp_get_error_code/) and [`EZH_OK`](../../reference/amxxeasyhttp/easy_http/EzHttpErrorCode/#ezh_ok), then check the status with [`ezhttp_get_http_code`](../../reference/amxxeasyhttp/easy_http/ezhttp_get_http_code/). [`ezhttp_parse_json_response`](../../reference/amxxeasyhttp/easy_http/ezhttp_parse_json_response/) reads the body and returns [`EzInvalid_JSON`](../../reference/amxxeasyhttp/easy_http_json/EzJSON/#ezinvalid_json) on parse failure.
- Check the [object](../../reference/amxxeasyhttp/easy_http_json/macros-helper-macros-for-checking-type-L36/#ezjson_is_object) and the types of its fields with [`ezjson_object_has_value`](../../reference/amxxeasyhttp/easy_http_json/ezjson_object_has_value/). Read the number and text with [`ezjson_object_get_number`](../../reference/amxxeasyhttp/easy_http_json/ezjson_object_get_number/) and [`ezjson_object_get_string`](../../reference/amxxeasyhttp/easy_http_json/ezjson_object_get_string/). [`charsmax`](../../reference/amxx/string_const/charsmax/) leaves room for the string terminator. Release the object with [`ezjson_free`](../../reference/amxxeasyhttp/easy_http_json/ezjson_free/) and use [`equal`](../../reference/amxx/string/equal/) to verify the echoed demo text before showing it.

## Check the result

The endpoint returned HTTP `201` with its echoed JSON fields and a generated `id` in the test. Expect a response like this:

~~~json
{"title":"amxx-demo","body":"synthetic example","userId":1,"id":101}
~~~

Expect chat to show **Demo post 101: synthetic example**. The plugin reads both the ID and the echoed text from the response body; it doesn't hardcode the post ID. To exercise the disconnect case reliably, use the [delayed timer example](../amxx-player-session-state/) or an endpoint you control that can delay the request. The public service may reply too quickly for a slot to be reused.
