# Market Movers

Market Movers is a separate fork-only tab. It ranks recorded **direct** trades
that recently returned more items per payment orb. It does not find multi-leg
routes or establish executable offers, available stock or resale profit.

## Using the tab

Open **Market Movers** in the tab bar. If hidden, enable **Show Market Movers
tab** in Settings. It follows the league selected in Settings and remembers tab
visibility, order, the last active tab and its own filter preferences.

**Pay with** selects any combination of Exalted, Chaos and Divine, including
none. Each list has an independent reference budget in its own currency:

| Payment | Default reference range |
| --- | --- |
| Exalted Orb | 100-500 |
| Chaos Orb | 10-50 |
| Divine Orb | 1-5 |

Budgets accept positive whole amounts up to JavaScript's safe integer limit;
Exalted is not capped at five or converted through Divine. Hiding a list retains
its budget. A whole target item must fit the maximum at its recent historical
rate. The lower amount is a reference spending amount, not a minimum order-size
filter. Rates remain **items received per one payment orb**.

**Categories** selects whole categories or individual subsections. Parent
checkboxes show partial selection. Changes are drafts until **Apply selection**;
Cancel or Escape discards them. All chosen items compete in one ranking per
payment currency, not separate category rankings. Catalog counts do not indicate
the number of qualifying trades.

**Gem levels** offers All, 1-5, 6-10, 11-15 and 16-20 as the final tier. These bands filter
items with known gem levels; they do not exclude non-gems. Search narrows all
selected lists using the shared Direct Barter search rules. Category, level,
budget and search filters apply **before** the top-ten limit and do not download
the history again. Currency, category, level and budget preferences are saved;
the temporary search text is not.

## Reading the six columns

| Column | Meaning |
| --- | --- |
| Item | Exact recorded target item, with a shared main-app icon where available. |
| Prior 24h median | Median hourly executed rate over the 24 hours preceding the recent window. |
| Recent 3h median | Median hourly executed rate over the last three completed hours. |
| Latest hour | Rate in the exact latest completed hour, not a substituted older observation. |
| Improvement | Percentage increase in items received per payment orb, using unrounded medians. |
| 3h turnover | Payment-currency units traded in the recent window, not trade count or available stock. |

Hover the median headings for the UTC window boundaries. Hover Improvement for
Exalted-normalized context and turnover for the row's active-hour coverage.
Normalization uses matching hourly direct payment/Exalted benchmarks; it is
context only, not a multi-leg trade or an exclusion rule. Exalted itself can rank
in the Chaos and Divine lists.

## Historical calculation and coverage

At completed-hour cutoff T, recent hours cover `[T-3h, T)` and the prior baseline
covers `[T-27h, T-3h)`. The windows do not overlap. For each exact pair/hour,
valid received quantities are summed and divided by valid payment quantities.
The displayed medians weight these **hourly rates** equally; they are not
medians of individual trades.

A row needs valid trades in all three recent hours, at least six prior hours
and positive improvement. There is no minimum-turnover threshold or
Exalted-normalization veto. Missing, zero, invalid and one-sided quantities
cannot manufacture a traded rate. Duplicate market identities are deduplicated
within each hour, leagues stay separate, and raw records are retained in the
service result.

Data comes only from GGG's completed hourly Currency Exchange digests:
`https://web.poecdn.com/api/currency-exchange/poe2/<completed-hour-seconds>`.
Only original recorded pair endpoints establish membership; catalog,
classification and optional Scout metadata do not invent pairs or prices.

Opening the tab fetches 27 requested hours through the existing shared
two-download provider and 72-hour cache. It does not fetch at application
startup unless this was the last active tab. Its Refresh button and the title-bar
refresh reuse immutable cached hours. Repeated refreshes coalesce, and changing
leagues invalidates old results. Reopening/showing the tab after the completed
hour changes refreshes it.

Partial coverage, unavailable history, stale windows, enrichment errors and
settings-save failures are visible. Unavailable hours are not replaced with
older windows. Fewer than ten eligible rows is valid.

## Category provenance

`direct-barter\movers-categories.json` records a 14-category, 687-item snapshot
from [PoE2DB Currency Exchange](https://poe2db.tw/us/Currency_Exchange), a community
presentation of game-derived data, not an official raw GGG category export.
The snapshot retains the source URL, retrieval time, source hash and identity
mapping revision.

Game-derived category and subsection labels/membership are preserved, including
Breach catalysts and Expedition's source subsections. Exact Metadata identities
use existing exchange-catalog matches where available and exact RePoE base-item
matches otherwise. Internal selector slugs are not
claimed game IDs. Raw category IDs and league-enabled flags are unavailable;
the snapshot is not proof that every listed item is currently exchangeable.
Owned is omitted because inventory is unavailable, and no unsupported STR/DEX/INT
support-gem classification is invented.

New or unmatched recorded endpoints are retained and controlled by **Include
unclassified recorded items**, rather than silently removed or assigned to an
invented game category. They can qualify only through actual historical trades.
The source's Ritual count differed from the reference game screenshot; the
source snapshot is preserved rather than guessing additional entries.

## Windows launch and UI review

For a locally packaged build, launch `dist\win-unpacked\POE2 Direct Barter Fork.exe`
directly, or run `dist\POE2-Direct-Barter-Fork-Setup.exe` to install this fork.
These are local build outputs, not upstream release downloads. To build them:

```powershell
npm.cmd run dist -- --publish never
```

From this checkout, after dependencies and item assets are restored:

```powershell
& .\node_modules\electron\dist\electron.exe .
```

Exit another instance of this fork before launching the worktree build. The
fork's isolated profile remains separate from the installed upstream overlay.
No commit, installer or upstream publication is required.

For manual review, open the tab, select different payment combinations, change
each budget independently, apply/cancel category subsections, filter gem levels
and inspect all six columns. Change leagues and refresh, hide/restore the tab
in Settings, and restart to check saved preferences. Real hourly data can
legitimately leave a list empty.

Developer checks use the existing Node suite and a real-Electron isolated
renderer fixture:

```powershell
npm.cmd run test:barter
npm.cmd run test:movers-ux
npm.cmd run test:barter-ux
```

The Movers fixture covers its renderer/model and IPC contract with synthetic
hourly markets; it does not operate the game or modify the normal fork profile.
For optional fixture screenshots, set `MOVERS_SCREENSHOTS` to an existing
directory before running `test:movers-ux`.
