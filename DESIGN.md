# hugo-theme-tokiwa — Design Document

This is the authoritative description of the theme's layout system and its
**invariants**. The sections marked *INVARIANT* are load-bearing: a change that
breaks one of them is a regression, not a style choice. If you're about to make
such a change, stop and reconsider.

## 1. Shared type system

- `--list-line-height: 26px` — the rhythm of 1rem list/title text (16px × 1.625).
- `--label-font-size` — derived by `syncLabelFontSize()` in
  `assets/site-scripts.js` . It measures the serif font's real glyph height ratio and
  sets `font-size = (2 × --list-line-height) / ratio`, so the label glyph is
  **exactly two list lines tall**. Shared by the posts year label and the tags
  drop-cap label.
- `--list-gutter: 1.5rem` — the **base** `ol` text indent (clears `"1."` ≈ 13.4px
  + the gap). The numbers' **left edges sit ON the body's left line** (box
  padding 0, marker `left: 0`), so top-level lists are not indented.
- `--list-gap: 0.665rem` — the ONE marker↔text gap (≈ 10.6px). The `ul` text
  hangs at `dot + gap`; the `ol` gap is kept constant by sizing the indent to
  the widest number.
- `--list-symbol-size: 0.4em` — the `ul` dot's diameter (left edge on the line).
- **Digit-aware list indent** in `assets/site-scripts.js` . The `articleLists`
  module measures the widest number using the counter font. For multi-digit
  markers it sets `--ol-indent` to this width plus `--list-gap` . Single-digit
  lists use the base `--list-gutter` .
- **INVARIANT — `ol` numbers are LEFT-aligned at the body's line, never
  right-aligned.** Right-aligning them to a fixed period column is what makes
  the list look "aligned inside" (user rejects it). The gap is instead kept
  constant by the digit-aware text indent.

## 2. The drop-cap tag (taxonomy cards)

- The tag label is a large float (`float: left`) occupying exactly two title
  lines; titles wrap beside it and below (a word-level drop cap / runaround).
- `line-height: calc(2 * var(--list-line-height))`,
  `height: calc(2 * var(--list-line-height) - 1px)`. The 1px shave is
  deliberate: font-metric drift would otherwise let the float indent the third
  title line.
- `fitLongTags()` preserves the font size and shortens long labels by Unicode
  code point, appending three literal dots. The original label is kept in
  `data-full-text` so resizing can restore the complete name.
- **The teal vim pill is this same 2-line label box** (sized by the label's
  line box — glyph + symmetric ~8px leading — never the card's highlight box).
  It only translates; it is never resized. Full pill invariant in §5.

The glyph ratio is cached by font family. Label widths are cached by family,
size and text. `measureNames()` measures missing labels together in a hidden
container. Only labels that exceed their allowance need a second batch of
prefix measurements. Font readiness, completion and failure clear both caches.

Each taxonomy list has a `WeakMap` entry for its width, column count and
number of cards. Resize events share one animation frame and skip alignment
when these values match and text measurements are still available.
Attaching a section forces a fresh alignment and reuses cached text widths.

## 3. Divider rhythm

Dividers `[data-home-archive-divider]` / `[data-home-tag-divider]`:
`border-top: 1px #9acfbf`, `margin: 8px 0`. On posts they are revealed by JS; on
taxonomy cards each card shows its divider at the top.

> **INVARIANT — vertical alignment**: a taxonomy card's content (visible text
> extent) is vertically **centered between its own divider (above) and the next
> card's divider (below)**, with gap = **GAP = 13px** on both sides.
>
> **The reference axis is the dividers — never the card box.** A card is
> necessarily asymmetric (the divider stack ≈ 17px at the top, variable padding
> at the bottom). Centering anything on the card box breaks the rhythm; this was
> a real regression (the vim highlight briefly centered on the card instead of
> the dividers).
>
> `align()` in `assets/site-scripts.js` measures the actual
> text extent and re-balances `paddingTop`/`paddingBottom` to hit GAP. The CSS
> `padding: 8px 0` on `.tag-card-content` is only the no-JS baseline.
>
> **Single source**: `GAP` and `PAD` are defined once as `TAXONOMY_DESIGN` at
> the top of `assets/site-scripts.js` and shared by `align()` and `taxMeasureBounds()`
> — never redefine them inline in either function.

### Three content cases

- **1 line** — the title is vertically centered on the drop-cap tag
  (`translateY`). Content extent = tag box (top = tag top, bottom = tag bottom).
- **2 lines** — tag = exactly two title lines, so the extent = tag box.
- **3+ lines** — extent top = tag top, extent bottom = last title line.
- **Column-end card** (no next divider in its column): only the top gap is
  pinned to GAP; the bottom padding is left as-is.

## 4. Vim navigation — a three-level tree

The site is a horizontal tree, navigated with one right hand:

```
Level 1  site nav    (home title first, then Posts/Tags/Categories/Series/About)
Level 2  the page    (posts list, taxonomy term post list, or taxonomy cards)
Level 3  card titles (tags/categories/series — inside a card)
```

A taxonomy **term** page such as `/tags/c++/` uses the same list cursor and
pager as home and posts. The theme's `_default/taxonomy.html` renders each
article as a `[data-home-post-item]` row. The overview pages use cards.
The notebook site shows tags in two columns and categories and series in one.

- `j` and `k` move between siblings. With no selection, either key starts
  at the first item. The ends of a list never wrap.
- `h` moves from a title to its card, or from a first-level list or card to
  the navigation. On an article or a term page it follows the parent
  relationship described below.
- `l` enters the selected section, descends into a card's titles or opens
  a selected article.
- `gg` and `G` select the first and last item at the current level.
- `Enter` opens the selected item. On a card it opens the term page, while
  `l` selects the first title inside the card.
- `,` and `.` page through home, posts and term lists. On an article they
  follow the previous and next links in the footer when available.
- In an article, lowercase `o` toggles Object Navigation. In this mode
  `j` and `k` select blocks, `Enter` or `l` toggles a selected disclosure,
  and `Esc` returns to continuous reading. The fast scroll keys `d` and
  `u` work in either mode.
- A single unmodified lowercase `r` stops keyboard motion and calls
  `location.reload()` on the committed address. During a preview,
  `pagehide` saves the view from before entering the navigation. A held key,
  text input or IME composition cannot trigger another reload.
- `/` opens full-text site search on lists and articles, preserving Zen Mode.
  In articles `?` searches backward in the current text. When site search is
  disabled, `/` searches forward in the current text.
  Entering the navigation rail restores the two-column layout.
  Leader keys are `gh` , `gp` , `gt` , `gc` , `gs` and `ga` .
- `Esc` in the nav cancels the preview and restores the position from
  before entering the nav. In a card's titles it returns to the card.
  In a list or on a card it clears the cursor.
- `Ctrl+C` copies selected text. With no text selected it exits Vim mode,
  cancelling any temporary navigation preview.
