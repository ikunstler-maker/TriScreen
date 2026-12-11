| Date | Decision | What and why |
|---|---|---|
| 2026-12-06 | Zero Knowledge kept: answers stay in page memory only | Owner's main requirement. No answer/respondent data in localStorage, sessionStorage, cookies, URL or browser history. Reload still clears unsaved answers (as the privacy policy states); the site warns instead of restoring. |
| 2026-12-06 | Leave-page warning | `beforeunload` prompt when any answers or respondent data exist (reload, tab close, same-tab links). Not shown when nothing is entered. iOS Safari may ignore it (browser limitation). |
| 2026-12-06 | In-app Back without changing the URL | `history.pushState` stores only an opaque per-page token; the token → tab map lives in page memory. URL stays identical, so test names (e.g. PTSD) never appear in the address bar, browser history or session-restore data; after reload old Back entries lead to the main page. No deep links by design. Back also closes open modals. |
| 2026-12-06 | Policy, terms and updates open in a new tab | Opening them from the footer no longer leaves the test page. Diaries stay in the same tab (protected by the warning). |
| 2026-12-06 | Confirmations for clearing | «Очистити результати» and «Очистити тест» ask before erasing answers; programmatic resets are unaffected. TMCQ clear also resets the services part. |
| 2026-12-06 | PCL-5 Criterion A «Ні» keeps entered answers | Answers are hidden and ignored in scoring, progress, PDF and history while «Ні» is selected; switching back to «Так» shows them again. Scale items and scoring unchanged. |
| 2026-12-06 | «Відкрити з історії» fixes | Asks before replacing unsaved answers; sets the date input to the date part; restores АУДИТ and marks it for PDF; tells the user TMCQ is only partially restored (history stores the P subscale). Saving full TMCQ would change Drive entry contents — separate high-risk step, left in backlog. |

Owner: «Погоджую план. Починай в режимі оркестрації».
