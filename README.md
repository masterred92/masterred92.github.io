# MasterRed website

Official catalogue for 31 free World of Warcraft: Forever addons.

**Live site:** https://masterred92.github.io/

## Maintenance

- The site is a dependency-free static HTML document, with shared styles in `site.css`, a standalone profession planner at `/professions/`, a Legacy Points checklist and perk planner at `/legacy/`, and a talent calculator at `/talents/`. GitHub Pages publishes the public site files. No paid hosting or third-party analytics are required.
- `404.html` is the custom not-found page. Keep it in the Pages workflow file list with the other public files.
- Addon cards show the supported WoW: Forever version from each public repository’s `.toc` `Interface` line. `16001` is 1.60.1 and `16002` is 1.60.2. If a line cannot be confirmed, leave that card without a version.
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

Run `python3 -m http.server 8080` at the root. The planner loads same-origin JSON, so use HTTP rather than opening the HTML directly. No user data is transmitted by the calculator. Links contain only the spell, goal and market. Prices and bag edits are temporary.

To update recipes, run `python3 build-recipes.py /path/to/DwarfExplorersBible` against a reviewed checkout. Use DEB's Data.lua for recipes, names and vendor prices, and retain its MIT notice in professions/DEB-LICENSE.txt. Regenerating recipes does not restore old market snapshots. Review source dates and build labels on the planner, and update the homepage example if spell 3764 changes.

Default auction prices come from Umbral Market and belong to that source. They are separate from the MIT-licensed DEB data. The planner shows US Horde, US Alliance, EU Horde and EU Alliance on Normal realms only. PvP and RP realms are not covered. The page shows the selected market and the time the prices were observed. Prices older than 3 days show an age warning. Prices older than 30 days are not used.

A daily GitHub Actions workflow refreshes the four market files and deploys the public site. It can also be run by hand. Last good prices stay on the published site and are reused if a later refresh fails. Daily refreshes are not committed, so git does not accumulate a price history. If the repository has no activity for 60 days, GitHub disables the scheduled workflow. The last published prices remain until they age out in the browser; re-enable the workflow or push to `main` to resume daily updates. After merging this change, keep publishing from `main` until the new files are live, then switch the Pages source to GitHub Actions and run the workflow once.

The supporting JSON files under `professions/prices/` are for this planner only. They are not a price feed or API.

Run `node test-planner.cjs` and `python3 test-refresh.py` to check the data, example, skill limits, cost logic and refresh safeguards. Browser smoke test: increase the homepage glove batch to two, follow the planner link and confirm 28 Medium Leather and 8 Fine Thread. Enter 12 owned leather. Change to skill 140–150 and check the estimate of 11 crafts. A goal of 171 should be rejected. Switch markets and confirm a price edit on one market does not appear on another. Verify copied links omit inventory and price overrides.

The homepage and profession planner link to [MasterRed on GitHub Sponsors](https://github.com/sponsors/masterred92). Sponsorship is optional and all tools remain free.

## Legacy Points

The Legacy Points page uses live client data for WoW: Forever 1.60.1.71619, stored in `legacy/data.json`. It lists the 65 live challenges and the three perk trees in the Legacy window layout: Progress Track, Challenges, and one perk tree at a time. On a phone the tree icons become a row of tabs, a tapped perk opens a bottom sheet with Learn and Remove, and the Challenges categories collapse above the list. Each perk shows its spell icon. Each character can spend up to 16 points, and never more than the points earned. Hardcore-only challenges are omitted until Hardcore is live.

Share links store checked challenges and spent ranks in the query string. The checklist can also be remembered in the browser; **Clear saved checklist** removes that copy. Run `node test-legacy.cjs` to check the challenge count, perk rules, gates, spend cap, prerequisites, blocked refunds and share-link round trip. Also confirm every URL in `sitemap.xml` is copied by `.github/workflows/pages.yml`. Perk icons and Legacy window artwork are © Blizzard Entertainment.

## Talent calculator

The talent calculator at `/talents/` uses live client data for WoW: Forever 1.60.1.71619, stored in `talents/data.json`. It covers 9 classes, 27 trees and 467 talents, with 51 points at level 60 and Classic tier and prerequisite rules. Each talent shows its spell icon, and each tree uses its TalentTab background. Share links store the class and ranks in the query string. Run `node test-talents.cjs` to check the talent counts, rank text, icons, backgrounds, tier gates, the 51-point cap, prerequisites, unlearn protection and the share-link round trip. Talent icons and artwork are © Blizzard Entertainment.
