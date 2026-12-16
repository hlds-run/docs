---
title: "Design a non-blocking plugin version notifier"
description: "Replace forum HTML scraping with a small status check that cannot alter or stall gameplay."
---

The goal is to notify an operator that an update appears to exist, not to auto-install it. [ot_207’s original socket tutorial](https://forums.alliedmods.net/showpost.php?p=1422213&postcount=1) used Block Wallhack as a version-checking example from an era when scraping a forum page was a practical option. Use a structured endpoint you control in a current project.

1. Define a tiny response with a release version and a release-page URL. Accept only the expected origin for links; do not execute response content or feed it to console commands. Compare numeric version components, so 1.10 sorts after 1.9.
2. Request it from an asynchronous path, after server configuration has loaded. Keep at most one outstanding request and a deadline. Use bounded retry intervals and report repeated failures once; a failure should not disable the running gameplay plugin.
3. Distinguish transport errors, unexpected HTTP status, invalid payload, and a known newer release. A timeout does not mean “current version.” If the server shuts down or the map changes before the response, discard obsolete callbacks or route them to the new run explicitly.
4. Send advisory text to an authorized operator, with the URL. Keep downloads, compatibility review, backups, and installation outside the notifier. Do not ship repository credentials in a plugin.
5. Verify the four cases against a local fixture: same version → quiet; newer version → one message; malformed/too-large payload → logged rejection; timeout → normal gameplay with a later bounded retry. Track scheduler time separately from request wall time.

See [HTTP response handling in AMXX](../amxx-check-http-response/) and [working with connection state](../../concepts/amxx-client-identity/). The [v8 component index](../../reference/block-wallhack-components/) places this feature alongside, not inside, the gameplay filters. Back to the [series](../../concepts/block-wallhack/).
