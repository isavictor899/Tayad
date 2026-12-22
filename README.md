# Tayad

Organises a clinical medicine student's notes and helps them read them: Android app and web app (laptop).

## What it does

- **Sorts your notes folder automatically.** Point Tayad at your notes folder (and the folder X Beam saves into). Every file is placed on a shelf:
  - **Notes**, by rotation → unit (IMed › Cardiology, Surgery › Orthopaedics & Trauma, RH › Obstetrics, Special units › ENT, Pharmacology, COMH…), with lecture notes and textbooks apart.
  - **Clinicals**: history taking, examination, clerking templates, protocols, OSCEs.
  - **Past papers**: CATs, exams, MCQs.
  - Videos, screenshots and personal files are kept out of sight; anything unclear goes to **To sort**.
  Sorting uses folder names, file names and, for vague names, the first page. No AI needed. Your files are never moved, changed or uploaded.
- **Add single files** (Android) from Folders, Notes or a unit, or let Tayad read **all phone storage** (PDF, Word and PowerPoint, Downloads and WhatsApp included).
- **Same file, many places = one file.** Files are recognised by their contents, so duplicates count once and a book on both laptop and phone shares one reading position.
- **Reads inside the app**: PDFs page by page (huge textbooks open in seconds), Word, PowerPoint, images. Pinch, double tap or use + and − to zoom any of them. Old .ppt/.doc open in another app on the phone.
- **Continue reading** row with page previews, like a TV app.
- **Reading balance**: which rotations get your time and which you're leaving behind.
- **Reading times** that ring on the phone, and a **timetable** (import a weekly grid, a master timetable or a dated lecture schedule from Word or PDF, then edit) with a note the evening before listing tomorrow's classes.
- **Home screen widget** (Android): your next class, the file you were reading (tap to carry on), and a nudge when a rotation has been left for a week. There's also a square one that shows the one thing you choose: next class, keep reading, or days since you read each rotation.

## Stack

React + Vite + TypeScript, Capacitor for Android, Supabase (sign-in, Postgres with row-level security).
Files stay on each device: the laptop uses the browser's folder access (Chrome/Edge), the phone a small native plugin (`android/app/src/main/java/ke/tayad/app/TayadFilesPlugin.java`) that reads picked folders and files in place. Reading all phone storage uses Android's "All files access", which Google Play only allows for some kinds of apps; Tayad is installed from Releases, so it isn't affected.

## Development

```bash
npm install
npm run dev      # web app at http://localhost:5173
npm test         # sorter (real file names), timetable, reading balance
npm run build
```

The APK is built by GitHub Actions on every push to `main` (see Releases).
Database: `supabase/migrations/`.
