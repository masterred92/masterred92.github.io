# MasterRed website

Official catalogue for 31 free World of Warcraft: Forever addons.

**Live site:** https://masterred92.github.io/

## Maintenance

- The site is a dependency-free static HTML document, with shared styles in `site.css` and a standalone profession planner at `/professions/`. GitHub Pages serves the main branch root; no build tools, paid hosting or third-party analytics are required.
- Each addon is a semantic article with a stable repository-based ID, category and class attributes. Update the corresponding JSON-LD ItemList when adding or removing an addon. Keep the visible count, hero statistics and sitemap date consistent.
- Project descriptions and links are drawn from the MasterRed GitHub profile and the authenticated CurseForge/Wago portfolio inventories from 2026-11-30.
- Every card has a CurseForge link and source repository. Wipe & Win Lines uses the confirmed canonical CurseForge slug `wipe-win-lines`.
- Direct Wago links are included only for destinations checked during the current or preceding storefront audit (8). Remaining Wago projects are not represented by guessed direct links; validate each destination before adding it.
- No addon files, licenses, release settings or other repositories are modified by this site.

## Smoke test

Open the live site. Confirm 31 cards appear. Search Windfury, choose Mage (9), choose Economy (5), combine category and class, clear filters, and search for a nonexistent term to test the empty state. Check a narrow mobile viewport, keyboard navigation, and download URLs.

## Brand

MasterRed #DB353A / Carbon #141416 / Silver #E7E7EA / Gold #C8A165. Play smarter. Know more.

Independent project; not affiliated with Blizzard Entertainment.

## Profession planner

Run `python3 -m http.server 8080` at the root. The planner loads same-origin JSON, so use HTTP rather than opening the HTML directly. No user data is transmitted by the calculator. Links contain only the spell and goal. Prices and bag edits are temporary.

To update, run `python3 build-recipes.py /path/to/DwarfExplorersBible` against a reviewed checkout. Use DEB's Data.lua and BaselinePrices.lua and retain its MIT notice in professions/DEB-LICENSE.txt. Review source dates, build and market labels on the planner, and update the homepage example if spell 3764 changes. No live AH feed is implied. Estimates assume the recipe is known, use DEB's linear skill model and do not include training or tools.

Run `node test-planner.cjs` to check the data, example, skill limits and cost logic. Browser smoke test: increase the homepage glove batch to two, follow the planner link and confirm 28 Medium Leather and 8 Fine Thread. Enter 12 owned leather. Change to skill 140–150 and check the estimate of 11 crafts. A goal of 171 should be rejected. Verify copied links omit inventory and price overrides.

The homepage and profession planner link to [MasterRed on GitHub Sponsors](https://github.com/sponsors/masterred92). Sponsorship is optional and all tools remain free.
