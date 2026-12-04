# 3. The faculty journey

Faculty have two pages in the menu: **My courses** and **Assessments**. Everything else opens from there.

## Step 1. Add a batch of students

**My courses → + Add a batch**

1. Download our Excel template.
2. Fill in one student per row: name, email, university ID, admission number, gender.
3. Choose the course, name the batch (for example "AI Workshop – January cohort"), upload the file.
4. ProjX checks every row and explains problems in plain words (for example "Use a university email").
5. Click **Add N students**. Each student gets a welcome email.

Gender is kept for records only. It is **never** sent to the AI.

![Add a batch](screens/01-faculty-add-batch.png)

## Step 2. Create the assessment

**Assessments → + Create assessment**

The quickest way is **Start from a document**:
- Upload our **Word template** (`client/public/templates/projx-assessment-template.docx`). Every field fills in exactly.
- Or upload any brief (PDF/Word). The AI fills what it can find and lists what to check.

![Create from a document](screens/02-faculty-create-from-document.png)

The builder has 4 steps. It saves as you type.

**1. Basics:** title, individual or team, **who gets it** (pick the batch; nothing is ticked by default, so nobody is emailed by mistake), dates, late policy, weight, brief, and **what students submit** (files, code repository, link, written answer), set up like form fields.

![Basics](screens/03-faculty-basics.png)

**2. Rubric:** criteria and marks (total 10). Start from a template if you like.

**3. How you'll judge it:** the most important step. ProjX asks:
- In your words, what is this project about? (required)
- What should a student be able to show?
- What must every good submission include?
- What should never affect the mark?
- Anything else the examiner should know?
- And for **each criterion**: what excellent, average and weak look like, must-haves, common mistakes, what to ignore.

Under each box, a **suggestion** may appear ("from your brief", or "from your past project"). Click **Use** to accept it. No suggestion means nothing shows.

You also set the copying rule: matching-text threshold (default 40%) and penalty (default 20%).

![How you'll judge it](screens/04-faculty-how-youll-judge-it.png)

**4. Publish:** a short summary: who gets it, dates, what they submit, how it is marked, and anything still missing. Publishing emails the students and **locks** "How you'll judge it", so every project is marked against the same standard.

![Publish](screens/05-faculty-publish.png)

## Step 3. While students work

**Assessments → Students**:
- **Submissions** tab: who has submitted, who is late, who is stuck; send reminders (automatic reminders 48 hours before the deadline).
- **Teams** tab: lock teams, place students without a team, settle "who built what" disputes.

## Step 4. AI evaluation and ranking

**Assessments → Results → Run AI evaluation**

- Each project is marked on its own, criterion by criterion, by two AI models.
- The batch appears **ranked**: final mark, every criterion, copying %, flags (**Check**, **Grievance**, **Re-evaluating**).

![Ranking](screens/10-faculty-ranking.png)

Click **Why?** on any row to see:
- a short summary of the project,
- **who did what** (claimed parts and Git commits per member),
- for each criterion: the mark, the reason, **exact quotes** from the student's work, both models' marks, and your own standard,
- matching text in other projects,
- **Change mark** (with a reason the student will see).

![Why panel](screens/11-faculty-why-panel.png)

Then click **Publish results**. Students are emailed.

Click **Download Excel** to get the full batch ranking as a spreadsheet (every criterion mark, penalties, final mark).

## Step 5. Grievances

Grievances appear at the top of the Results page. Click **Decide**:
- **Uphold** and write a clarification for the AI (for example "Citations in an appendix count"). The clarification is added to the rules (new version) and that project is marked again.
- **Don't uphold**, with an answer to the student.

![Decide a grievance](screens/14-faculty-decide-grievance.png)

## How it should feel (ideal)

- One clear main button on every screen.
- Never more than a few clicks to any task.
- The AI never surprises the faculty member: every mark has a reason and a quote, and the faculty member always has the final word.
