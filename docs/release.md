# Releasing Trophy Lake

Trophy Lake is **OTA-first**: most changes reach players as EAS Updates without a store review. A new store binary is built only when the native layer changes. Seasons ship as **data** (`season_config_json` in remote config) where possible, so a new season needs neither.

- EAS project: `@llaapp/trophylake`, project ID `c7144f45-3464-45c4-8a08-93618d7ce0dc` (`extra.eas.projectId` in `app.json`; update URL `https://u.expo.dev/c7144f45-3464-45c4-8a08-93618d7ce0dc`). Android package `com.binnicordova.trophylake`.
- Channels: `preview` (internal APK builds, QA) and `production` (Google Play builds).
- `runtimeVersion: { "policy": "fingerprint" }`: the runtime is a hash of the native project. An update only installs on binaries with the same fingerprint, so a JS update can never reach an older binary that lacks a native module it needs.
- Android `versionCode` lives on EAS (`appVersionSource: remote`) and auto-increments on every production build. `expo.version` in `app.json` is the user-visible version name.
- Signing: Google Play App Signing holds the app signing key. v1.0.0 is a local (Plan B) build signed with our own upload key (`plugins/withReleaseSigning.js`); once the Expo sign-in exists, import that same keystore into EAS (`eas credentials -p android`) so EAS builds keep using it.
- Free tier only: no paid EAS plan and no payment method. Cloud builds use the free queue.

## Decision rule: OTA update or new store build?

| Change | Ship as |
| --- | --- |
| JS/TS code, styles, copy, economy numbers, palettes, procedural meshes, images bundled by Metro | **OTA update** |
| Bug fix in JS | **OTA update** |
| A new season or event (`season_config_json`, remote config) | **Remote config** (data), or an **OTA update** if it needs new JS |
| Add/upgrade/remove a package with native code (`npx expo install …` of a native module) | **New store build** |
| `app.json` native config: plugins, permissions (`blockedPermissions` too), icon, adaptive icon, splash, package, scheme, orientation | **New store build** |
| Expo SDK / React Native upgrade | **New store build** |
| Anything that changes what the store listing, Data safety or privacy policy says (for example turning on Firebase Analytics) | Update those first, then ship (either way) |

When unsure, compare fingerprints: `HOME=/Users/binnicordova NODE_USE_ENV_PROXY=1 npx expo-updates fingerprint:generate --platform android` (or `eas fingerprint:compare`) against the latest production build's runtime version on expo.dev. A different fingerprint means a new store build. The fingerprint policy makes this safe even if someone forgets: an update with a new fingerprint simply doesn't reach old binaries.

Don't use OTA updates to add behaviour that store review would need to approve (Google Play policy on dynamic code).

## Automated OTA (GitHub Actions, `.github/workflows/eas-update.yml`)

- **Merge to `main`** → `eas update --channel preview` (Android). QA tests it on the preview APK.
- **Push a tag `v*`** (for example `git tag v1.0.1 && git push origin v1.0.1`) → `eas update --channel production`. Before publishing, the job checks that a store binary has the same runtime (fingerprint) as the tagged commit: either a production entry in [`release/store-builds.json`](../release/store-builds.json) (local Plan B builds, which EAS never lists) or a finished EAS production build. If neither matches, or if the fingerprint, that file or the EAS query fails, the job fails without publishing.
- Needs the repository secret **`EXPO_TOKEN`**. Without it the workflow is skipped with a warning.
  Founder step: expo.dev → Account settings → **Access tokens → Create token** (`github-actions-trophylake`), then GitHub → `binnicordova/trophylake` → Settings → Secrets and variables → Actions → **New repository secret** `EXPO_TOKEN`.

Rollback: `eas update:republish --group <previous-group-id>` on the same channel, or `eas update:rollback`.

### When `main` is ahead of the live binary

Once a native change merges to `main`, `main` has a new fingerprint, and updates published from `main` only reach the **next** store build. To ship a JS-only fix to the live binary in the meantime, publish from a release branch cut at the commit that binary was built from (`git switch -c release/1.0 <live-build-commit>`), cherry-pick the JS-only fix, check that `fingerprint:generate` still equals the live runtime, push the branch and tag on it. Seasonly's `docs/release.md` has the full command sequence.

## New store build (native changes)

