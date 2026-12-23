# Trainer records

## Website beta access

The website reads `records_access` from `/api/auth/me`. Access requires a signed-in website user with an active Companion ingest token used at least once. After syncing, refresh to check access. A revoked token no longer qualifies. Each records API checks the session on the server. Linked account ownership and visibility are separate checks. The public profile overview and fan rankings remain available.

## Collection and sharing

Open Settings / Linked accounts / Manage visibility to choose which Collection pages other Companion users can see. Each of Trainees, Support cards, Pulls, Runs, Rolling luck and Replays has its own switch. Owners can also use the eye on each page. Hiding a page removes the listing. Set a run or replay to Private to revoke its link.

In the private alpha, new completed runs and uploaded replays are public by default for verified, visible profiles. In Global settings or Manage visibility, choose Public, Unlisted or Private once for both new runs and new replays. If earlier defaults differ, the more private choice applies to both. Each existing record keeps its own setting. Public records can appear on the trainer's profile. Unlisted records open only by link. Shared runs use `/run/{shareId}` and full manual logs include recorded turns. Runs without a turn log show a summary. Replays use `/replays/{shareId}` and open the race viewer.

The API migration `20261223000006_record_sharing.sql` leaves automatic sharing disabled. Only the private alpha uses `scripts/alpha_record_sharing.sql` to enable it and initialize historical records. Existing links and explicit overrides saved under the new API are preserved.

## Mission sync

Send missions with the other achievements. Use the game mission ID as the numeric item_id and set meta_json.category to "mission". Send one record for each known mission. An ID with no progress fields counts as complete.

```json
[
  { "kind": "achievement", "item_id": 301000, "meta_json": { "category": "mission" } },
  {
    "kind": "achievement",
    "item_id": 301001,
    "meta_json": { "category": "mission", "completed": false, "progress": 1 }
  }
]
```

Progress is an optional nonnegative integer in game units. Set completed to true explicitly when sending progress for a finished mission. The website looks up each goal and reward in the Global missions resource. It does not infer a completion from the size of the counter. A missing record does not establish zero progress.

The mission population includes eligible trainers with mission data, including partial records. Only completed IDs contribute to the owner count. Public population statistics require at least ten eligible trainers. The percentage describes that synced sample.

## Training reports

A turn's net changes compare its starting state with the next consecutive turn. They can include events and caps. A gap in the snapshots leaves the change unknown.

The failure chart uses the recorded percentages for chosen training actions. An explicit training_failed boolean takes precedence over an outcome inferred from stats. Inferred choices are opt-in. The distribution assumes independent rolls conditional on the displayed risks. Unknown odds and outcomes are excluded.

The support timing baseline holds each card's observed placement counts constant within each year. For each facility, multiply the two cards' counts there and divide by the number of turns with offers in that year. Sum over facilities and years to estimate how often the pair would coincide under independent shuffles.

Use /logs to browse eligible community uploads. Competition details use /logs/cm/{account}/{event} and /logs/loh/{account}/{event}. Results require a claimed, visible trainer, enabled aggregate participation and visibility for that competition and leaderboards. The directory exposes only the event summary and up to three runner card IDs. The individual report uses existing profile permissions.

Open run goes directly to one report. Compare selects a career for the A/B view. Effective SP uses the same skill catalog and prerequisite pricing as Champions Meeting. It excludes hint discounts and unspent SP. A matching veteran supplies the final skill IDs when visible. If those are missing, the directory leaves a dash and the detailed report can use the last recorded skills with a warning about later purchases.

Use /training?report=example.gm#rng to inspect the two example inheritance events and the support hint history. Only explicit event activations count. Estimates require six matched lineage records and use base affinity, since shared G1 wins are absent. The hint percentile measures placement of eligible hint offers on the support's specialty. The game logs do not provide calibrated odds for the number of skill hints received.

Use /training?report=example.b#rng for a synthetic career with a failed training on turn 21 and /training?a=example.a&b=example.b#rng to compare it with another run. Examples do not contribute to public statistics.

### Turn history

The graph plots the change from the start of this turn to the start of the next. The trailing average needs five consecutive changes, including rests and losses. A gap restarts the window. SP is the net change in unspent points. In the comparison view each line uses its own five changes ending on the displayed turn.