- **RSS is not in the nav.** It lives in the **aside** as a social-style icon
  (`layouts/partials/svg/rss-line.svg`, shown via the same `social-follow`
  group as the other `[params.social]` links). Clicking it is **not a link** —
  it **copies the feed's XML to the clipboard** (a delegated `[data-rss-copy]`
  handler in `assets/site-scripts.js` fetches the feed and writes it via
  `navigator.clipboard`, with a brief teal/red colour flash for
  success/failure). The feed URL is `site.Home.OutputFormats.Get "RSS"`
  (`/index.xml`).

### Vim return — h on a leaf restores where it came from

Opening an article from a list or card stores the source view in
`sessionStorage` under `tokiwa.vimReturn` . On arrival, `loadNavigation()`
checks that the saved link matches the article and attaches the source to
that article's history entry in `history.state.tokiwaSource` .

Pressing `h` or clicking Back calls `returnToSource()` . It opens the source
path and passes the saved view to that page for restoration. When an
article has no saved source, `h` selects the site title and Back opens home.
A term page always has a parent. For example, `taxonomyFromTermPath()`
maps `/tags/c++/` to the C++ card under Tags. A saved overview position is
used when it refers to that card.

### Section memory and browser history

Home, Posts, Tags, Categories, Series and About each have a real address.
For example, opening or reloading `/posts/` starts with the Posts document
that Hugo generated. The legacy home query `/?to=/posts/` redirects to
`/posts/` . The routes in `assets/site-scripts.js` determine which same-origin
destinations can share the current document.

**Two kinds of memory** keep the latest location in a section separate
from the location in an earlier browser visit.

| Scope | Stored key | When to restore |
| --- | --- | --- |
| Section | `tokiwa.section:<path>` | Enter a section again from another section |
| Visit | `tokiwa.visit:<id>` | Reload, Back or Forward to that exact visit |

`rememberView()` saves both records in tab-local session storage, with an
in-memory fallback when storage is unavailable. The history entry holds
the visit key in `history.state.tokiwa` . If the reader visits Posts, Tags
and Posts again, moving in the second Posts visit leaves the first visit's
position intact. Pressing Back twice restores that first position.

- `captureView()` records the visible path and document scroll position.
  For a list it also records the page, the row index, the article link and
  the list's internal scroll position. When no row is selected, the first
  visible article anchors the page without creating a keyboard selection.
- `restoreList()` looks up the article across all rows and shows its current
  page. A change in window size can move the same article to another page.
  The saved page and row indices provide a fallback if the link is missing.
- `restoreCard()` looks up the term path and the selected title's link,
  falling back to their indices. A restored title also reopens its parent
  card. `restoreView()` restores scrolling and reveals an offscreen cursor.

A confirmed section change creates one history entry with `pushState()` .
The initial visit uses `replaceState()` . Page turns and temporary previews
leave history unchanged. On `popstate` , `restoreHistory()` restores the
destination's title, pane and visit record, falling back to section memory.
If a reload has emptied the section cache, the browser reloads the destination
in that same history slot. The `pagehide` and `pageshow` handlers preserve
the committed view across full navigations and browser cache restores.

### Nav live-preview (first-level pages)

`committedPath` identifies the section in the address bar. `effectivePath`
identifies the visible pane. The two can differ while previewing. Stored
paths have no query, fragment or trailing slash except for the root `/` .
The site title links to `/` and menu entries use the corresponding section
paths. Search results are excluded from the nav cursor's sibling list.

1. **Enter the nav.** `navEnter()` captures the current view as `originView`
   before moving the cursor to the rail. The committed section keeps its
   `aria-current` marker while the teal cursor indicates the preview.
2. **Preview.** `j` , `k` , `gg` and `G` swap the main and footer together.
   The pane shows the section's remembered page and scroll position while
   the cursor stays in the nav. The address, document title and history
   remain unchanged. Repeating a key at the edge preserves the current pane.
3. **Confirm.** `l` , Enter or a plain menu click commits the selected
   section. `commitSection()` updates the title and section marker and
   restores the destination's saved view. When entering from the nav with
   no saved selection, it selects the first available row or card.
   Confirming the current section reuses its existing history entry.
4. **Cancel.** `Esc` invalidates pending requests, restores the committed
   pane and reapplies `originView` with its page, selection and scrolling.
   Entering Zen from the nav also cancels a pending preview.

A plain click on a row or card in a different preview commits that section
before opening the child. Modified clicks retain browser behavior. The
shortcuts `gh` , `gp` , `gt` , `gc` , `gs` and `ga` commit their destinations
in place from first-level sections. From an article or term page they open
the destination directly. Article and term pages have their own documents.

`readPane()` saves the child nodes of the main area and footer, the title,
path and single-screen flag. The per-document `previewCache` holds the six
first-level sections. `applyPreview()` detaches the old list and moves the
destination nodes into the existing shell with `replaceChildren()` . A return
visit preserves node identity, event listeners and list measurements.
Disclosure formatting and CJK spacing run once per entry before layout.

`prefetchFirstLevel()` starts after the first frame and fetches one missing
section at a time with low priority. Idle callbacks have a 750 ms timeout,
with an 80 ms timer fallback. A hidden document pauses the queue. Data
saving and 2G connections disable background fetching. Prefetch, preview
and confirmation share `pendingPreviews` by path. Only the latest
`previewRequestId` can replace the pane. A failed preview leaves the current
pane in place. A failed confirmation opens the section URL directly.

### Navigation motion

`assets/frame-clock.js` provides `window.tokiwaFrames` for navigation,
continuous reading and Object Navigation. During interactions it samples
`requestAnimationFrame()` intervals and selects a target of 144, 120, 60,
50 or 30 Hz. Each sample window drops the longest interval. A higher
target requires several consecutive windows of faster callbacks. Sampling
stops when idle or hidden. Actual frame delivery depends on the browser
and the work needed to render the page.

CSS transitions and Web Animations keep their native timelines. When
callbacks arrive faster than the target, browsers that support `linear()`
use the original easing curve sampled at the target cadence. Scrolling
and key repeats use elapsed time and limit catch-up after a stall.

`assets/navigation-motion.js` applies cursor and content transitions after
the navigation state changes. A new action can interrupt a running transition.
`assets/reading.css` controls hover feedback.

| Action | Duration | Visual change |
| --- | --- | --- |
| Link hover | 100 ms | Color and underline |
| Move the keyboard cursor | 120 ms | A single highlight slides to the next item |
| Select a block while scrolling | 180 ms | The highlight moves with the viewport |
| Preview a section | 140 ms | Content enters from 4 px to the right |
| Turn a page | 180 ms | The list enters from 12 px to the right or left |
| Enter or return | 200 ms | Content enters from 10 px to the right or left |

The moving highlight follows the measured selection rectangle. Wrapped
titles and jumps over 180 px use the native highlight immediately. Article
objects allow jumps up to one viewport height. Their temporary highlight
uses document coordinates and stays attached while the viewport scrolls.
Scrolling clears the other temporary highlights. Resizing clears all of
them. Pane transitions animate the children of `main` so the pane's own
Zen transform stays intact.
Reduced motion skips these transitions, including the hover effect's timing.

### Keyboard focus and cursor movement

While the navigation cursor is active, `j` , `k` , `gg` and `G` move that cursor.

