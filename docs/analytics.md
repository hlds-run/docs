# Documentation analytics

Yandex Metrica counter: `114862825`. Google Analytics 4 web stream:
`G-YZLLF6RPBH`. By default, the site does not show a first-visit panel and
starts both counters on eligible pages. This default does not save an opt-in.
Visitors can disable the counters under **Analytics preferences**; the site
honors previous declines, Global Privacy Control, and Do Not Track.

For deployments that need an explicit first-visit choice, set
`PROMPT_ON_FIRST_VISIT = true` in `public/docs-analytics.mjs` and deploy. In that
mode neither vendor’s script loads for a new visitor until they allow analytics.

The tags use a manual pageview at the clean, public documentation URL.
URLs with arbitrary queries/fragments and the full search page are excluded.
The official Yandex report frame and documented debug URLs may initialize
the Yandex tag for detection, without the site's ordinary pageviews,
events, or GA4 loading.

Yandex click maps and public outbound-link tracking are enabled. Visitors may
separately opt into Webvisor under **Analytics preferences** on reading pages.
Replay is off by default, never runs in browser tools or full-site search, and
masks fields, search overlays, editors, embedded frames, and interactive islands.
Typed inputs are excluded from native maps, and outbound
links with queries or setup fragments are excluded from native link tracking.
Form events report only start, failed browser validation and submission,
never values, field names, search queries or error messages. Reading events
report once per article scroll milestone. Third-party forms inside frames are
outside this site's collection. Individual reports may take time to appear.

## Dashboard settings

- **GA4:** under Admin → Data streams → the documentation web stream, disable
  Enhanced measurement. The site already sends pageviews and its intended events
  itself. Google's history-based pageviews are separate from `send_page_view`.
  [Google's manual pageview guidance](https://developers.google.com/analytics/devguides/collection/ga4/views#disable_page_changes_based_on_browser_history_events).
- **Yandex Metrica maps:** enable the dashboard’s combined Webvisor, scroll map
  and form analysis setting, and enable Webvisor in its own tab. Keep
  **Record all fields** off. Replay requires the visitor’s separate permission;
  the fixed events also work without replay. Use `https://hlds-run.github.io/docs/` in reports. For Content
  analytics, select Open Graph; the published reading pages already use
  `og:type=article` and an article title.
- **Yandex Metrica goals:** add a **JavaScript event** goal for each event to display it
  as a goal in reports, using the exact event name below.
  [Yandex's goal documentation](https://yandex.com/support/metrica/en/objects/reachgoal.html).

| Group | Event names |
| --- | --- |
| Navigation | `docs_nav_section`, `docs_nav_sidebar`, `docs_nav_on_this_page`, `docs_nav_more`, `docs_nav_footer`, `docs_pagination`, `docs_article_link`, `docs_home_cta` |
| Search overlay | `docs_search_open`, `docs_search_focus`, `docs_search_start`, `docs_search_option`, `docs_search_submit`, `docs_search_result`, `docs_search_full_page` |
| Code and forms | `docs_code_copy_click`, `docs_code_fold_click`, `docs_file_download_click`, `docs_form_start`, `docs_form_validation_error`, `docs_form_submit` |
| Reading depth | `docs_article_scroll_25`, `docs_article_scroll_50`, `docs_article_scroll_75`, `docs_article_scroll_90` |
| HUD Generator | `hud_copy_pawn`, `hud_download_pawn`, `hud_share_setup`, `hud_fullscreen_preview`, `hud_add_layer`, `hud_play`, `hud_speed_click`, `hud_reset_open`, `hud_export_open`, `hud_option_change` |

A static code-copy event counts the button click; HUD copy events count only
successful writes to the clipboard. Download events count initiation, not whether
the visitor kept the downloaded file.
