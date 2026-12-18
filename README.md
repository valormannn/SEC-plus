# SEC+ for Saveetha Learner (v1.8)

A Chrome extension that redesigns the centre of learner.saveetha.in. The college's navbar and sidebar stay as they are.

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

## Install
1. Unzip, open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `secplus` folder. If you're updating, click the reload icon on the SEC+ card instead.

## Security design
- **Permissions:** only `storage`, plus access to `learner.saveetha.in` and `www.mycamu.co.in`.
- **No remote code:** no `eval` and no `innerHTML`. Everything from the page is inserted as plain text.
- **Requests:** same-origin only. POSTs are restricted to four allow-listed endpoints: class OTP, class feedback, event OTP and event feedback. They use the portal's own format and CSRF token.
- **MyCamu:** SEC+ only reads what's on screen. It never calls MyCamu's servers and never touches passwords or tokens.
- **Your data:** it stays in `chrome.storage.local` in your browser.
- **Fonts:** IBM Plex Sans is bundled under the Open Font License, so no font server is contacted.