Keys come from the keyboard via `e.key` — except `,`/`.`, which match the
physical key via `e.code` (a Chinese IME emits `，。` through `e.key`, so only
the physical position is reliable there). All keys are guarded by
`e.isComposing` / `keyCode === 229` so IME composition never hijacks vim — an
IME that is merely enabled (not composing) still reports the physical key.

The model is the same as vim-like file managers (ranger / yazi) and TUI apps:
`j`/`k` siblings, `h` parent, `l` child, `Enter` open — a deliberately familiar
mental model for vim users.

Moving the mouse keeps the `vim-active` highlight. Hover feedback and normal
clicks remain available. `enterVim()` blurs the focused element to clear any
lingering focus style from a previously clicked link.

Holding `j` or `k` with a navigation or object cursor moves immediately, then
advances once per `LIST_REPEAT_MS` interval (180 ms) using animation frames.
Releasing the active key stops the movement. When reversing direction,
releasing the previous key leaves the new direction active. Losing window
focus stops movement and clears incomplete leader sequences.

At either end of a taxonomy overview, the selected card stays highlighted.
Pressing `k` on the first card scrolls the rest of the way to the top.
Pressing `j` on the last card scrolls to the bottom.

All five cursors share `makeCursor()` in `assets/site-scripts.js` . Each cursor
supplies its siblings through `items()` . The article cursor uses `planMotion()`
before the highlight changes. The other cursors use `onSelect()` afterwards.

| pane          | items()                                  | highlight         |
| ------------- | ---------------------------------------- | ----------------- |
| site nav      | `navItems()` (cached, re-query if empty) | pill              |
| posts list    | `visibleItems()` (live)                  | measured overlay  |
| cards         | `taxCards()` (live)                      | measured overlay  |
| card previews | `taxPreviews(active card)` (live)        | title pill inside the card overlay |
| article       | visible top-level blocks (cached)        | block tint and optional outline |

`move()` and `jump()` use the active cursor chosen by `activeCursor()` in
priority order of nav, article object, card title, card and list.
Movement stops at each end, with the card scroll behavior above.
`h` enters the nav from a first-level
list or card. Within a card, `l` selects the first title and `h` returns
to the card. `exitVim()` clears all cursors and stops active motion.

`isReading()` uses the presence of `article .c-rich-text` in the original
document. Only `single.html` renders that combination. A section preview
can replace the contents of `main` without changing the reading mode.
An article always opens in a separate document. Its scrolling and block
selection are described in §8.

The article header uses `page-header.html` for the title, TOC and Back
link. Article headers have no menu or search box. The Back link uses
`window.tokiwaArticleBack()` and shares the saved-source behavior of `h` .

### Search and keyboard focus

The compatibility setting `params.fuse` enables full-text site search.
The home JSON output indexes regular pages in the current build. It includes
the title, description, tags, categories, series, path and complete text,
including code and disclosure bodies. The template strips copy buttons,
language badges and margin note numbers, then decodes HTML entities.
Search ignores case and requires every whitespace-separated term to match
the same page. Title matches rank first. All matching pages are available,
with matching text marked in the excerpts.

The first focus in either search field requests the index. Once the index
arrives, only the current query runs. A dismissed search stays closed.
The input method owns keystrokes during composition.

The top panel uses one square-cornered frame with a field, current position,
result count and close button. Results scroll inside the panel. Arrow keys
select a page. Enter locks the query, `n` and `N` cycle through pages and
Enter opens the selection. Press `/` to edit again or `Esc` to dismiss.
The rail field in `site-navigation.html` keeps a separate, scrollable list.

For a body match, the `#tk-find=` fragment carries the query to the article.
A match on the current page calls `jump()` directly. Article search highlights
the match and lets `n` and `N` move among occurrences.

Article search builds text runs lazily and paints DOM ranges. `Sneak` reads two
characters and can use Microsoft double-pinyin initials. Both motions share a
scroll destination and synchronize the object cursor only on confirmation.
Margin notes and their lines sit inside the moving article, outside its text
index. Both desktop layouts use the same width measured for the centered
article. The viewport clips the right edge in two-column mode. The same
cards slide fully into view with the text in Zen Mode. Activating a clipped
note opens it beside the marked text until dismissal.

## 5. Highlight (vim cursor) — align to dividers

- Drawn as a `::before` overlay (`z-index: -1`), positioned with
  `--hl-top` / `--hl-bottom` set by JS (`taxMeasureBounds`).
- **INVARIANT**: on taxonomy cards the highlight must mirror the divider rhythm.
  `taxMeasureBounds()` measures the own divider's offset from the card top
  (`divLine`) and places the box `GAP − PAD` from each divider, where `PAD = 2`
  is the highlight's breathing room beyond the content's own gap → **11px** from
  each divider (the next divider sits at the same offset below the card's bottom
  edge, since consecutive pins are flush and share the divider CSS). This makes
  the box **identical for every card** regardless of content height, and keeps
  the divider lines outside the box. Do not re-introduce card-box centering.
- Home/posts use the same overlay pattern on `[data-home-post-item]`.
- **Fonts stay original while moving**: the teal overlay is the only cursor
  indicator during j/k — element fonts never change colour. The card carries
  its box AND its tag label carries a teal pill (the second-layer highlight)
  while the card is selected; the preview TITLE keeps a teal pill while the
  cursor is on it. Only `l` to the next layer changes things (below).
- **The pill is the LABEL's own box — sized by the label, never by the box**
  (`syncTagPill()`). The teal pill is the tag label's 2-line box (label glyph +
  symmetric ~8px leading), so it is always **52px** — the label's line box
  (`2 × --list-line-height`). **INVARIANT: the pill is never resized. DO NOT
  stretch it to the highlight box.** The earlier "stretch + top-align" version
  made the pill's top equal the box's top while its bottom poked below the
  box's bottom — inflating the link changes the label's line-box layout, so the
  top computed from the stale natural position was wrong, and the pill was no
  longer centered. The pill only ever **translates** (a pure vertical offset),
  never changes size.
