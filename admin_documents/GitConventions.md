# JIRA, GitLab & Git

Concept: Work flows from JIRA Issue $\rightarrow$ GitLab Issue $\rightarrow$ Feature Branch (from `dev`) $\rightarrow$ Dev $\rightarrow$ Main.

`main`: Production code.

`dev`: Integration branch (primary development target).

`[issue-id]-[issue-name]`: Working branch

## Workflow Evolution

**Phase 1 (MVP):** The project used long-running service branches (`frontend`, `backend`, `database`, `ml_service`) to allow rapid, isolated setup of core domains without immediate cross-service dependencies.

**Phase 2 (Semester 2 onwards):** As the project matured, these long-running branches resulted in complex, high-risk merge conflicts. The team transitioned to an **issue-driven feature-branch workflow** where all development ties directly to specific GitLab issues, with branches created from and merging back into `dev`.

# The Workflow Loop

### Step 1: JIRA & GitLab (Planning)

1. Create Issue: Create a card on the JIRA Kanban board (e.g., SCRUM-427).

2. Create/Link GitLab Issue: Create a corresponding GitLab issue or link an existing one to the JIRA issue. The GitLab issue number will be used for your branch name.

3. Status: Move the JIRA card to "In Progress".

4. Get IDs: Copy the JIRA Issue Key (e.g., SCRUM-427) and the GitLab Issue number (e.g., #305).

### Step 2: Git Setup (Targeting)

Scenario: JIRA issue SCRUM-428 is assigned to you, with a corresponding GitLab issue #306.

1. Update your local repository and switch to `dev`:
```
git fetch --all
git checkout dev
git pull origin dev
```

2. (Optional) If your work is blocked waiting for another pending merge request, you may base your branch on an active issue branch instead of `dev`. Otherwise, proceed directly to Step 3.

### Step 3: Create Branch (Execution)

1. Create your branch using both the GitLab issue ID and JIRA issue ID in the name. This automatically links the branch to both systems.

Format: 
```<gitlab-issue-id>-<jira-issue-id>-<short-description>```

Example (for GitLab issue #306, corresponding to JIRA SCRUM-428):
```git checkout -b 306-scrum-428-update-git-conventions-documentation```



Step 4: The Work (Development)

1. Write code, test, and commit.

2. Check status: git status

3. Stage files: git add .

4. Commit:

`git commit -m "Updated user table schema columns"`


5. Push:

`git push -u origin feature/PROJ-101-fix-database-schema`


### Step 5: Maintenance (Syncing)

Scenario: You've been working for 2 days. The `dev` branch has changed.

Do NOT rebase. Merge the `dev` updates into your branch to keep it up to date. This minimizes conflicts later.

1. Fetch latest server info
`git fetch --all`

2. Ensure you are on your feature branch
`git checkout 306-scrum-428-update-git-conventions-documentation`

3. Merge `dev` into yours
`git merge origin/dev`


### Step 5a: Handling Merge Conflicts (If they happen)

If Step 5 results in a conflict, Git will pause and tell you which files are affected.

1. Open the file: Look for the conflict markers:

```
<<<<<<< HEAD
var database = "NewLocalCode";
=======
var database = "CodeFromDevBranch";
>>>>>>> origin/dev
```

2. Edit: Delete the markers (<<<, ===, >>>) and choose the correct code (or combine them).

3. Stage: Tell Git you fixed it.

`git add filename.js`


4. Finish: Complete the merge.

`git commit -m "Resolved merge conflict with dev"`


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

### Step 6: Completion (MR & Review)

1. Final Push: Ensure all local commits are on the server.

`git push -u origin 306-scrum-428-update-git-conventions-documentation`

2. Create Merge Request:

Source: `306-scrum-428-update-git-conventions-documentation`

Target: `dev` (Never target main directly!)

Description: Descriptive message describing changes made. Reference the JIRA issue in the MR description (e.g., "Closes SCRUM-428").

GitLab: The MR should auto-link to the GitLab issue (#306) via the branch name. Link the JIRA issue (SCRUM-428) in the description for cross-system tracking. Once merged, both issues can be closed or marked as done.

### Step 7: Cleanup

Once the MR is merged into `dev`:

GitLab: The issue can now be closed (automatic if MR has a closing keyword in the description).

Git: Delete the local and remote branches (GitLab will offer to delete the remote branch automatically).

```
git checkout dev
git pull origin dev
git branch -d 306-scrum-428-update-git-conventions-documentation
```

# Admin / Lead Commands (Integration)

Coordinating merges from `dev` to `main`.

## Review Merge Requests:

Ensure all MRs targeting `dev` are reviewed and tested before merging. MRs should be small, focused, and tied to specific GitLab issues.

## Release to Main (Milestones):

```
git checkout main
git pull origin main
git merge origin/dev
git push origin main
```

Tag releases appropriately after merging to `main`.