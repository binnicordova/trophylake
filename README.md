# PR #24 device evidence: trophy card share, 4:5 and 9:16

Evidence only. This branch isn't for merging, and nothing here ships in the app.

- **PR:** https://github.com/binnicordova/trophylake/pull/24, head `0c7c11a` (CI green).
- **Device:** Android emulator `Seasonly_Pixel_API35` (Pixel 7 profile, Android 15, google_apis arm64, software GL).
- **App:** Expo Go 58.0.6 with the local repos, so the real view-shot capture and expo-sharing sheet ran.
- **Time:** 2026-12-29, 17:35–17:37 UTC. The logcat times are local, UTC-5.
- **Flows:**
  - `.maestro/first-session.yaml` passed.
  - The second catch was hooked with adb: on the software-GL emulator, a Maestro tap is slower than the bite window.
  - The rest of `.maestro/trophy-card.yaml` passed, from `result-make-card` through the debug-viewer asserts.

| Check | 4:5 | 9:16 |
|---|---|---|
| Exported PNG size | 1080×1350 ([card-4x5.png](pr-24/card-4x5.png)) | 1080×1920 ([card-9x16.png](pr-24/card-9x16.png)) |
| GL lake in the snapshot | yes: trout, water, shoreline | yes |
| Percentile line | "Bigger than 42% of fish in today's lake" | same |
| QR decodes to | Play link with `referrer=utm_source=share&utm_medium=trophy_card` | same |
| `share_started` / `share_completed` | both, `surface: trophy_card, format: 4x5` | both, `format: 9x16` |

**Files:**
- `pr-24/size-and-qr.txt`: the `sips` pixel sizes, and jsQR 1.4.0 decoding the full PNG pulled from Expo Go's cache (`adb root` on the emulator).
- `pr-24/logcat-share.txt`: the `TL_CARD` capture paths and the analytics lines.
- `pr-24/screen-4x5.png` and `pr-24/screen-9x16.png`: the card screen as Maestro saw it. The gear is Expo Go's dev-tools button.