**Firebase config (both plans).** Store builds include Firebase Analytics and Crashlytics, so `npx expo prebuild` needs `google-services.json`. It is never committed: point `GOOGLE_SERVICES_JSON` at a copy outside the repo (`app.config.js`). Without it, prebuild stops with "Path to google-services.json is not defined".
- **Plan A:** an EAS file variable, created once: `HOME=/Users/binnicordova eas env:create --name GOOGLE_SERVICES_JSON --type file --value <path outside the repo> --visibility secret --environment production --environment preview`.
- **Plan B:** download it from the Firebase Management API (`projects/trophylake-game/androidApps/<app id>/config`, with `gcloud auth print-access-token`) into a folder outside the repo, `chmod 600`, then `export GOOGLE_SERVICES_JSON=<that path>`. Delete it after the build.
- `fingerprint.config.js` leaves the file out of the runtime fingerprint, so CI (no file) and the build machine compute the same runtime. Check with `npx expo-updates fingerprint:generate --platform android`, with and without the variable.

**Plan A: EAS cloud builds on the free tier.** These need an Expo sign-in (`eas whoami` → `llaapp`):

```sh
HOME=/Users/binnicordova NODE_USE_ENV_PROXY=1 eas build -p android --profile preview --non-interactive      # sideload APK for QA
HOME=/Users/binnicordova NODE_USE_ENV_PROXY=1 eas build -p android --profile production --non-interactive   # AAB for Google Play
```

**Plan B: local Gradle, no Expo sign-in.** Proven on 2026-12-27 (AIN-120). A cold build takes about 12 minutes and a warm one 3 to 7. It needs about 8 GB of disk with a fresh Gradle cache.

```sh
export NODE_USE_ENV_PROXY=1 ANDROID_HOME=/opt/homebrew/share/android-commandlinetools ANDROID_SDK_ROOT=/opt/homebrew/share/android-commandlinetools
export JAVA_HOME=$(/usr/libexec/java_home -v 17) GRADLE_USER_HOME=<workspace>/gradle-home
export GRADLE_OPTS="-Dhttps.proxyHost=192.168.49.1 -Dhttps.proxyPort=8000 -Dhttp.proxyHost=192.168.49.1 -Dhttp.proxyPort=8000 -Dhttp.nonProxyHosts=localhost|127.0.0.1 -Dorg.gradle.jvmargs=-Xmx4g"
npm ci && TL_UPDATES_CHANNEL=production npx expo prebuild --platform android --clean --no-install   # prebuild rewrites the android/ios scripts in package.json: don't commit that
cd android
# --rerun rebuilds the JS bundle every time: Gradle doesn't track EXPO_PUBLIC_* variables, so
# without it a build can reuse the previous run's bundle (for example a QA APK's, see "QA APK").
./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease -PreactNativeArchitectures=arm64-v8a   # quick release APK to smoke-test on the phone
./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:bundleRelease                                          # the AAB, all 4 ABIs: app/build/outputs/bundle/release/app-release.aab
```

- **Signing (`plugins/withReleaseSigning.js`):** the prebuild template signs `release` with the debug key. When the Gradle property `TL_UPLOAD_STORE_FILE` is set, the plugin signs it with the **upload key** instead. The keystore lives outside the repo (`/Users/binnicordova/Keys/trophylake/upload.p12`, backup under `~/Library/Application Support/AppBuilding/keys-backup/trophylake/`) and its password only in the login keychain (`trophylake-upload-keystore`). Play App Signing holds the app signing key, so on the first upload keep "Use Google-generated key".
  ```sh
  export KS_PW="$(security find-generic-password -s trophylake-upload-keystore -a upload -w /Users/binnicordova/Library/Keychains/login.keychain-db)"
  export ORG_GRADLE_PROJECT_TL_UPLOAD_STORE_FILE=/Users/binnicordova/Keys/trophylake/upload.p12 \
         ORG_GRADLE_PROJECT_TL_UPLOAD_STORE_PASSWORD="$KS_PW" ORG_GRADLE_PROJECT_TL_UPLOAD_KEY_PASSWORD="$KS_PW"
  # ... build ..., then:
  unset KS_PW ORG_GRADLE_PROJECT_TL_UPLOAD_STORE_PASSWORD ORG_GRADLE_PROJECT_TL_UPLOAD_KEY_PASSWORD
  ```
