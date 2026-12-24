# Scoutdeck

A free FRC match scouting website. No sign-in, external libraries, analytics, build step or paid service. All answers stay in your browser until you export them.

## Start scouting

1. **Local files** — Keep the files together and double-click `index.html` in a modern browser with JavaScript enabled. If you received a ZIP, extract it first. Some phone file viewers only show a preview.
2. **Hosted website** — Open the site once with internet access. Wait for **Ready offline**, then bookmark that exact address. Before competition, disconnect, close the tab, reopen the bookmark, save a practice match and reload. Check your match is there.
3. Open **Form builder** on desktop or **Scout → Customize** on a phone. Agree on the fields, order and units with your team. Save the form. Download a JSON backup of your empty form to share the same setup with other scouts.
4. Enter an event such as “2026 City Open”, a match such as “Q12” or “Final 1”, and a team number from 1 to 99999. Use the event suggestions to keep spelling consistent. Include the year to separate seasons.
5. Record at least one observation. Add up to 2,000 characters of notes. Select **Save match**. The event stays filled in. Use **Match log** to review, edit or delete a record. One entry is allowed per event, match and team. Letter case and repeated spaces in identifiers do not distinguish duplicates.
6. After each shift, open **Backup & data** (called **Backup** on phones) and download JSON. Verify the file is in your downloads. Drafts are excluded.

## Design a season form

Select a field to expand it. Set its name, answer type and section. Use the arrows to reorder fields. Sections appear in order of their first field. Use **+ Add field** and **Save form** to finish.

| Answer type | Example | How it works |
| --- | --- | --- |
| Counter | Successful cycles | Starts at zero. Tap + or − or type a value. |
| Number | Cycle time in seconds | Starts blank. Accepts decimals. |
| Yes / No | Climbed | Leave unobserved if you missed the endgame. |
| Choice | Primary role | Enter one option per line, such as Scoring, Defense and Support. |
| Text | Auto route | Enter up to 500 characters. |

Use 1–32 active fields with distinct names of up to 40 characters. Choice fields support 2–20 distinct options of up to 50 characters each. Numeric limits are ±1 billion. Clear a counter if you missed the observation. A recorded zero counts.

**Changing seasons:** Back up the log first. Scoutdeck has one active form per log. Rename only when the meaning stays the same, since renaming relabels past answers. For a new measurement, remove the old field and add a new one. Moving fields retains their values. Switching between counter and number also retains them.

Removing a used field archives it. Changing to an incompatible type or removing a choice someone used archives the old column and starts a blank one. Archived data stays in matches, summaries, CSV and backups. To reuse a column, select **Restore** under **Archived fields**, give it a unique active name and save the form. The total limit is 512 fields including archives.

## Review teams

Search by team, match, event, notes or text answers. Filter by event to avoid combining seasons. **Team averages** (**Teams** on phones) uses every matching entry, even beyond the first 50 shown in the log. Scroll the table sideways to see more columns.

Numeric columns show means rounded to two decimals. Yes/no columns show the percentage of observed answers marked yes. Choices show counts by option. Text columns count entries with a response. Blanks are excluded from each calculation. For example, 0, 6 and a blank average to 3. A dash means no observation.

## Back up and restore

**JSON is the complete backup.** It includes the form, archives and every saved match, regardless of filters. To move devices or switch from a local file to a hosted address, download JSON at the original location first. Open the new location and select **Backup → Restore or merge JSON**. Choose the file, review the preview and select an action. Closing the preview leaves your data unchanged.

- **Import and use backup form** loads a backup into an empty log. Changing the form requires confirmation.
- **Merge matches** adds distinct records and skips identical ones. Both forms must match, including field order, choices and archives. A conflict blocks the whole merge. Compare both logs before resolving differences.
- **Replace all data** requires explicit confirmation and has no undo. Back up the current log first.
- **Export CSV** is for spreadsheets. Text is quoted and formula-like text is prefixed with an apostrophe. Import text columns as text. CSV cannot restore a form.

Scoutdeck reads the original version 1 local data and JSON backups. Each old metric becomes a counter, preserving values, blanks and notes. The first successful change saves version 2 to the existing browser storage key. New downloads use version 2. Keep a version 1 copy if you need to use the original app again.

## Offline use and storage limits

**Ready offline** refers to the website files. A service worker stores those files after the first successful HTTPS load. If offline reopening is unavailable, stay on the open page and save a JSON copy before closing. Local files use the files on disk directly.

**Stored on this device** refers to saved records in this browser’s local storage under `scoutdeck.v1`. The storage is separate from the files. Changing browser, profile, device, site address or local file path can make data inaccessible. Local file behavior varies. Clearing site data, storage eviction or ending a private browsing session may erase data or offline access. Use a regular window. There is no cloud sync or recovery. Avoid sensitive information.

Plan for only a few megabytes. Capacity varies across browsers. Long notes and archived fields take space. The JSON file limit is 16 MiB, and browser storage can fill sooner. Large logs can slow saving and filtering. Use one tab at a time. Scoutdeck checks for stale writes, but simultaneous writes can still race.

If storage fills, the failed save leaves the previous log intact. Copy the unsaved entry separately and download JSON before freeing space. **Memory only** means changes disappear when the tab closes. Download a backup before leaving. If stored data is unreadable, Scoutdeck leaves it untouched and offers to download the original data where possible.

## Static hosting checklist

The optional `scoutdeck-site.zip` contains the six website files plus the MIT license. When a host is chosen, serve the extracted contents together from one folder at the root or a subpath on an HTTPS static site. No database or server-side code is required.

- Keep `index.html`, `style.css`, `core.js`, `app.js`, `robot.svg` and `sw.js` together. Use a trailing slash on the folder URL. Serve JavaScript with a JavaScript content type. Avoid redirects or HTML fallbacks for the worker.
- Use a dedicated origin if possible. All paths on the same origin share the browser storage key. Keep backups outside the public folder.
- On future releases, change the cache revision in `sw.js` and deploy all files together. Let browsers revalidate the worker. Close old tabs and reopen while online to activate an update. Repeat the offline test on each scouting device.
- To rebuild the bundle on a computer with zip, run `zip -j scoutdeck-site.zip index.html style.css core.js app.js robot.svg sw.js LICENSE` from this folder.

## Tests

If Node.js 20 or newer is already available, open a terminal in this folder and run `node --test scout.test.js`. Node is optional for using the website. The tests use simulated storage and check migration, form edits, summaries, validation, merge conflicts, CSV escaping and failed writes.

For a manual test, use a separate browser profile. Add one field of each type, save a match, reload and check its team summary. Download JSON, delete the practice match, restore the file and reload. Remove a used field and verify the original answer remains archived. Restore the field, check its answer and test a conflicting import without accepting replacement.

## License

[MIT](LICENSE)
