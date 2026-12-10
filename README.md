# JVG Attendance – installable app

This folder turns the JVG attendance link into an app with the JVG icon (home screen, no browser bar).
Nothing private is in here – only the icon, the app name and the link. All attendance data stays in the JVG Google sheet.

**Upload:** GitHub → repository `attendance` (Public) → Add file → Upload files → drag in everything from this folder
(keep the `icons` folder) → Commit changes. Then Settings → Pages → Deploy from a branch → main → / (root) → Save.

**Staff link:** `https://<your-github-username>.github.io/attendance/`
**Personal link (e-mail filled in):** add `?p=` and the person's code from the 🕘 Attendance tab, e.g. `…/attendance/?p=ab12cd…`

If the attendance link ever changes, edit one line in `index.html` (`ATTENDANCE_URL`).