- **OTA channel (`plugins/withUpdatesChannel.js`):** a local build has no channel header unless you prebuild with `TL_UPDATES_CHANNEL=production npx expo prebuild --platform android --clean --no-install`. The plugin then sets the manifest meta-data `expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY` to `{"expo-channel-name":"production"}`, as EAS Build does. Without it the binary never receives EAS Updates. The variable is read at prebuild time, so it doesn't change the runtime fingerprint.
- **versionCode:** a local build takes `android.versionCode` from `app.json`, while EAS uses its remote counter. After a local upload, run `eas build:version:set` past it.
- **Check before uploading:**
  - `bundletool dump manifest --bundle app-release.aab`: package, versionCode, no `AD_ID` and no `ACCESS_ADSERVICES_*`, the update URL and channel.
  - `jarsigner -verify -verbose:summary -certs app-release.aab`: the upload cert, not `CN=Android Debug`.
  - **No debug bridge in the AAB** (when a QA APK was built from the same tree): `unzip -p app/build/outputs/bundle/release/app-release.aab base/assets/index.android.bundle | shasum` must differ from `unzip -p <QA APK> assets/index.android.bundle | shasum`. If they match, the AAB has the QA bundle: rebuild it with `--rerun` and `EXPO_PUBLIC_QA_BRIDGE` unset. To be sure without a QA APK, install the AAB on the phone (`bundletool build-apks --bundle app-release.aab --output /tmp/tl.apks --connected-device --device-id R5CY83W6XZB` then `bundletool install-apks --apks /tmp/tl.apks --device-id R5CY83W6XZB`) and check `trophylake://debug` says "Debug bridge is off".
  - `gpc preflight app-release.aab`. Its "16KB alignment" critical lists only 32-bit libraries (armeabi-v7a, x86). Google's 16 KB rule covers 64-bit only, and the arm64-v8a and x86_64 libraries are aligned.

**Uploading to Google Play:**
- The **first** upload of a new Android app is manual, in Play Console: Production → Create new release.
- After that, upload with [`gpc`](../store/README.md), not `eas submit`. Run `gpc publish app-release.aab --track production --validate-only` first, then without `--validate-only`. Or upload a draft with `gpc releases upload app-release.aab --track production --status draft`.
- A human sends the release for review.
- **Record every Plan B binary** in [`release/store-builds.json`](../release/store-builds.json), in a PR right after the upload. EAS doesn't know local builds, so without the record the `v*` guard refuses every production update for that binary. EAS builds need no record.
  ```json
  { "version": "1.0.0", "versionCode": 1, "channel": "production", "runtimeVersion": "<40-hex fingerprint>", "commit": "<full SHA the binary was built from>", "uploaded": "YYYY-MM-DD" }
  ```
  Take `runtimeVersion` from the binary, not from memory: `unzip -p app-release.aab base/assets/fingerprint` (`unzip -p app-release.apk assets/fingerprint` for an APK). The manifest's `expo.modules.updates.EXPO_RUNTIME_VERSION` is `file:fingerprint`, which points at that asset. It must equal what CI computes on that commit, `npx expo-updates fingerprint:generate --platform android | jq -r .hash` with `GOOGLE_SERVICES_JSON` and `TL_UPDATES_CHANNEL` unset. If they differ, don't record it: find out why first, because updates from that commit would never reach the binary.

### QA APK: the release build with the debug bridge on (AIN-154)

A store build has no debug bridge, and a scripted reel can't land a fish on it, so QA verifies the
trophy card, share and survey with a **QA APK**: the same commit and the same Plan B steps as the
RC, with `EXPO_PUBLIC_QA_BRIDGE=1` set for the Gradle build (Expo inlines it into the JS bundle).
Build the store AAB in a separate run **without** the variable; there the bridge is off and
nothing can turn it on.

- **Shell only.** Set the variable in the shell for the QA build, never in `.env` or any other env
  file: Expo loads those when it bundles, so a line there would turn the bridge on in store builds.
- **`--rerun` in both builds.** Gradle's bundle task doesn't track environment variables, so
  without `--rerun` a second build on the same tree reuses the first one's `index.android.bundle`:
  a store AAB built after the QA APK would ship with the bridge on.
- **Keep the APK outside the repo** (`*.apk` and `*.aab` are gitignored as well).

```sh
cd android
EXPO_PUBLIC_QA_BRIDGE=1 ./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
mkdir -p /Users/binnicordova/Builds/trophylake && cp app/build/outputs/apk/release/app-release.apk /Users/binnicordova/Builds/trophylake/app-release-qa-<sha>.apk   # never upload this one
# Store AAB: a new shell (or `unset EXPO_PUBLIC_QA_BRIDGE`), with --rerun again:
./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:bundleRelease
```

- Check it: on the phone, `trophylake://debug` shows the debug state on the QA APK. Before the
  store AAB is uploaded, run the "No debug bridge in the AAB" check under "Check before uploading".
- Run it: `maestro --device R5CY83W6XZB test .maestro/release-rc.yaml` (fresh save, tutorial catch,
  a second fish, the trophy card at 4:5 and 9:16 with the share sheet opened and closed with Back,
  the source survey). Its analytics go to the live Firebase project like any release build.
  This is the app's **one** Maestro smoke flow; the other files in `.maestro/` are kept for
  targeted checks only and are not run per PR or per release.

