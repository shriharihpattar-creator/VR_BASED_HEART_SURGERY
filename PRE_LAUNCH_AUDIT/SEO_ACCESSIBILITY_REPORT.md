# SEO and accessibility report

## SEO

| Item | Status | Evidence / change |
|---|---|---|
| Title | OK | `CARDIOVERSE: VR heart surgery simulator` |
| Meta description | OK | present in `index.html` |
| Canonical | OK | `https://shriharihpattar-creator.github.io/VR_BASED_HEART_SURGERY/` |
| Open Graph / Twitter card | OK | title, description, 1200×630 `og.jpg`, alt text |
| Heading hierarchy | OK | one `h1` (hero), `h2` per section, `h3` inside; Lighthouse `heading-order` passed |
| Image alt text | OK | Lighthouse `image-alt` passed; decorative images use `alt=""` |
| Structured data | **Added** | JSON-LD `WebApplication` in `index.html` |
| Sitemap | **Added** | `public/sitemap.xml` (one URL) |
| robots.txt | **Not possible on this host** | GitHub Pages project sites live under `/VR_BASED_HEART_SURGERY/`; crawlers only read `/robots.txt` at the domain root, which this repository does not control. Submit the sitemap in Google Search Console instead. |
| 404 page | OK | `public/404.html` sends unknown paths to the app and collapses repeated slashes |
| Indexability | Public, one page | The whole site is the public landing page plus the app. No private pages exist. |
| Lighthouse SEO | 92 | Only failure: `robots-txt` on the local preview server (it serves the app at `/robots.txt`) |

## Accessibility (WCAG 2.2 AA)

| Check | Result |
|---|---|
| Lighthouse accessibility | 92 before fixes → **100 after** |
| `aria-prohibited-attr` | **Fixed**: the 3D view's wrapper had `aria-label` on a plain `div`; it is now `role="region"` with that label (`src/App.tsx`) |
| `aria-required-children` | **Fixed**: the preview's view list was a `tablist` whose items were no longer tabs; it is now a `list` with `listitem`s (`src/ui/Landing.tsx`) |
| Colour contrast | Lighthouse `color-contrast` passed. Red `#ce1126` on white is 5.6:1. Grey body text `#5d626b` is 6.0:1. |
| Keyboard | Landing: Tab reaches the logo and section links; **Enter opens the simulator** (now said on screen for keyboard users: "Scroll to step inside, or press Enter"); fixed so this Enter no longer also skips the first guide step (K1). The simulator: every control is a `button` with a visible focus outline (`.ix:focus-visible`). |
| Screen readers | Buttons have names (`button-name` passed); live regions for the enter bar, toasts and status; the 3D view is a labelled region. |
| Reduced motion | `MotionConfig reducedMotion="user"`; the ECG strip draws one still frame; heart rotation stops; the scroll-to-enter delay is shorter. |
| Touch targets | Lighthouse `target-size` passed. Two inline text links are under 24 px (exempt). |
| Auto-entering the simulator | When the reader reaches the end of the page, the simulator opens after 1.5 s. A message says so beforehand ("Keep scrolling to enter the simulation" / "Stepping inside…"), and scrolling back up cancels it. |

### Remaining limitations

- The 3D heart itself cannot be explored by screen reader; the part list, search box and info cards are the accessible route.
- The landing page has no buttons (a product decision). Keyboard users rely on Enter or on scrolling.
