# JIRA & Git

Concept: Work flows from JIRA Ticket $\rightarrow$ Git Issue $\rightarrow$ Feature Branch $\rightarrow$ Section Branch $\rightarrow$ Dev $\rightarrow$ Main.

`main`: Production code.

`dev`: Integration branch.

`backend` / `ui` / `ml` / `database`: Long-lived "Section" branches.

`git-issue-scrum-xxx-issue-name`: Working branch

# The Workflow Loop

### Step 1: JIRA (Planning)

1. Create Issue: Create a card on the JIRA Kanban board.

2. Status: Move the card to "In Progress".

3. Get ID: Copy the Issue Key (e.g., SCRUM-101) and the title.

### Step 2: Git Setup (Targeting)

Scenario: SCRUM-101 is a backend task.

1. Identify the Parent: Since this is a backend task, your parent is backend.

2. Update the Parent: switch to it and pull the latest code.
```
git checkout backend
git pull origin backend
```

3. Merge dev into the feature branch
```git merge origin/dev```

4. Resolve any conflicts with
```
git add <resolved-files>
git commit -m "Merge origin/dev into backend to prepare new feature branches"

# push updated section branch so others see the updated baseline
git push origin backend
```

### Step 3: Create Branch (Execution)

1. Create your branch using the JIRA ID in the name. This links the branch to the ticket in most systems.

Format: 
```<git-issue-id>-<JIRA-ID>-<short-description>```

```git checkout -b 60-PROJ-101-fix-database-schema```



Step 4: The Work (Development)

1. Write code, test, and commit.

2. Check status: git status

3. Stage files: git add .

4. Commit:

`git commit -m "Updated user table schema columns"`


5. Push:

`git push -u origin feature/PROJ-101-fix-database-schema`


Step 5: Maintenance (Syncing)

Scenario: You've been working for 2 days. The backend branch has changed.

Do NOT rebase. Merge the parent updates into your branch to keep it up to date. This minimizes conflicts later.

1. Fetch latest server info
`git fetch --all`

2. Ensure you are on your feature branch
`git checkout feature/PROJ-101-fix-database-schema`

3. Merge the parent Section branch into yours
`git merge origin/backend`


### Step 5a: Handling Merge Conflicts (If they happen)

If Step 5 results in a conflict, Git will pause and tell you which files are affected.

1. Open the file: Look for the conflict markers:

```
<<<<<<< HEAD
var database = "NewLocalCode";
=======
var database = "CodeFromParentBranch";
>>>>>>> origin/backend
```

2. Edit: Delete the markers (<<<, ===, >>>) and choose the correct code (or combine them).

3. Stage: Tell Git you fixed it.

`git add filename.js`


4. Finish: Complete the merge.

`git commit -m "Resolved merge conflict with backend"`


### Step 5b: Maintenance for long-running feature branches (merge `dev` into feature-branches)

For long-running feature branches it's important to regularly merge changes from the shared integration branch (`dev`) so you don't accumulate large, painful conflicts. We prefer merges (not rebases) for long-running branches to preserve history and reduce surprise rewrites.

Recommended cadence
- Merge `dev` into your feature branch at least once per day when actively developing.
- Always merge `dev` before opening a PR and after any large changes land on `dev` that affect your area.

Safe merge workflow (example)

1. Make sure your local view of remote branches is up-to-date and stash local WIP if needed:

```
git fetch --all
git checkout SCRUM-101-fix-database-schema
# If you have uncommitted work:
git stash
```

2. Merge `dev` into your feature branch and resolve conflicts if any:

```
git merge origin/dev
# If there are conflicts, edit files to resolve them, then:
git add <resolved-files>
git commit -m "Merge origin/dev into SCRUM-101-fix-database-schema"
```

3. Restore any stashed work (if you used stash) and run tests locally before pushing:

```
git stash apply  # resolve any conflicts introduced by popping
git push
```

Conflict tips and best practices
- Use `git merge --abort` if the merge is in a bad state and you want to back out to the pre-merge state, then re-evaluate.
- If a merge becomes very large or risky, coordinate with the `dev` branch owner or the team to break the merge into smaller, reviewable updates.

When not to rebase
- Do NOT rebase shared feature branches that others may base work on. Rebasing rewrites history and causes problems for collaborators. If you must rewrite history (rare), coordinate explicitly and only after backup.

Rollback/undo quick notes
- If you accidentally created a bad merge commit and haven't pushed, you can reset to the prior commit: `git reset --hard HEAD~1` (use cautiously).
- If you've pushed a problematic merge, prefer creating a follow-up commit that reverts or fixes the issue rather than force-pushing.

Communication and coordination
- Add a short PR/merge note explaining why the merge was needed (e.g., "merge dev to pick up X, Y, Z bugfixes").
- For heavy cross-cutting changes pair with the `dev` owner.

These steps keep long-running feature branches healthy, minimize unexpected conflicts at PR time, and preserve a clear history on `dev` and feature branches.

### Step 6: Completion (PR & Review)

1. Final Push: Ensure all local commits are on the server.

`git push`


2. Create Pull Request:

Source: `60-SCRUM-101-fix-database-schema`

Target: `backend` (Never target main directly!)

Description: Descriptive message describing changes made.

JIRA Update: Move ticket SCRUM-101 to "In Review".

### Step 7: Cleanup

Once the PR is merged into backend:

JIRA: Move ticket SCRUM-101 to "Done".

Git: Delete the local branch.

```
git checkout backend
git pull origin backend
git branch -d feature/PROJ-101-fix-database-schema
```

# Admin / Lead Commands (Integration)

Merging Section branches into the main pipeline.

## Update Dev (Weekly/Daily):

```
git checkout dev
git pull origin dev
git merge origin/backend  # or origin/ui
git push origin dev
```

## Release to Main (Milestones):

```
git checkout main
git pull origin main
git merge origin/dev
git push origin main
```