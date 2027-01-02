# Trophy Lake brand (logo v2, AIN-219)

Made with the `logo-design` skill. Generator: `store/graphics/source/generate-logo.py` (plain SVG polygons, no live text, no rasters). Master: `brand/trophylake-logo.svg`.

## The idea
A faceted low-poly fish leaps out of a golden-hour sun that sits on the lake. It is the game in one picture (cozy sunset, low-poly, the big catch) and is drawn the same way the 3D world is built: flat triangles.

### Concepts considered
| | Idea | Verdict |
|---|---|---|
| A. Leap | Low-poly fish leaping out of a sun-and-lake disc | **Chosen.** Reads as "fishing" and "cozy sunset" with no text, stays readable at 48 px, and the fish breaking out of the circle gives the icon motion. |
| B. Lake Cup | Trophy cup whose bowl is the lake at sunset | Clear "trophy" idea, but a cup is generic and loses the fish and the low-poly feel. |
| C. Hook T | A T inside a hook ring | Clean, but it says "letter", not "game", and looks like many utility apps. |

## Colors
| Name | Hex | Use |
|---|---|---|
| Night | `#14303A` | icon background, text on light |
| Ember | `#F5913E` | sun disc |
| Lake | `#1C6A74` | water |
| Gold | `#F2C14E`, `#FFE08A`, `#E0A93A` | fish back |
| Cream | `#FFF7EA`, `#F3E5CC`, `#E2CFAF` | fish belly, paper UI |

Same tokens as `src/ui/theme.ts`.

## Clear space and sizes
- Keep clear space of 1/4 of the disc diameter around the mark.
- Minimum size: 32 px on screen (the fish reads at 48 px in the icon and stays a recognizable leaping fish at 32 px).
- Android adaptive icon: foreground content stays inside the 66 dp safe circle (about 61% of the canvas). Background is flat Night. Themed icon uses `android-icon-monochrome.png` (ring + waterline + fish silhouette).

## Don'ts
- Don't recolor the fish or the sun, or place the mark on Ember or Gold backgrounds (use Night, Cream or the lake scene).
- Don't add gradients, shadows, glow, or outlines. Don't stretch, rotate, or mirror it.
- Don't add text inside the mark. The name "Trophy Lake" is set separately in the app's display face.
- Don't copy or imitate another game's art.

## Files
`assets/icon.png` (1024), `assets/android-icon-{foreground,background,monochrome}.png`, `assets/favicon.png`, `assets/splash-icon.png` (the app has no native splash configured; this file is unused today), `store/graphics/icon-512.png` and `store/metadata/android/en-US/icon/1.png` (Play icon). Sources in `store/graphics/source/`.
