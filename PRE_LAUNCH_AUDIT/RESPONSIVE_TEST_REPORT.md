# Responsive test report

Method: Playwright with Chrome (software GPU), mobile emulation (touch, `is_mobile`) below 768 px. Script:
`/tmp/audit/responsive.py` (kept in the audit run; its checks are listed below). At each size: the landing page top,
the landing page middle, and the simulator's heart view.

Checks: horizontal scrolling (`scrollWidth > clientWidth`), elements extending past the right edge, touch targets
smaller than 24 × 24 px, page errors. Screenshots were saved for each size and view.

## Results before fixes

| Size | Landing top | Landing middle | Simulator |
|---|---|---|---|
| 320 × 640 | OK, no overflow | OK | **Top bar 98 px too wide** (wordmark + "Enter VR"); right-hand cards and monitor overlap the left panel |
| 375 × 812 | OK | OK | **Top bar 71 px too wide**; panels overlap; playback bar cut off |
| 430 × 932 | OK | OK | **Top bar 43 px too wide**; panels overlap |
| 768 × 1024 | OK | OK | Usable; panels slid in a little (animation in progress when measured) |
| 1024 × 768 | OK | OK | OK |
| 1366 × 768 | OK | OK | OK |
| 1920 × 1080 | OK | OK | OK (a 28 px overhang was the slide-in animation still running) |

Small targets found: "Show the live heart" (19 px tall) and "Source on GitHub" (14 px tall). Both are links inside a
sentence, which WCAG 2.5.8 exempts. No change.

No page errors at any size.

## Fixes (High: broken layout on phones)

| # | Change | File |
|---|---|---|
| R1 | Simulator top bar on phones: the wordmark hides below 420 px; "Enter VR" becomes icon-only below 640 px (label kept for screen readers) | `src/ui/GlobalBar.tsx` |
| R2 | Below 768 px the right-hand info cards and the patient monitor hide, so they no longer cover the left panel and the heart | `src/ui/SimScreen.tsx` |
| R3 | The playback bar never exceeds the screen width (scrolls sideways if it must) | `src/ui/SimScreen.tsx` |
| R4 | The landing page's "or press Enter" hint shows only on screens 768 px and wider (not on touch phones) | `src/ui/Landing.tsx` |

## Results after fixes

| Size | Landing top | Landing middle | Simulator |
|---|---|---|---|
| 320 × 640 | OK | OK | **OK, no overflow**: top bar fits (logo, settings, VR icon), no overlapping cards |
| 375 × 812 | OK | OK | **OK** |
| 430 × 932 | OK | OK | **OK** |
| 768 × 1024 | OK | OK | OK (28 px slide-in animation still running when measured; no scrollbar) |
| 1024 × 768 | OK | OK | OK (same animation note) |
| 1366 × 768 | OK | OK | OK |
| 1920 × 1080 | OK | OK | OK |

## Remaining limitation (Medium)

The simulator is designed for laptops and the Meta Quest 3. On phones it works (explore, views, procedures), but the
left panel covers most of the screen. A dedicated phone layout (a bottom sheet instead of a side panel) is
recommended before marketing to phone users.