## Release candidate: AI testers (once per version, AIN-173)

Run once per version, **after feature freeze and before the store build is submitted**. Never per
PR. Uses the shared testers repo `binnicordova/ainohuman-testers` (template
`pierridotite/mobile-agent-testers`), 6 Android personas, no iOS:

```sh
gh workflow run agent-testers.yml -R binnicordova/ainohuman-testers \
  -f source_repo=binnicordova/trophylake -f app_dir=. -f ref=<release branch or full SHA> \
  -f app_id=com.binnicordova.trophylake -f brief=briefs/trophylake.md \
  -f android_personas=malik,grace,anna,lucia,kenji,felipe -f ios_personas=none \
  -f 'android_build=bash $GITHUB_WORKSPACE/scripts/build/expo-firebase-placeholder.sh com.binnicordova.trophylake' \
  -f apk_path=android/app/build/outputs/apk/release/app-release.apk \
  -f block_hosts="app-measurement.com firebaselogging-pa.googleapis.com crashlyticsreports-pa.googleapis.com firebase-settings.crashlytics.com firebaseinstallations.googleapis.com app.posthog.com graph.facebook.com api.mixpanel.com api2.amplitude.com"
gh run list -R binnicordova/ainohuman-testers -w agent-testers.yml -L 1   # run id and status
```

- Personas: fast tapper in dark mode (malik), 200% font (grace), small phone with large text (anna),
  tablet (lucia), leaves and comes back on a flaky connection (kenji), cheap phone and colour blind
  (felipe). The brief (`briefs/trophylake.md` in the testers repo) says: no sign-up, try the core
  loop, open the trophy-card share sheet and close it, open a Shop purchase screen without buying.
- `android_build` is needed because `google-services.json` is never committed: the testers repo's
  script writes a placeholder one (made-up ids) for this test build only. Never ship that APK.
- Results are encrypted with the founder's key. The founder allowed agents to decrypt
  (2027-01-01): in a clone of the testers repo run `bash scripts/collect.sh <run id>`, then read
  `runs/<id>/SUMMARY.md` and the screenshots. Never open, print or copy anything under
  `~/.mobile-agent-testers/`, and never handle the Claude sign-in.
- Triage (QA): open the screenshots before trusting a finding. Only crashes, data loss, a broken
  start, purchase or share, and store-policy problems block the release; fix them on the release
  branch and re-run only the personas that hit them. Everything else goes to the next version.
- Then one quick smoke run on the Samsung: `.maestro/release-rc.yaml` above.

## Store metadata

The Play listing text and the Data safety answers live in [`store/`](../store/README.md) and sync with `gpc`. The privacy policy is `docs/privacy/index.html`, served by GitHub Pages at https://binnicordova.github.io/trophylake/privacy/. Share links go through https://binnicordova.github.io/trophylake/go/share/ (redirect to the Play listing with `referrer=utm_source%3Dshare`).

### Release checklist: what the privacy policy depends on

Check these on every release candidate. If one isn't true, the privacy policy is wrong. Fix the setting or update the policy and the Data safety form first.

- [ ] **Google Ads Data Processing Terms accepted:** GA Admin → **Account settings** → Data processing terms. Without them Google doesn't process the Analytics data as our processor.
- [ ] **GA data retention:** event data **2 months**, user data **14 months** (the policy states both). GA Admin → Data collection and modification → **Data retention**.
- [ ] **Google signals is off**, and the GA property has **no Google Ads or AdMob link** (GA Admin → Product links). Otherwise "Advertising features … are turned off" is false.
- [ ] **No advertising ID:** `firebase.json` sets `google_analytics_adid_collection_enabled`, `google_analytics_ssaid_collection_enabled` and the `analytics_default_allow_ad_*` flags to `false`, and `com.google.android.gms.permission.AD_ID`, `android.permission.ACCESS_ADSERVICES_AD_ID` and `android.permission.ACCESS_ADSERVICES_ATTRIBUTION` are in `android.blockedPermissions`. The Firebase Analytics SDK (`play-services-measurement-api`) declares the two Privacy Sandbox `ACCESS_ADSERVICES_*` permissions itself, so without the block they reach the store manifest. Confirm in the AAB manifest with `bundletool dump manifest --bundle <file>.aab`.
- [ ] **Analytics sends only the spec §7 events and user properties** (`src/data/types.ts`). There are no user IDs or free text in Crashlytics custom keys.

## Store release kit

Store releases ship from the frozen kit in [`store/`](../store/README.md) with `scripts/release.sh`; JS-only fixes to the live binary ship with `scripts/ota.sh` (the decision rule above). CI (`store-kit.yml`) lints the kit on every PR that touches `store/` or `scripts/`.
