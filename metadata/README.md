# Google Play store metadata

The source of truth for Trophy Lake's Play listing and Data safety form, synced with the [`gpc`](https://github.com/yasserstudio/gpc) CLI (Play Developer API). The app is set in `.gpcrc.json` (`com.binnicordova.trophylake`). The service-account key never goes in this repo; point `GPC_SERVICE_ACCOUNT` at it.

| Path | What | Play Console page |
|---|---|---|
| `en-US/title.txt` | App name (30 max) | Store listing |
| `en-US/short_description.txt` | Short description (80 max) | Store listing |
| `en-US/full_description.txt` | Full description (4,000 max) | Store listing |
| `data-safety.csv` | Data safety answers, in Play Console's CSV import format | App content → Data safety |

## Commands

```sh
export NODE_USE_ENV_PROXY=1 GPC_NO_INTERACTIVE=1 GPC_APP=com.binnicordova.trophylake
export GPC_SERVICE_ACCOUNT=<path to the Play key, outside the repo>

gpc listings lint --dir metadata             # character limits, no API call
gpc listings diff --dir metadata             # local vs Play
gpc listings push --dir metadata --dry-run   # then without --dry-run
gpc listings pull --dir metadata             # Play -> local, if someone edited in Play Console

gpc data-safety update --file metadata/data-safety.csv
```

Use `--error-if-in-review` on `listings push` once the app is live, so a push can't cancel a review in progress.

## Rules

- **Keep the listing true to the build you ship.** Before each store release, check every paragraph of `full_description.txt` against the release candidate. Delete any sentence whose feature didn't ship. "No ads" may appear only in the full description.
  - v1.0.0: the cabin wall view, Photo mode, catch replay and the season pass moved to v1.0.1 (CEO scope trim, 2026-12-29), and v1.0.0 has no gear shop, so those sentences are out. Add them back in the release that ships them.
- **Data safety must match the privacy policy** (`docs/privacy/index.html`, live at https://binnicordova.github.io/trophylake/privacy/). If one changes, change the other in the same PR, then run `gpc data-safety update`. The API can't read the form back (`gpc data-safety get` is unsupported), so this CSV is the record.
- `data-safety.csv` declares, for v1.0.0 with Firebase Analytics, Crashlytics and expo-updates:
  - approximate location, app interactions, crash logs, diagnostics, and device or other IDs: collected, required;
  - "other actions" (the optional "How did you find us" answer): collected, optional;
  - nothing shared, no ads, no account creation, encrypted in transit;
  - no data deletion request (no accounts; nothing is linked to a person).
- To regenerate the CSV, export it from Play Console (Data safety → Export to CSV), or keep editing column 3 (`Response value`) here. Rows you don't answer stay empty.

## Known limit: no listing writes before the first bundle

Until the app's **first AAB is uploaded by hand in Play Console**, Google rejects every API *edit* commit for this app with `403 PERMISSION_DENIED: The caller does not have permission`. That covers `listings push`/`update`, `apps update` (contact website) and `listings images`. Checked 2026-12-27: `edits.insert` and `listings.patch` return 200, and `edits.validate` returns 403. The service account's permissions are fine. `data-safety update` isn't edit-based and works now.

So for v1.0.0, the listing text was entered once in Play Console from these files. After the first upload (AIN-75), `gpc listings diff` should show no changes. From then on, push from here.