The lower track compares starting stat percentiles with friendship offer percentiles. The two measures have different reference populations. The vertical cursor links both tracks to the same decision. Use the arrow keys to preview turns and Enter to inspect a turn. Plus and minus zoom, Home resets the view.

Events groups the action, offers, skill hints, inheritance and scenario outcomes by turn. Filtering a turn to one kind of event still shows the whole turn's net change. The deck report also uses whole turns. Two supports on the same training each show that turn's result, so their totals overlap.

### Whole run gains

The timeline and the turn progression view show stat and SP gains for the entire recorded run. Selecting a turn or year only changes the chart and turn details. Open Contributions in Compare, or /training?a=example.a&b=example.b#gains, to see each source's share in both careers. The difference column uses the amount in A minus the amount in B.

The calculation uses consecutive turn starts and a completed run's recorded finish when the last turn matches. It estimates training gains from the chosen offer, reads race payouts, and uses intermediate readings to isolate events and inheritance. Remaining gains are unattributed. Shares use positive changes by source, with each stat counted separately. Zeros mean the log identified no gains from that source. A dash means the metric is unavailable. If either run lacks separate readings for events or inheritance, the comparison omits that difference.

Show balances separates decreases from gains. The first reading plus the measured net change and changes across gaps equals the last known balance. Purchases can hide SP earned between readings. Effective SP uses skill prices and cannot reconstruct those purchases.

### Turn and finish percentiles

When the full benchmark file is unavailable, the website reads /api/v4/companion/log-scores. The community statistics worker prepares log-scores-v1 using completed public shared runs from at least ten distinct verified trainers per scenario, respecting visibility and aggregate settings. The fallback covers final ratings only. It never substitutes final ratings for per-turn percentiles.

The statistics compiler writes the scenario comparison to training/benchmarks.json.gz. Turn rows contain stat_cutoffs for the combined five starting stats. A scenario also has rating_cutoffs for finished careers. Each array has 101 sorted points from the observed minimum through the maximum. These rankings compare completed careers in that scenario. They do not control for deck, trainee, strategy or player skill.

A turn needs at least ten usable snapshots. Equal cutoffs use their middle rank. Values between cutoffs are interpolated. Earlier files support estimates within their published P10 to P99 bands. A result outside those bands shows its known upper or lower bound. Missing or unsupported observations are left unranked. The example reports use their own illustrative cutoffs. The live reader and website decode the same file.

Turn gains and the largest rank changes are attached to the action before the next consecutive snapshot. Hint increases require two recorded hint lists. Where the skill hint has no level, only its first appearance can be identified.

## Support placement data

The training_catalog resource supplies support metadata for each available master, default Global race schedules and condition labels. Effect 19 controls specialty priority. The two regions have different unique unlock levels. The report uses a recorded level or experience where available and marks estimates from limit breaks.

Each eligible turn contributes one trial for any friendship, one for the preferred facility if eligible and one for double friendship when at least two eligible cards share a specialty. The model uses the bond at the start of the turn. For double friendship it computes the probability of at most one matching card per facility, multiplies those probabilities and takes the complement. On-stat, off-stat and absence use one trial per stat card per complete board, even below 80 bond.

The percentile is the probability of fewer matches plus half the probability of a tie. The expanded result includes ties in the relevant tail. These are conditional estimates based on the recorded opportunities. Forced placements, special scenario rules and room capacity can change actual game odds.

## Trainer catalog

The Catalog tab opens trophies at /profile/{accountId}/achievements. Titles and missions use /titles and /missions on the same profile. They share the achievements visibility setting and a single trainer request. The default mission order puts in-progress records first. All missions includes expired event tasks and event dailies. Available now restricts both the numerator and denominator to the current Global schedule. It uses UTC from master.mdb, including the final second. It cannot infer personal prerequisites. Unknown IDs remain visible only in All missions. Both views exclude standard and club daily tasks (types 1 and 13). Search and progress filters only affect the list. The Global manifest from umamoe-resources supplies profile_catalog for trophies, meetings, titles and daily IDs. Opening Missions loads the missions resource with the schedule, rewards and relative paths in the game art tree. Star Pieces use the matching trainee portrait and outfits use the character icon. Publish these two resources before deploying the website. Search with # followed by an ID for an exact match. Ownership rates use each category's synced population. An empty category has no completion rate. Private rosters, pulls, runs and replays remain under My records. The old /rankings/achievements?view=catalog address still works for browsing without a trainer.

