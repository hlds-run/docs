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
Entries with a query or a fragment and the full search page are intentionally
excluded. Search events cover the header overlay on eligible pages. Session
replay, click maps, and Yandex's automatic link tracking are off. Event payloads
do not include clicked URLs, typed searches, form fields, HUD messages, Pawn
code, or copied links. Third-party forms or comments inside frames are outside
this site's event collection.

## Dashboard settings

- **GA4:** under Admin → Data streams → the documentation web stream, disable
  Enhanced measurement. The site already sends pageviews and its intended events
  itself. Google's history-based pageviews are separate from `send_page_view`.
  [Google's manual pageview guidance](https://developers.google.com/analytics/devguides/collection/ga4/views#disable_page_changes_based_on_browser_history_events).
- **Yandex Metrica:** add a **JavaScript event** goal for each event to display it
  as a goal in reports, using the exact event name below.
  [Yandex's goal documentation](https://yandex.com/support/metrica/en/objects/reachgoal.html).

| Group | Event names |
| --- | --- |
| Navigation | `docs_nav_section`, `docs_nav_sidebar`, `docs_nav_on_this_page`, `docs_nav_more`, `docs_nav_footer`, `docs_pagination`, `docs_article_link`, `docs_home_cta` |
| Search overlay | `docs_search_open`, `docs_search_focus`, `docs_search_option`, `docs_search_submit`, `docs_search_result`, `docs_search_full_page` |
| Code and forms | `docs_code_copy_click`, `docs_code_fold_click`, `docs_file_download_click`, `docs_form_submit` |
| HUD Generator | `hud_copy_pawn`, `hud_download_pawn`, `hud_share_setup`, `hud_fullscreen_preview`, `hud_add_layer`, `hud_play`, `hud_speed_click`, `hud_reset_open`, `hud_export_open`, `hud_option_change` |

A static code-copy event counts the button click; HUD copy events count only
successful writes to the clipboard. Download events count initiation, not whether
the visitor kept the downloaded file.
