# Store kit (Google Play)

Everything a Play release needs, decided **before** release day and reviewed in a normal PR. A cheap agent (the Release Runner) then only runs `scripts/release.sh`. Nobody edits copy, prices or declarations on release day.

**Frozen = tag `store-v<version>` on merged `main`.** `release.sh` refuses to run unless `HEAD` is exactly that tag, the tag is on `main`'s history, and every `chrome_steps` item in `release.yaml` is `done: true`. Change anything in `store/` after the tag and you need a new reviewed PR and a new tag.

| Path | What | Owner |
|---|---|---|
| `metadata/android/en-US/{title,short_description,full_description}.txt` | Live listing (pulled with `gpc listings pull`) | Growth writes, Release Engineer syncs |
| `metadata/android/en-US/changelogs/<versionCode>.txt` | "What's new", 500 chars max | Growth |
| `metadata/android/en-US/{icon,featureGraphic,phoneScreenshots}/*.png` | Store images (`gpc listings images export` layout) | Product Designer |
| `data-safety.csv` | Data safety answers, Play Console CSV format. The API can't read it back, so this file is the record; keep it equal to `docs/privacy/` | Release Engineer |
| `products.json` | One-time products and prices (`gpc otp create` format) | Monetization |
| `release.yaml` | Package, version, versionCode, track, rollout %, notes dir, `ai_generated_images`, `chrome_steps` | Release Engineer |
| `graphics/` | Design sources (not uploaded by the script) | Product Designer |
| `logs/` | `release.sh` JSONL logs. Gitignored | n/a |

Keep the listing true to the build you ship: every sentence in `full_description.txt` must describe a feature in that version, and "No ads" only where it is true.

## Commands

```sh
export NODE_USE_ENV_PROXY=1 GPC_NO_INTERACTIVE=1
export GPC_SERVICE_ACCOUNT=<path to the Play key, outside the repo>   # only the path; never print the key

scripts/release.sh production --check                       # schema + gpc listings lint (+ gpc validate with --aab). No credentials, no writes. CI runs this.
scripts/release.sh production --dry-run --aab app.aab       # every step's dry-run only
scripts/release.sh production --aab app.aab                 # dry-run then real, stops on the first error
scripts/ota.sh --dry-run "message"; scripts/ota.sh "message"   # JS-only change to the live binary (docs/release.md decision rule)
```

Steps, in order: preflight, `gpc validate`, `listings push`, `listings images sync` (`--ai-generated` when `ai_generated_images: true`), `data-safety update`, products (`gpc otp`; if not permitted it logs `skipped: chrome-step` and continues), `gpc publish --rollout <n> --notes-dir ... --error-if-in-review`. Each gpc write runs `--dry-run` first, is safe to re-run (`publish` is skipped when the versionCode is already on the track), and writes one JSON line per step to `logs/<timestamp>.jsonl`.

## One-time Chrome steps

No gpc API exists for these. The Release Engineer does each once, then records it in `release.yaml` (`done`, `by`, `date`). Until all are done the script refuses to run.

`content_rating`, `app_access`, `ads`, `target_audience`, `merchant_products`. None is marked done in this PR: the history (AIN-75, AIN-176) is not recorded in a place this PR could verify, so the Release Engineer ticks each one with its date in a follow-up once confirmed.

## Not yet decided

- `products.json`: price and copy come from the starter product in `src/config/remoteDefaults.ts` ($4.99) and `iapCatalog.ts`; confirm against the AIN-174 `iap-products` document before freezing.
- `changelogs/2.txt`: factual list of the AIN-187 fixes and the new purchase, until Growth supplies the text.