## Scenario reports

Open /training?report=example.gm#scenario for a synthetic Grandmasters career. Example turns exercise the report and are excluded from public analytics.

The Wisdom calculation follows [GameTora](https://gametora.com/umamusume/grand-masters). Colors at positions 1 and 5 are eligible. Compare their counts among all eight shards. Only resolved ties use a 50% trial. Activations and adjacent level changes without a matching board appear in the history but are excluded from those trials. The selected action and net change can include other events. Yellow Wisdom turns count in the observed training totals, while natural friendship odds exclude them.

Shard estimates use the [umasim survey](https://github.com/mee1080/umasim/blob/main/data/grand_masters_memo.md#L322-L356). The estimates use independent draws conditioned on the recorded facilities. The sample contains 324 observations per facility and 68 Wit friendship offers. Counts of shards gained require adjacent boards with an intact prefix. Double offers count once for color and attribute luck. The survey is an empirical reference and can differ from actual rates.

The scenario tab uses available training packets. URA tracks Happy Meek, Unity Cup tracks team rank and spirit opportunities, Grand Concert tracks songs and tokens, Trackblazer tracks coins and win points, Project L’Arc tracks approval and selection rivals, and U.A.F. tracks rank totals and active heats. For later scenarios only recorded facility bonus parameters are interpreted.

## Report data coverage

The Runs tab requests up to 100 completed run summaries for the owner. Its rolling blue and pink spark charts count recorded outcomes in the last 10, 25 or 50 runs. Each run uses the matching region, scenario and mode with at least 10 trainers. Unmatched runs still have links, but contribute no probability. The estimated percentile counts half of tied outcomes.

The RNG report within a career uses ten consecutive turns per window. It measures eligible on-stat friendship offers separately from confirmed training successes. Missing turns break the window. An unrecorded attempt contributes no trial. Each window links to the last measured turn. Overlapping windows share observations.

Competition reports lead with team win rate. Champions Meeting adds recorded wins and losses across all rounds. A final race counts once just like any other race. A placement by itself adds no races. The profile's overall win rate pools wins and races from the events in view. League of Heroes derives team races from all individual starts divided by three, including substitutions, and wins from first places. Missing or inconsistent team counts are left blank. Per-runner rates still use individual starts.

The statistics service publishes cm-scores-v1 through /api/v4/companion/cm-scores. Each cup and league needs at least ten eligible trainers for a comparison. The percentile uses the lower bound of the 95% Wilson interval for wins over recorded races (z = 1.96, scaled to millionths). Scores from fewer than 10 races are provisional. A perfect 40/40 in both qualifying rounds with no recorded losses earns P100, including before the final. Other scores stop at P99. Raw records remain visible when percentiles are unavailable.

When the record contains races with runners, the field shows team lineups and finishing positions. Owners can also open cm/<meeting ID>/race-history.json from Companion. The file is parsed in the browser, checked against the meeting and trainer, and discarded when closed. The totals-only uploader cannot supply historical opponents.

The pull history groups observed intervals by banner and pool within a page of at most 500 pulls. A gap requires two recorded rare drops. The count since the last drop is a lower bound when the page contains none. These observations do not predict a guaranteed drop.

Global analytics shows P10, P25, P50, P75, P90 and P99 by scenario and by trainee outfit in that scenario. The statistics worker publishes separate snapshots for each region and training mode. Each rating, stat or effective SP distribution needs at least ten eligible trainers. Each sample includes only runs with the required data.

Final stats require a complete set of five recorded values. Each run's total is calculated before finding percentiles. Effective SP uses the base cost of final skills and their prerequisites before discounts. Only eligible public manual replays matched to a visible veteran with a fully priced skill list contribute to this distribution. Unspent SP is separate. The owner's comparison reads the final skills from the selected run's detail without downloading the turn log.

Turn progression separately uses the published scenario curves in /assets/training/benchmarks.json.gz. These combine regions and modes.

## Training windows and trophy progress

The owner’s selected window also measures recorded training outcomes. The site requests up to five completed runs at a time from `GET /api/v4/companion/training-history/:account_id?ids=...`. The response maps run IDs to logs. Each request checks account ownership and restricts the query to that account. The profile keeps computed measures for the open page and retries missing entries. Missing data does not contribute to any probability.

For a measure with known or estimated odds, the default chart groups consecutive rolls into stretches of 20, starting with the oldest measured run in the selected window. Stretches can cross run boundaries. Guaranteed and impossible outcomes are excluded. Friendship counts one eligible board per roll, specialty placements count individual support draws and shard colors count individual offers. A partial stretch shows progress and a provisional score. Only complete stretches count toward records and milestones. Changing the window regroups the rolls.

For probabilities p and observed count k, the score is `z = (k - sum(p)) / sqrt(sum(p * (1 - p)))`. Fewer failures or off-specialty placements give a higher score. Each bar links to its first and last turns. Its one-sided probability uses the distribution of the individual rolls under an independence assumption. It estimates the chance of an outcome that extreme for that stretch alone. It does not account for searching many stretches.

The per-run chart reports the median of individual luck percentiles. Failure and off-specialty percentiles also rank lower counts higher. Hint and scenario offers without a probability model show the observed rate. Forced Wisdom turns are excluded from the corresponding friendship and hint measures.

The Completionist tracker counts distinct normal G1, G2 and G3 trophy IDs with that trainee in the recorded winner list. Hard variants and scenario finals stay in the full trophy catalog. The site does not infer a win from another trainee's trophy or grant a game title. The missing trophy list uses the Global race calendar when the name and grade match. Races without a matching date remain in the list.

### Career build and spark comparisons

White quantity counts recorded factors including skills, races and scenarios. Quality is the mean number of stars per white factor across fully recorded white sets. A count without matching levels contributes only to quantity. The combined roll counts stars of every color once, including the green unique when rolled.

The owner sees the midrank of a complete roll relative to at least 10 other complete careers in the same region, scenario and mode. The report requests up to 100 comparable completed careers. Rolling history uses the 100 recent careers already on the profile and averages the available percentiles in the selected window. This comparison includes differences in builds and reroll choices. It does not estimate an independent drop probability.

### Global rewards

Refresh the web snapshot with `node scripts/export-report-rewards.mjs ../umamoe-resources/master.mdb` from the web checkout. This reads the Global master in read-only mode. The generated data includes scenario caps, scenario records, training event boxes, race rewards, Team Trials and Champions Meeting entry items. Base caps only fill missing values. Recorded limits take precedence.

Training and race gains use consecutive snapshots and include events and spending. The reward reference lists conditions and potential drops separately. It does not infer inventory changes, bonus eligibility, claimed rewards or active events. Races with several course variants show only shared rewards.

### Recorded drops

Deploy the `20261215000000_play_rewards.sql` migration, the backend and ingest service before releasing the updated Companion. The `play_rewards` batch item preserves individual payouts. Career finishes follow training run sync settings. Team Trials, daily races and jobs follow event sync settings. Each capture is unique per account and region. When a finish includes a veteran ID, the database also deduplicates by that ID and the report can link it to a career.

The owner endpoint `GET /api/v4/companion/play-rewards/:account_id?region=global` returns the latest 150 captures per activity. Supply `trained_chara_id` for one career finish. Payouts use the observation timestamp, including multiple individual results in a single capture. Historical daily balance deltas cannot identify individual drops. Explicit empty lists are recorded, missing packets are ignored.

The profile uses the same window size for races and payouts. Race results come from the selected careers in the latest selected region. Other activities use the latest 10, 25 or 50 recorded results and support browsing older results. Each item’s personal percentile compares the current total to overlapping windows of the same size within up to 100 earlier results. At least 10 comparison windows are required. Ties count halfway and a constant payout has no rank. Performance, bonuses and difficulty can affect these totals.

Global race drop percentiles use the probability distribution of independent eligible rolls for the selected item. Ambiguous bonus awards, campaigns, limits, missing race identities and unverified rates do not enter that distribution. Individual race drops and the final career payout can overlap and are displayed separately. A shared run never requests the owner's private payout history.