- **The pill translates to center on the highlight box ONLY while the titles
  stay BESIDE the label (1–2 lines).** For a 2-line card the box is only a few
  px taller than the pill, so the shift is tiny; 1-line and 2-line both center
  (their titles never run below the label, so the pill cannot collide with
  them). **For 3+ lines the pill keeps its natural position ON the label** — the
  titles then wrap below the label, and centering a small pill on a tall box
  floats the tag name over those titles (a real regression the user rejected;
  `syncTagPill()` detects it by comparing the titles' bottom to the label's
  bottom and skips the translate). The shift is applied to `.tag-label` (the
  pill's container), not the `<a>`: `.tag-label`'s `overflow:hidden` would clip
  a relatively-offset link whose background pokes below its box, and a relative
  offset never reflows the titles. Deselection (moving to another card) and
  vim-exit reset the shift.
- `updateNavCurrent()` marks the committed section in purple-red while
  the cursor is outside the nav. The home title retains its normal color.
  An exact match sets `aria-current` to `page` . A parent section on a term
  page uses `location` .
- Descending into a card adds `preview-open` . The card label turns
  purple-red and loses its teal pill. Ascending to the card restores the
  label's original color and pill.

## 6. Templates and browser assets

### 6.1 Shared bundles

`layouts/partials/theme-assets.html` uses Hugo Pipes to concatenate, minify
and fingerprint three resources. Both the base template and the script
loader call the same cached partial. The output names below precede
minification and fingerprinting.

- `tokiwa/layout.css` starts with `static/css/tokens.css` , then the
  stylesheet named by `data/webpack_assets.json` under `static/dist/`
  and finally `assets/layout.css` .
- `tokiwa/reading.css` combines `assets/reading.css` and `assets/details.css` .
- `tokiwa/site.js` loads `assets/frame-clock.js` before
  `assets/navigation-motion.js` and `assets/article-title.js` .
  Locales other than `en` include
  `static/lib/pangu.min.js` before the final `assets/site-scripts.js` .

`layouts/_default/baseof.html` loads the layout bundle before custom CSS
and the reading bundle after the font and code styles. This keeps the
cascade consistent across section swaps. It preloads the site script.
`layouts/partials/site-scripts.html` executes it after the page markup
and includes the optional script from the webpack manifest only when
the file has content.

`assets/site-scripts.js` handles navigation, visit memory, pagination,
card layout and reading interactions. It runs `prepareDetails()` and
CJK spacing before initial measurements. `window.tokiwaMotion` handles
navigation movement and `window.tokiwaTitle` handles the article heading.

### 6.2 Page-specific resources

`layouts/partials/resource-content.html` returns rendered body content for
individual pages, sections other than Posts, and taxonomy overviews. The
home list, Posts archive, term lists and 404 page omit their Markdown bodies.

- `code-theme.html` includes the deferred TextMate script only when the
  rendered body contains a `code` element. This includes inline code and
  plain-text fences, which still need the copy handler.
- When math is enabled, `math.html` checks for potential delimiters outside
  elements ignored by KaTeX, including `pre` and `code` . A match loads
  the KaTeX stylesheet, renderer and auto-render extension.
- With `params.fuse` enabled, `theme-assets.html` bundles
  `assets/site-search.js` into the fingerprinted list and article scripts.
  `site-scripts.html` supplies the home JSON URL. No Fuse.js download is needed.
- `layouts/_default/_markup/render-image.html` defaults the first Markdown
  image to eager loading with high priority and subsequent images to lazy
  loading. It preserves explicit attributes and supplies dimensions when
  local image metadata is available. SVG dimensions require explicit
  pixel sizes. A viewBox alone supplies no intrinsic pixel dimensions.
  For local PNGs wider than 768 px, the hook can generate `srcset`
  candidates at 768, 1536 and 2304 px, stopping at the original width.
  The original URL stays in `src` . For bundled images, `params.density`
  sets the number of source pixels per CSS pixel, defaulting to one.
  Keep candidate descriptors in actual file pixels. Limit displayed width
  to the logical image width, the available column and the width implied
  by 75% of the viewport height. Use the same bounds in `sizes` for
  selection before layout. The desktop pane occupies 70% of the inner
  shell up to 63 rem. Explicit dimensions, inline styles, `srcset` or
  `sizes` suppress automatic candidate generation.
  Preserve high-bit-depth PNGs and files marked for HDR, color profiles,
  gain maps or animation. Use `?hdr=true` to explicitly retain original bytes.
- The `hdr` shortcode gives a single `picture` two sources. The browser
  selects the HDR candidate only if its media condition and type match.
  Keep the SDR fallback and the source together when adding a caption.
  In supported browsers, HDR images and videos may use the full available
  luminance range while site colors stay unchanged.

### 6.3 Page templates

- `layouts/_default/baseof.html` owns the shell and browser title. Other
  pages append their `.Title` to the site title when available.
- The site's `layouts/_default/terms.html` renders the taxonomy overview.
  Tags use the two-column `.waterfall` layout.
- The theme's `layouts/_default/taxonomy.html` renders each term's posts
  as `[data-home-post-item]` rows inside `[data-home-posts-container]` .
- `layouts/partials/one-screen.html` selects the single-screen layout for
  home, Posts, About, term pages and 404. Both the body class and the
  default footer use this decision.

## 7. Footer — one shared home-pager

The `<footer data-home-footer>` block is unified: **home, posts and every
taxonomy term page** (tags / categories / series, e.g. /tags/c++) share the
home-pager. It lives as the baseof default, gated by the shared
`partial "one-screen.html" .` helper, instead of being duplicated in
`index.html`, `posts/list.html` and `_default/taxonomy.html`. Other page types
override the block: article → `page-footer` (prev/next + related + disqus, where
the disqus separator line + container are gated on `disqusShortname` so an
unconfigured site never shows two stacked `<hr />`s, and there is **no trailing
closing line** — the footer's content reaches its own bottom edge, so its
bottom sits at `--aside-gap` (the shell's `padding-bottom`; see §8), generic
list → `pagination`, about (`layouts/about/list.html`) →
a non-empty override rendering nothing — About is a fixed one-screen page with
**no footer**. Taxonomy overview (`terms.html`) renders nothing (the one-screen
condition is false; an *empty* `define "footer"` does **not** override a
`block` default in Hugo — only a non-empty one does, so keep the gating in
baseof). The one-screen 404 page uses an HTML comment inside its footer
override in `404.html` to suppress the default pager.

The pager's one-screen layout in `assets/reading.css` uses a five-column
grid with `first` and `prev` on the left, page numbers in the
flexible middle, `next`/`last` on the right — and **the arrows never move**.
Every grid cell is flex-centered, and the arrows' `-bottom-1` icon shift is
neutralized, so the page-number text and the chevrons share the same vertical
center. The page numbers are spread apart with `gap: 1.25rem` (the "too
concentrated" fix) and centered in the middle band. The `...` ellipsis (a
JS-built `li.page-item.disabled`) is recolored to the page-number teal
`#028760` (not the disabled gray) and given a `translateY(-0.25em)` optical
lift — the period dots sit on the text baseline while digits rise above it, so
the dots' ink center is ~0.25em lower; lifting them puts the ellipsis on the
digits' optical center. The `data-home-pager-hr` top line and the arrow SVGs
are the design constants — never restyle or move them.

**Article footer prev/next (`page-footer.html`):** the two anchors sit in a
`flex justify-between` row, each wrapped in an **always-present** `div` — a
missing neighbour renders an **empty box** on that side instead of collapsing,
so `justify-between` always pins the `data-article-prev` box to the far left
and the `data-article-next` box to the far right. The first (newest) article
shows only the left prev arrow at the left; the last (oldest) article shows
only the right next arrow at the right. Never merge the two wrappers back into
direct children of the flex row — a lone flex child loses the side it belongs
to.

**When the ellipsis appears** — During a layout rebuild, `computeMaxSlots()`
measures the pager width, reserves the four arrow columns and gaps, and
sets `maxSlots` between five and nine. Each slot allows for a two-digit page
number and the 1.25rem gap. Page turns reuse this limit.

`pageSlots()` shows all numbers while the page count fits. Above that
limit it keeps the first, current and last page visible. Near either end it
uses the space saved by an ellipsis for another number. The arrow columns
stay fixed through page changes.

`buildNumberButtons()` reuses the existing links while the displayed range
and total stay unchanged. One delegated click handler serves the arrows
and numbers. The current link uses `aria-current="page"` and displays its
number in underlined magenta. The status region announces the page
number and total. Disabled arrows leave the tab order. When a focused
number is replaced or an arrow becomes disabled, focus moves to the current
number. Enter on a focused pager link activates that link.

## 8. Fixed header, bottom bar and article reading

On every page — the one-screen pages (home / posts / term / about / 404), the
scrolling overviews (tags / categories / series) **and the article pages** —
the header is immobile and sits at the exact same spot, so switching pages
never shifts it. The shell's top padding and the header's sticky top are both
`--chrome-top` (applied to the shell on **every** page now, articles included),
so the header's natural position equals its sticky top and it never moves
while scrolling. On the one-screen pages the header is plain static (they
never scroll); on the scrolling pages — including articles — it's sticky with
top = the same offset. `--chrome-top` **equals** `--aside-gap` (`--chrome-top:
var(--aside-gap)`) — the header's gap from the top and the aside's gap from the
bottom are the exact same single value (34px), so the top and bottom chrome are
perfectly symmetric and always stay in sync. The bottom bar keeps the same
`--aside-gap` rhythm: on
the one-screen pages (home / posts / taxonomy term pages) the aside and footer
are `position: fixed; bottom: var(--aside-gap)` via `pinBottomRails()`; on
about / 404 the same spot is reached with the flex layout + the `bottom: auto`
guard (below), since the fit machinery never runs there; on the scrolling pages
the aside is `sticky` at the same bottom gap. The footer is
only ever pinned on the one-screen pages — on articles it flows right after
`main` (in the right column), and its bottom edge lands at `--aside-gap` when
scrolled to the end (the shell's `padding-bottom: var(--aside-gap)`), matching
the first-level pages. The header used to be `position: sticky; top: 0` on
articles, but now it is sticky at `--chrome-top` like every scrolling page, so
the site title ("笔记本子") never moves. **The site title is an `h1` on the
article header too** (`page-header.html`), so it is the exact same size as on
every other page — and the article title carries `.article-title`, which steps
one Tailwind size above `h1` (`2.25rem` mobile / `3rem` on lg) so it stays the
dominant heading. Net effect: "笔记本子" is pixel-identical in size and
position on every page.
> **About and 404 are one-screen but the fit machinery never runs there** (they
> have no posts to paginate, so `boot()`'s `capture()` fails and
> `pinBottomRails()` never pins the aside). The aside would then fall back to
> its scrolling-page `position: sticky; bottom: var(--aside-gap)`, and on short
> content that sticky bottom offset lifts it a full `--aside-gap` (34px) above
> where home / posts put it. Guard: `body.home-one-screen aside[data-home-aside]
> { bottom: auto !important }` drops the sticky bottom on one-screen pages so
> the flex layout (`align-self: end` + the shell's `padding-bottom`) pins the
> aside at the same spot on home / posts / about / 404 alike.

Home, posts and term pages calculate their first layout synchronously so
a section can restore its position as soon as it is shown. Font loading
completion or failure, list content changes and resizing schedule
`buildPagesByHeight()` . Repeated requests share one animation frame.

`captureLayout()` keeps a `WeakMap` entry for each list container. The row
measurements depend on list width, root font size, archive label size,
font revision, row count and whether the entire main area must scroll.
A mutation observer invalidates them on text or child changes, excluding
the archive's own year labels. When only the available height changes,
the pager recomputes breaks from stored heights. Reattaching the same
nodes with unchanged geometry also reuses the page ranges.

- `pinBottomRails()` fixes the aside and footer at `--aside-gap` using their
  untransformed horizontal positions. The inline bottom offset takes
  precedence over the one-screen aside guard. `observeRail()` measures the
  aside with a resize observer. The header and main area reserve 12 px of
  clearance above the aside and footer independently. At desktop heights
  up to 440 px, menu line spacing contracts before the rail scrolls.
- `measureRows()` reads all home or term row heights in one pass.
  `measureSummaries()` fits
  as many rows as possible with a minimum gap of 1.25rem, then shares spare
  space between rows up to 2.5rem. The final page caps the gap at 2rem.
  The last row has no extra trailing gap.
- The archive aligns year and date columns across all pages. Each page
  shows the year and divider on its first row and whenever the year changes.
  `archiveHeights()` reads the differences between consecutive row bottoms
  in two batches, first with every row marked as a page starter and then
  with only year changes marked. This includes divider margins.
  `measurePages()` combines the first-row and continuation measurements
  in memory, using the same four-pixel allowance on each page.
- An oversized row gets its own page with internal vertical scrolling.
  If the heading leaves less than 48 px for the list, the entire main area
  scrolls as one page. This keeps both the heading and the rows reachable.
- `turnPage()` handles keyboard and mouse paging. `renderPage()` updates
  the old and new ranges and keeps the selected row number, clamped to the
  last row on a short page. `openActive()` checks visibility before opening
  an article. Repeated resizing follows a stable article anchor, preferring
  the active cursor, so intermediate page breaks do not move the reader
  progressively toward the beginning of the list.

### 8.1 Article headings

An article uses the title in the rail or the in-flow Zen title described
in §12. The rule for `body.is-article .c-rich-text h1` hides every level-one
Markdown heading in the article body. Level-two headings remain visible.

### 8.2 Native disclosures

`layouts/shortcodes/details.html` renders native `details` and `summary`
elements. A positional title or named `summary` supplies the question.
Named `label` supplies an optional badge and `open=true` expands the block
on first display. Missing titles default to “展开详情”. The title and badge
are plain text. Only the outermost nested shortcode calls
`.Page.RenderString()` in block mode, preserving code fences with blank
lines, list nesting and math delimiters.

`prepareDetails()` handles disclosures whose first element is a `summary` .
`formatSummary()` uses an explicit `.details-label` first. In plain text,
two to four Chinese characters followed by an ideographic space and a
question also produce a badge. The question wraps in its own column.
An unlabelled action title can pair “展开” with “答案”, “详情”, “计算结果”,
“步骤”, “解答”, “示例” or “代码”. It uses “收起” when open, both on first
display and after a native toggle. Other questions and rich summaries
keep their wording.

`assets/details.css` separates adjacent blocks with one rule and puts the
state arrow on the first line. The `.details-body` wrapper groups the answer
beside a vertical rule. Browsers with intrinsic size transitions reveal
the answer over 230 ms with horizontal overflow left visible for tables
and code. Reduced motion keeps the native open and close behavior.

### 8.3 Continuous reading

`readStart()` schedules scrolling through `window.tokiwaFrames` .
`advanceReading()` integrates elapsed time so speed stays independent of
the display's refresh rate. The `j` and `k` keys scroll down and up at
420 CSS px/s after a 36 ms ramp from half speed. The `d` and `u`
keys run five times faster. Reduced motion skips the ramp.

Rounding cumulative distance to device pixels preserves fractional
movement across frames. Limit catch-up to 40 ms or two frame periods,
whichever is longer. Releasing a key completes a short tap
with a minimum distance of about 7 CSS px, or 35 CSS px at high speed. Reversing
direction, losing focus or pressing `Esc` cancels the old motion immediately.
`gg` and `G` jump to the top and bottom of the page.

### 8.4 Object Navigation

`createObjectCursor()` indexes the direct children of `article .c-rich-text`
on entry with `o` . It skips hidden and zero-height elements, separators,
scripts, styles, links to resources and templates. Each list, table,
figure, code block or disclosure stays a single object. Changes to the
direct child list invalidate the index. Leaving with `o` or `Esc` clears
the selection and disconnects the observer.

The initial selection is the first block whose bottom crosses a reading
line 18% down the viewport, capped at 96 px. At the top of the document
the line is at zero. The cursor finds that block by binary search.
`j` and `k` then move one block at a time. The highlight uses a background
and shadow without changing line breaks. Tables, figures, preformatted
blocks and disclosures also get an outline.

`planObjectScroll()` reserves 13% of the viewport height at either edge,
capped at 88 px. It measures the selected block and its next neighbour
before changing the highlight. When the viewport needs to move, the
highlight and scroll share one curve over the 180 ms repeat interval.
The shared clock advances the scroll by elapsed time within that interval.
Looking ahead lets consecutive moves carry speed across block boundaries.
Between selections the scroll uses the stored plan without measuring
block geometry again. Reduced motion makes the scroll immediate.

Releasing the key stops scrolling if the target already fits with 18 px
to spare above and below. Otherwise `followObject()` completes the remaining
distance over 120 ms. Wheel or pointer input and `d` or `u` interrupt the
follow scroll. If manual scrolling moves the selection out of sight, the
next step picks up at the reading line. The `gg` and `G` commands select
the first or last block as they jump.

On a selected `details` block, `Enter` or `l` toggles its native `open`
state once per press. A focused link, button or summary keeps its own
`Enter` action. The `h` key clears the object cursor before returning
to the parent page.

### 8.5 Table of contents

`connectContents()` fits the desktop table of contents between the article
title and the aside, reserving space for the Back link. With less than
26 px available it temporarily hides the contents. The clover button and
`za` share the tab's `tokiwa.tocOpen` preference and a 220 ms transition.

The active section changes as a heading passes 120 px from the top.
The first heading also covers the introduction. A binary search finds
the active heading and caches the section's document coordinates. Scrolling
within those bounds needs no heading measurements. Article resizes, image
loads and disclosure toggles invalidate the bounds. Headings in closed
disclosures stay out of the search until the disclosure opens.

Viewport, font and layout changes also request a new height calculation.
Pending updates share one animation frame. Only an overflowing contents
pane scrolls to centre its active link, leaving the article in place.

## 9. Color system — design tokens

Every color the theme uses is defined **once, by name**, in
`static/css/tokens.css` (`:root { --<name>: <value> }`) and referenced
everywhere as `var(--<name>)` . The shared `--block-shadow` defines the two
shadow layers used for article images, code blocks and annotation cards.

**Naming**: colors that already had a name keep it — `--eucalyptus-300/400/600`,
`--gray-*`, `--red-600`, `--medium-red-violet-400/600`. Colors without a
prior name got functional names: `--teal-hover`, `--teal-dark`, `--teal-pale`,
`--teal-faint`, `--color-*`.

The full palette, grouped by **where each color appears** (scenario). Each
table lists: the original scale name it came from (if any) · the design token ·
the hex value · what it is used for.

> **Pairing model.** Interactive colors come in NORMAL ↔ HIGHLIGHT pairs —
> the link pair (9.3) and the magenta pair (9.6). Vim highlight is a separate
> translucent pair (9.8). Scale/functional colors (decorative, borders,
> backgrounds, text hierarchy, status) are not pairs. A token with zero
> `var()` references is dead — delete it.

#### 9.1 Page chrome — backgrounds & surface

| Original | Token              | Hex       | Use                |
| -------- | ------------------ | --------- | ------------------ |
| gray-50  | `--color-bg`       | `#F7FAFC` | page background    |
| white    | `--color-surface`  | `#FFFFFF` | cards / white      |
| gray-100 | `--color-gray-100` | `#EDF2F7` | light gray surface |

#### 9.2 Text hierarchy

| Original   | Token                | Hex       | Use                         |
| ---------- | -------------------- | --------- | --------------------------- |
| gray-700   | `--color-text`       | `#000000` | body text                   |
| gray-600   | `--color-text-muted` | `#718096` | secondary text              |
| gray-400   | `--color-text-faint` | `#A0AEC0` | placeholder                 |
| — (custom) | `--color-heading`    | `#01513A` | h1/h2 headings (deep green) |

#### 9.3 Eucalyptus teal — link pair (NORMAL ↔ HIGHLIGHT)

| Original       | Token              | Hex       | Use                                                            |
| -------------- | ------------------ | --------- | -------------------------------------------------------------- |
| eucalyptus-600 | `--eucalyptus-600` | `#028760` | **link normal**, emphasis, strong/b, tag underline, RSS copied |
| —              | `--teal-hover`     | `#49BEB7` | **link hover/focus**, table borders, placeholder, clover hover |

#### 9.4 Eucalyptus teal — decorative scale

| Original       | Token              | Hex       | Use                                                            |
| -------------- | ------------------ | --------- | -------------------------------------------------------------- |
| eucalyptus-400 | `--eucalyptus-400` | `#4EAB90` | ❧ separator, list bullets, TOC, labels                         |
| eucalyptus-300 | `--eucalyptus-300` | `#9ACFBF` | dividers (hr, tag divider), pagination active, gradients       |
| —              | `--teal-pale`      | `#B6E5E2` | borders + inline-code tint (**absorbs old slate-300 #CBD5E0**) |

#### 9.5 Text selection

| Original  | Token          | Hex       | Use                                                       |
| --------- | -------------- | --------- | --------------------------------------------------------- |
| java-700  | `--teal-dark`  | `#2C726E` | `::selection` background (behind selected text)           |
| java-100* | `--teal-faint` | `#EDF9F8` | `::selection` text color (also the pale teal tint in 9.1) |

\* `java-100` appears in a theme comment only; no utility class is generated for it.

#### 9.6 Magenta pair (NORMAL ↔ HIGHLIGHT) — current page / tag / vim descent

| Original              | Token                     | Hex       | Use                                                                                |
| --------------------- | ------------------------- | --------- | ---------------------------------------------------------------------------------- |
| medium-red-violet-600 | `--medium-red-violet-600` | `#B23B83` | Category, current section, parent label, article tag hover and focus |
| medium-red-violet-400 | `--medium-red-violet-400` | `#D77AB2` | Article tag, category hover, index decoration |

#### 9.7 Status

| Original | Token          | Hex                   | Use                                           |
| -------- | -------------- | --------------------- | --------------------------------------------- |
| red-600  | `--red-600`    | `#DC2626`             | RSS copy **failed** state (the only true red) |
| blue-500 | `--focus-ring` | `rgba(59,130,246,.5)` | focus outline                                 |

#### 9.8 Vim highlight — translucent, separate pair

| Original             | Token              | Value                | Use                            |
| -------------------- | ------------------ | -------------------- | ------------------------------ |
| eucalyptus-600 @ 7%  | `--highlight-soft` | `rgba(2,135,96,.07)` | j/k list & card cursor overlay |
| eucalyptus-600 @ 14% | `--highlight`      | `rgba(2,135,96,.14)` | tag / preview / nav / TOC pill |

#### 9.9 Code containers (per `params.codeScheme`)

| Scheme          | Token                     | Value                 | Use                          |
| --------------- | ------------------------- | --------------------- | ---------------------------- |
| quiet-light     | `--code-bg` / `--code-fg` | `#F5F5F5` / `#333333` | code block background / text |
| night-owl-light | `--code-bg` / `--code-fg` | `#FBFBFB` / `#403F53` | code block background / text |

`pre.tm-code` uses `var(--code-bg)/var(--code-fg)`. The token *colors inside*
the code (keywords, strings…) come from the VS Code theme JSONs — not from
these tokens (see §10).

> **INVARIANT — vim highlight is translucent.** The vim cursor and pills must
> keep their alpha (`--highlight-soft` 7%, `--highlight` 14%) so the text shows
> through. A tokenizer once flattened them to the solid `--eucalyptus-600` and
> the whole vim highlight turned solid — never replace a translucent token with
> a solid one.

**Consolidation**: three near-duplicate, low-use colors were merged into their
nearest palette member: `#027A56→#028760`, `#80D2CD→#9ACFBF`,
`#42ABA5→#49BEB7`; and `slate-300 #CBD5E0→#B6E5E2` (now `--teal-pale`). The
eucalyptus scale is 300/400/600 — 500 was an identical alias and is removed.

**Remaining near-pairs (kept — different roles, but visually close):**
- `--eucalyptus-300` (`#9ACFBF`, dividers) vs `--teal-pale` (`#B6E5E2`, borders)
  — two light teals, both used on hairlines.
- `--color-heading` (`#01513A`, headings) vs `--teal-dark` (`#2C726E`, selection)
  — two dark green-teals.

> **Build constraint** — Hugo reads the checked-in `static/dist/app.css`
> when assembling the layout bundle. Running the legacy webpack/Tailwind
> build can replace its token references with raw colours. Check these
> references against `static/css/tokens.css` before replacing the file.

#### 9.10 Margin notes

Pale yellow `--note-mark` highlights the annotated words. Only the inline
anchor carries a superscript number, using `--note-ink` . Margin cards and
popovers display the explanation directly on `--note-paper` with square
corners and `--block-shadow` . A solid one-pixel `--note-line` connects the mark
to the matching border at the first line of text. All three elements keep
their appearance on hover. Keyboard focus retains a visible outline.

## 10. Code syntax colors — VS Code themes

The colors *inside* code blocks (keywords, strings, numbers, comments…) are
**not** §9 tokens. They come from the real VS Code color themes — same grammar
+ same theme files + same resolution VS Code uses:

- Theme files: `static/lib/quiet-light.json`, `static/lib/night-owl-light.json`
  (the actual VS Code theme JSONs; pick one with `params.codeScheme`).
- Grammar: `static/lib/cpp.tmLanguage.json` (+ bash / python / cmake / x86_64
  in the same dir, listed in `static/lib/grammars.json`).
- Engine: `static/js/tm-highlight.min.js` — `vscode-textmate` tokenizes in the
  browser and resolves each token's scopes against the theme's `tokenColors`
  (most specific scope first, longest rule wins, later identical rule wins).
- Code blocks are emitted raw by `layouts/_default/_markup/render-codeblock.html`
  (`<pre class="tm-code" data-lang>`) and coloured by the engine at runtime.
- **Deepening knob** — the palette reads pale on the light `--code-bg`, so
  `code-theme.html` applies `filter: brightness(0.8) saturate(2.0)` to
  `pre.tm-code code` . This darkens the text and line numbers and increases
  saturation while leaving the background and badges unchanged.
- **Function hue** — the `entity.name.function` rule uses `#4EAB90` in
  `night-owl-light.json` and `#AA3731` in `quiet-light.json` before filtering.

## 11. Code block chrome — gutter, badges & square corners

The furniture *around* the code (line numbers, language label, copy button,
corners) is our own design, styled in `layouts/partials/code-theme.html` and
sized by the engine at runtime. Everything is square and borderless; the only
stroke is the block's teal border (kept from §9) sharpened by a 0-blur ring.

- **Line-number gutter** — VS Code style: each logical line is
  `<div class="tm-line">` with a fixed digit column `.tm-gutter` (numbers
  right-aligned, muted, `user-select:none`) + `.tm-line-code`. The gutter's
  width is `--tm-gutter-w`, measured by `tm-highlight` to the widest line
  number (so `1` and `100` never crowd the code); the gap to the code is a
  `margin-right` (NOT padding — the theme's global `box-sizing:border-box`
  would swallow a padding into the flex basis). The copy never includes the
  numbers because copying reads `code[data-src]` (the raw source captured
  before tokenizing).
- **Equal-width square badges** — language label `.tm-lang` (top-left) and
  copy button `.tm-copy` (top-right). Both use a translucent teal background
  (`rgba(73,190,183,.16)` ) and `--teal-dark` text, with no border or
  backdrop blur. They share one width `--code-badge-w` , set by
  `tm-highlight` to the widest of the label / `copy` / `copied` / `failed`
  text (≈ label width + 1rem padding), so names centre and `copied` never
  overflows. `pre.tm-code` has `padding-top:3.5em` so the chips float clear of
  the code with ~10px of air. Clicking copy writes `code[data-src]` to the
  clipboard and fires the **same "Copied!" burst as the RSS icon** — the
  label stays `copy` (the burst is the feedback), only a rejected write shows
  `failed` briefly. The burst lives in `assets/site-scripts.js` as
  `window.tokiwaCopyBurst` (single source, shared by RSS + code blocks).
  The label uses the language's **formal name**. The render hook reads
  `data/code-langs.yaml` via `hugo.Data` to map fence names (`cpp` → `C++`, `cmake` → `CMake`); unknown names
  fall back to the fence text, and `data-lang` keeps the short name so the
  engine can still look up the grammar.
- **Square corners** — `pre.tm-code` overrides the compiled corner radius with
  `border-radius: 0` . It keeps the teal border and uses `--block-shadow` .
- **Auto-hiding scroll indicator (normal-mode fallback)** — a code block
  whose content exceeds the pane stays pinned to the pane (the knife-edge is
  never broken in normal mode) and scrolls internally. The NATIVE scrollbar
  is hidden (`scrollbar-width:none` + `::-webkit-scrollbar{display:none}`) —
  a custom-styled `::-webkit-scrollbar` would draw a classic, always-visible
  bar that reserves ~8px of layout and disables Chromium's `overflow:overlay`
  auto-hide — and a themed bar (`.tm-scrollbar` in `assets/site-scripts.js` )
  replaces it: square, divider teal (`--eucalyptus-300`), **8px visible in a
  12px grabbable hit area**, shown on scroll / hover, faded out after ~1.2s
  idle, thumb sized by the pre's scroll position. It is **draggable while
  shown** (`pointer-events:auto` only then — drag the thumb to scroll, press
  the track to jump; hidden, it is `pointer-events:none` so it never blocks
  the code). The block also scrolls by wheel / touch / keyboard. This is the
  *designed* fallback — zen removes it entirely by spreading the block (§12).
- **Rainbow brackets** — matched `() [] {} <>` get a hue by nesting depth
  (VS Code's bracket-pair-colorizer). Six bracket slots `--br0..--br5`
  (§9, `tokens.css`) alias six named syntax tokens
  `--syntax-{purple,pink,blue,green,magenta,cyan}` — the single source, so
  the palette reads as named tokens and is retinted in one place — and are
  cycled by a stack that spans the whole block:
  an opener's colour = depth before push, a closer reuses its opener's index
  so the pair always matches. `tm-highlight` wraps each bracket char in
  `<span class="tm-br{n}">` (a child of the token span, so its own colour
  wins) and **skips brackets inside strings/comments** — detected from the
  token scopes — so a `'{'` in a comment or string neither colours nor throws
  off the depth. Palette: **two families alternate** so every nested level
  sits in the opposite family from its parent — even depths take the
  purple/blue/magenta family, odd depths the pink/green/cyan family, opening
  with the purple/blue family at depth 0. Two slots reuse existing tokens
  (`--syntax-green` = `--teal-dark`, `--syntax-pink` =
  `--medium-red-violet-400`); the rest are the theme's established cool hues
  (`#5D3FD3` violet, `#4876d6` blue, `#aa0982` magenta, `#0c969b` cyan) —
  then cycles.
- **Angle brackets** — `<`/`>` double as comparison & shift operators, so
  they need extra care. A bracket-looking `<>` is coloured only when either
  (a) the grammar marks it `punctuation.section.angle-brackets.*` (template
  definition / call / alias), or (b) it's an operator-scoped `<>` that
  *directly abuts an identifier* — `Name<…>` — because the cpp grammar misses
  `std::vector<int> v;` (it scopes those as `keyword.operator.comparison`).
  Spaced `a < b`, `<<` shifts and `->` arrows stay plain. A `>` matches the
  nearest `<` on the stack; a `<` farther than `ANGLE_MAX` (160 chars) without
  a `>` is retracted as a shift/redirection phantom. `#include <header>` is a
  special case: the grammar scopes the header as a string, but the `<`/`>`
  are the header-name delimiters, so they get an isolated pair at the current
  depth (never touching the nesting stack) — matching how VS Code visibly
  colours them.

## 12. Zen Mode

### 12.1 Layout and state

On desktop (768 px and up), `zz` switches between the split and a centred
reading pane. The shell (`data-home-shell` ) groups four layout regions. The
header and aside form the rail (`data-home-rail`). The main content and
footer form the pane (`data-home-pane`). The text column keeps its width.

`window.tokiwaToggleZen()` updates `html.zen` and the tab's `tokiwa.zen`
session setting. The head script restores the class before paint. The rail
is inert while hidden. Entering the navigation restores it. Top search keeps
the current layout. Leaving the desktop breakpoint exits Zen Mode. The `za`
shortcut controls the table of contents independently.

`untransformedBounds()` subtracts the current horizontal translation from
the rendered box. Both `pinBottomRails()` and `measureZenBounds()` use
these coordinates, including when a second toggle reverses a slide.
`--zen-shift` is the difference between the pane centre and the viewport
centre. The centred desktop shell is at most 98 rem wide, including
4 rem of padding on each side. The rail and pane share the inner width
in a 3:7 ratio, with the gutter inside the rail's right padding. At a
16 px root size, a full-width shell gives the rail 432 px and the pane
1008 px. Only the shell has a width cap.

The shell's `--pane-gap` controls the right padding of the rail and the distance
between the text and the left edge of the margin cards. The annotation layer
extends by this amount in both layouts. Each connector ends at that edge.

`layouts/_default/single.html` places a centred `[data-zen-title]` heading
above the article. It scrolls with the text and reserves 2.25rem of bottom
padding before the body. The rail heading stays in the layout while hidden
so the remaining rail content keeps its position.

### 12.2 Measurement and motion

`assets/article-title.js` captures the heading and article positions before
the split changes. Once the reading position is restored, a temporary
heading moves between the measured text centres over 300 ms. Single-line
titles use one copy. Wrapped titles crossfade between their two natural
line breaks. Each copy is hidden from assistive technology. If the Zen
heading is already above the viewport, the rail title fades near its
original position, keeping the paragraph in view clear.

Near the top, the article and footer move vertically together to make room
for the heading on entry and reclaim it on exit. Another `zz` reverses the
running timeline. Resizing, wheel input, leaving the page or pressing a
key other than `z` removes the temporary copies and shows the final layout.

`window.tokiwaFitContent()` handles initial layout, page swaps, resizes
and explicit toggles. It measures the direct parent's content box so a
list indent or quotation reduces the available width. A `WeakMap` caches
intrinsic sizes. Font loads invalidate the cache. A change inside a table
or code figure, including asynchronous highlighting, invalidates that
block. Table images trigger a new measurement on load. Closed details
are measured when opened. Pending resize and content changes share a
single animation frame.

Once the article start has scrolled out of view, `readingAnchor()` records
the row crossing the reading line and the fractional position within it.
Between tables it uses the bottom edge of the last table above the line.
`applyFits()` sets the final widths, margins and wrapping rules in one pass.
`keepReadingPosition()` corrects only the displacement left after browser
scroll anchoring. When no table supplies an anchor, the article start
provides the reference point.

Only an explicit toggle enables `html.zen-anim` . The rail, pane and title
move over 300 ms using `cubic-bezier(.25,.65,.3,1)` . The rail fades over
220 ms. For visible tables and code blocks that grow, `revealSpread()`
opens a horizontal clip from the original container edges over 300 ms.
Narrowing blocks fade in over 160 ms. Their widths stay fixed throughout
the animation, so cells reflow only at the start. A new toggle cancels
these effects and replaces the pending 340 ms cleanup. Cleanup refreshes
visible code scrollbars and the reading position in the table of contents.
Reduced motion skips these transitions.

### 12.3 Table Fitting

`measureTables()` places hidden copies in a shared, styled measurement
container. Each pass measures all tables together. The minimum wrapped
width also supplies the natural column proportions. Two further passes
measure the width needed for single-line headers and for single-line
cells throughout.

- A narrow table uses its full single-line width and stays centred
  (`.tbl-flat`).
- A wide table uses the available width. Where possible `.tbl-oneline`
  keeps the headers on one line while body cells wrap.
- Below the minimum wrapped width, `.tbl-fit` uses fixed layout and the
  measured proportions. Long identifiers may break inside their cells.

### 12.4 Table Spread

In Zen Mode, a table whose single-line width exceeds its container grows
toward both sides of the pane (`.tbl-spread`). Its width is capped at the
distance from the rail's left edge to the pane's right edge in the original
split (`--tbl-spread-max`). Table Fitting still applies at that width.
Tables that already fit keep their size.

### 12.5 Code-block Spread

`measureCode()` reads the natural width of the `code` child, including
the line-number gutter, then adds the padding and borders of `pre.tm-code` .
The scroll container retains its width throughout measurement. A short figure fills its
container. An overflowing figure (`.code-spread`) expands in Zen Mode
up to the same cap as a table. The pre scrolls internally for any
remaining overflow. The custom thumb tracks the available travel after
subtracting its own width.
