# Site pages
## Next by plan
(none — goal is stability)
## Known gaps / follow-ups
- `index.html` ~400 KB single file; consider splitting later (`index.html`)
- `index.html` loads Tailwind Play CDN, Google GSI/gapi, unpinned Chart.js; they see test data — pin/vendor with SRI (`index.html:18-28`)
- History table: unescaped `innerHTML`/`onclick` with `date`/`test`/`id` (`index.html:4464`)
- AUDIT saved as `'АУДИТ'` but chart label checks `'AUDIT'` (`index.html:4050`, `4406`); `exportHistoryDay` does not restore AUDIT answers
