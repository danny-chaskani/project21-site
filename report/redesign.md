# Redesign — status and what's missing

Branch `redesign` (from `origin/master` 6c4a365). Local commits only, nothing pushed or merged.

## Done (stages 1–6)
| Stage | Commit | What |
|---|---|---|
| 1 | c30fc39 | Tokens, fonts (Plex Hebrew, Red Hat Display/Mono, woff2), logo and icons, base components, header (menu, cart, mobile hamburger) and footer from one source (`tools/partials`) |
| 2 | 1aab067 | New `products.json` (all live), homepage: hero, category tabs from data, to-scale frame drawings, material, how to order, packaging |
| 3 | 9625b47 | Static product pages `/lintel/<id>/` (built by `tools/build-products.mjs`), gallery with lazy 3D + AR, model picker, spec table, add to cart; old URLs forward; `sitemap.xml` |
| 4 | 528efac | Cart: `{id, qty}`, delivery/pickup, contact details, validation, summary, success screen, failure keeps the cart |
| 5 | 88cb893 | Contact page with subject; Worker accepts delivery and subject (and still accepts the live site's requests) |
| 6 | 31508b5 | OG on home and contact, robots.txt, removed the separate thank-you page |

## Checks (local server that behaves like GitHub Pages)
- No 404s, no horizontal scroll at 360, 390, 768, 1024, 1440. axe: 0 violations on every page.
- Lighthouse (mobile): home 96, product 96, cart 94, contact 98 performance; accessibility 100 on all; SEO 100 (cart 66 because it is `noindex` on purpose).
- model-viewer loads only when the 3D view is chosen. `.glb` on GitHub Pages: `Content-Type: model/gltf-binary` (live check).
- No colours outside the palette in site code; no forbidden words, no exclamation marks.

## To build after changing data or the header/footer
```
node tools/build-products.mjs     # product pages, sitemap, header/footer
node tools/sync-partials.mjs      # header/footer only
```

## Missing / waiting for you
See the list in the conversation; kept here for the record:
1. Renders and drawings: new `render-front`, `render-back` and `margins` files (5 mm depth). Today the site shows the old 15 mm renders and `sketch.png`.
2. 3D models and posters at 5 mm depth (`Project21_3D_Viewer` was not attached). Current models: 15 mm, window position for Square differs by 10 mm from the new rule.
3. Sending service (A Cloudflare Email Sending / B Resend) — the customer confirmation email is not built yet.
4. Deploy the updated Worker (`npx wrangler deploy` in `worker/`) before or with the site.
5. Packaging image: CSS 3D box or a photo (placeholder now).
6. `seo_title` without "Lintel" (used as given).
7. Self pickup: confirm it exists and from where.
8. Durability wording in the material section: manufacturer approval.
9. SKU structure not final.
10. AR test on a real iPhone and Android.
11. Live send test (one quote, one contact message) — only with your OK.
12. Wall-photo tool and viewer files still use colours from the previous palette.
13. Legal pages (privacy, accessibility, terms) — stages 1–2 of the compliance prompt.
14. `compliance` and `perf/defer-model-viewer` branches — not needed for this build.
