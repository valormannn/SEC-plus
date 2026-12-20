# SEC+ for Saveetha Learner (v1.10.2)

A Chrome extension that redesigns the centre of learner.saveetha.in. The college's navbar and sidebar stay as they are.

## Contents
- [Install](#install)
- [How to use](#how-to-use)
- [What it does](#what-it-does)
- [Security design](#security-design)

## Install

**Step 1. Get the extension.** Download the ZIP and unzip it. You should have a folder called `secplus` with `manifest.json` inside.

**Step 2. Turn on Developer mode.** Open `chrome://extensions` in Chrome and turn on **Developer mode** (top-right switch).

![Developer mode switch on chrome://extensions](docs/screenshots/install-1-developer-mode.png)

**Step 3. Load the extension.** Click **Load unpacked** (it appears once Developer mode is on) and pick the `secplus` folder.

![Load unpacked button](docs/screenshots/install-2-load-unpacked.png)

**Step 4. Check it loaded.** The **SEC+ for Saveetha Learner** card now shows in your list, switched on.

![SEC+ card after loading](docs/screenshots/install-3-loaded.png)

**Step 5. Pin it to the toolbar (optional).** Click the puzzle-piece icon in Chrome's toolbar and pin **SEC+**, so the S+ button is always one click away.

> **Updating?** Replace the folder with the new one, then click the reload icon (↻) on the SEC+ card in `chrome://extensions`.

## How to use

### 1. Open your schedule
Sign in to [learner.saveetha.in](https://learner.saveetha.in) as usual and open **Schedule**. Instead of the college's cards you get one agenda for the day: project tasks, classes and events in time order. Each class shows whether you were present or absent and its attendance %, in green or red.

![Agenda view of today's schedule](docs/screenshots/01-schedule-today.png)

The buttons at the top right of the agenda:
- **Agenda / Original** switches between SEC+ and the college's own cards.
- **↻** refreshes the day.
- **⚙** opens SEC+ settings.

Use **<** and **>** next to the dates to move between days.

### 2. Mark attendance with the OTP
You don't need to refresh. While a class is running, it's highlighted with a **Now** badge, and when the OTP opens, an **In OTP is open** box appears on that row. Type the OTP and press **Mark in**. The step track above it moves along: **Started → In OTP → In approved → Out OTP → Out approved → Feedback → Recorded**.

Under the box you'll see your counts and how many more classes you can miss and still stay at 80%.

![Live class with the OTP box](docs/screenshots/02-live-class-otp.png)

### 3. Give feedback
When a class opens feedback, a **Feedback is open** box appears on its row with your default stars and comment filled in (see the 1:00 PM class in the screenshot above). Change them if you like and press **Send feedback**. To skip this step entirely, turn on **Send feedback automatically** in settings (step 5).

### 4. Use the ⋯ menu on a row
Click **⋯** on any class for:
- **Open attendance page**
- **Subject details**
- **Check status now**: checks right away for an OTP or feedback, without waiting.
- **Hide this subject**: for a subject you never attend. You can bring it back from settings.

![The ⋯ menu on a schedule row](docs/screenshots/03-row-menu.png)

### 5. Change settings
Click your profile icon (top-right) and choose **SEC+ settings**. **Turn SEC+ off** in the same menu brings back the original portal everywhere.

![Profile menu with SEC+ settings](docs/screenshots/04-profile-menu.png)

The settings panel opens on the right. Changes apply right away.
- **General:** turn SEC+ on or off, and pick the page you land on after signing in.
- **Schedule:** agenda view, show hidden items, and a second attendance % that counts medical leave and on duty.
- **Feedback:** default rating and comment, and whether to send feedback automatically.
- **MyCamu:** sync your results from MyCamu.
- **Bookings:** use the new bookings page.

![SEC+ settings panel](docs/screenshots/05-settings-drawer.png)

### 6. Book events
Open **Bookings** in the sidebar. Your own bookings are at the top, with **Cancel booking** if you change your mind. Everything else is grouped by day, with seats left and the booking deadline on each row.

![Bookings page](docs/screenshots/06-bookings.png)

Use the controls at the top to narrow the list:
- **Next 7 / 14 / 30 days** or **Custom** dates.
- **All sessions / Your bookings / Can book** tabs.
- **Hide full and closed**.
- **Search sessions or venues**.

![Bookings filtered to Can book](docs/screenshots/07-bookings-can-book.png)

To book, click **Book**, type the purpose, and press **Confirm booking**. This is the portal's own booking form, so it works exactly as before.

![Purpose field and Confirm booking](docs/screenshots/08-booking-purpose.png)

### 7. Connect MyCamu
Open [MyCamu](https://www.mycamu.co.in) in another tab and sign in. Go to **Final result**. SEC+ syncs your results and shows **"SEC+ synced N semesters of results from MyCamu."** Click **Open My Subjects** in that message.

You only need to do this once. After that, SEC+ keeps your results up to date while you're signed in to MyCamu.

![MyCamu sync message](docs/screenshots/09-mycamu-sync.png)

### 8. Track your credits in My Subjects
Click **My Subjects** in the sidebar. At the top you'll see your credits completed out of your degree total, your CGPA, and this semester's credits. Under those, **Credits by category** shows how far you are in each category (HS, BS, ES, PC, PE, OE, EEC, MC). Press **Sync now** at any time for the latest results.

![My Subjects: credits, CGPA and credits by category](docs/screenshots/10-my-subjects.png)

**Enrolled this semester** lists the courses on your MyCamu timetable with category, credits, faculty, and when classes end.

![Enrolled this semester](docs/screenshots/11-enrolled-this-semester.png)

**Curriculum** lists every course in each category. Completed courses come first, with grade and semester, then enrolled, then pending. Press **Mark** on a pending course you plan to take next, or use **Search courses**.

![Curriculum by category](docs/screenshots/12-curriculum.png)

**Semester results** shows each semester's GPA, CGPA and credits. Click a semester to see its courses and grades.

![Semester results](docs/screenshots/13-semester-results.png)

### Quick toggles from the toolbar
Click the **S+** button in Chrome's toolbar to:
- turn SEC+ on or off
- switch the timeline schedule and smart bookings on or off
- show hidden items
- jump straight to Schedule, Bookings or Credits & CGPA

## What it does

**Schedule (agenda)**
- One list for the day: classes, events and project tasks, in time order.
- Each class shows its attendance %, with present, absent and medical counts and how many more you can miss.
- A step track shows Started, In OTP, In approved, Out OTP, Out approved, Feedback and Recorded.
- The OTP box appears on the row by itself as soon as the OTP opens. While a class is running, SEC+ checks quietly every 15 seconds. When the OTP isn't open, there's no box.
- Feedback appears on the row with your default rating and comment. You can switch on **Send feedback automatically** in settings.
- The ⋯ menu on each row: open the attendance page, subject details, check status now, hide or show this subject.
- The "Original" switch brings back the college's cards.

**My Subjects** (new sidebar link). Everything here comes from MyCamu; the learner portal's subject cards are not used.
- Credits earned against your degree total, CGPA, and credits by category against your curriculum.
- Enrolled this semester: the courses on your MyCamu timetable, with credits, category, faculty and, where MyCamu gives dates, when each course's classes end.
- Curriculum: every course in your curriculum by category, completed first (with grade and semester), then enrolled, then pending; completed courses show the semester they were passed in. Electives show 10 at a time with "View all". Mark pending courses you plan to take next.
- Semester results with GPA for each. Results published at different times for one semester (T1 and T2, or a supplementary exam) stay in that one semester.
- When a semester ends and the next one starts, the finished semester stays listed with its subjects marked "Results awaited" until MyCamu publishes them.
- Failed courses show as "Arrear" until you pass them, and the failed attempt shows where it was cleared. Withdrawn courses are shown as withdrawn, not failed, and go back to pending.
- MyCamu sync: sign in to MyCamu and SEC+ fetches your results in the background. My Subjects updates by itself; the Refresh / Sync now button is always there too.

**Departments with a bundled R2024 curriculum** (credit requirements, course lists, electives, lateral-entry requirements), from each department's Curriculum & Syllabus page on saveetha.ac.in: IT, CSE, CSE (Cyber Security), CSE (IoT), AI & DS, AI & ML, ECE, EEE, Mechanical, Civil, Biomedical, Chemical and Agricultural. EIE and Medical Electronics have not published an R2024 curriculum yet; for them My Subjects shows totals from MyCamu without per-category requirements. Courses on the college-wide open-electives list (Theatre Art, Prompt Engineering, ...) count as open electives, and so does any other course with credits and a pass that is not in your curriculum. Both R2024 and R2019 course codes are recognised.

**Bookings**
- Grouped as Your bookings, Open for booking, Opening soon, Full and Closed (the last two folded away).
- Tabs and instant search at the top.
- "Book" opens the purpose field and a Confirm button. These are the portal's own form, moved into the new row, so booking works exactly as before.

**Settings**: open the profile menu (top-right) and choose **SEC+ settings**.

## Security design
- **Permissions:** only `storage`, plus access to `learner.saveetha.in` and `www.mycamu.co.in`.
- **No remote code:** no `eval` and no `innerHTML`. Everything from the page is inserted as plain text.
- **Requests:** same-origin only. POSTs are restricted to four allow-listed endpoints: class OTP, class feedback, event OTP and event feedback. They use the portal's own format and CSRF token.
- **MyCamu:** SEC+ only reads what's on screen. It never calls MyCamu's servers and never touches passwords or tokens.
- **Your data:** it stays in `chrome.storage.local` in your browser.
- **Fonts:** IBM Plex Sans is bundled under the Open Font License, so no font server is contacted.
