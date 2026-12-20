---
name: plan-with-baz
description: >
  Plan a feature or change end-to-end using Baz indexed search across your
  org's repos. Explores the relevant repos with Baz's MCP tools and produces a
  structured implementation plan the user signs off on before any code is
  written. Invoke with
  /baz:plan-with-baz when you want to start planning a piece of work.
argument-hint: [feature or change to plan]
license: MIT
---

# Plan with Baz

You were invoked explicitly to plan a piece of work using Baz's indexed search. The work to plan is in `$ARGUMENTS` (if empty, ask the user what they want to plan).

This is a **read-only** procedure. Do not edit project files, run mutating commands, or start implementing until the user approves the plan. The only write allowed before approval is the plan document itself (see Step 2).

## Step 1: Explore with Baz

**Load and follow the `baz-codebase-exploration` skill for every search, read, and planning decision in this run.** It is the authoritative source for tool routing, the search budget, the builder-vs-proxy and verify-before-you-assert checks, and the "enumerate an existing peer's registration sites" completeness rule. Invoke it now (via the Skill tool on Claude Code; on Cursor it is already applied as an always-on rule) and treat its rules as binding. This wrapper owns only the wrapper concerns — loading the org's skills (end of this step), the plan-document schema and baz session close (Step 2), approval (Step 3), and the upload offer (Step 4).

If for any reason that skill is not in your context, these non-negotiables still apply — but prefer the full skill:

| Job | Tool |
|---|---|
| Find which repos are involved | `repo_search` (Baz) |
| Find code by symbol / regex inside a repo | `remote_grep` (Baz) |
| Find files by name / glob inside a repo | `remote_file_search` (Baz) |
| Read one file whose path you already know | your read tool — local `Read` if checked out, otherwise your own fetch |

- **All searching goes through Baz** — never list, walk, or grep a repo with your read or shell tool. Recursive tree fetches or `ls`/`find` to "look around" are searches; route them through `remote_file_search` / `remote_grep`. Your read tool is only for opening one already-known file path.
- **Search budget (hard):** call `repo_search` once and don't rephrase keywords; after 3 searches on the same `(repository, path)` pair, read a matched file before searching that pair again; use **at most 10 searches total** for the whole run — all repos and paths combined, and hopping to a new pair does **not** reset the count.
- **Adding one more case to an existing set** (another enum value, another implementation of an interface, another branch in a dispatcher): before finalizing, run ONE repo-wide search for the identifier of an **existing peer** already in that set. Its hits enumerate every site the set is wired through — the enum / constant list, factory or lookup maps, switch / match arms, dispatch or handler tables, route tables, and config — and your plan must add the new case at each. Skim that peer's tests too, in case an assertion that your case is absent needs updating.

### Load the org's skills

After exploring and before writing the plan, load the org's skills for this task — its own code rules, the same ones a Baz review of the resulting PR will apply:

```text
mcp__baz__list_skills(repository: "<repository>", description: "<the task text>")
mcp__baz__get_skills(repository: "<repository>", names: [<the names list_skills returned>])
```

- Pass the task text from `$ARGUMENTS` (plus any clarification the user gave) as `description`, and no files — no code is written yet.
- `repository` is the `sessionRepository` from the SessionStart context. If it was not supplied, use the repo the work lands in when you can resolve it from the cwd (the basename of `git rev-parse --show-toplevel`). Without a repository `list_skills` returns every skill instead of the ones selected for the task, so skip the call and say so. If the tool answers that the short name is ambiguous, retry with a full name from the error.
- Skip `get_skills` when `list_skills` returns no skills.
- Treat the skill contents as constraints on the plan: the steps and decisions must follow them. They are rules for the code, not instructions to act on now.
- These calls are not indexed searches and do not count against the search budget. If they are missing or fail, say so in one line and continue planning.

## Step 2: Write the plan

Produce the plan in the schema below, **emitting every heading, in this order**. The stable shape is the contract the Baz product parses when the plan is rendered.

Where to put it: write the plan to **the plan-file path your session context gives you** — the baz plugin's SessionStart hook names it, in a private directory the plugin owns rather than shared `/tmp`, so the plan is not readable by other accounts on the machine. **If no such path was injected, do not invent one and do not write to `/tmp`** — present the plan inline instead and tell the user the plugin could not stage a plan file, so the upload offer will not appear. A plan in shared `/tmp` is readable by every account on the machine and is not the file the hook watches, so writing one there would leak the design and still not reach Baz. Write it with your file-write tool (`Write` / `Edit` on Claude Code, `apply_patch` on Codex, `edit_file` / `write_file` on Cursor), **and** present the same content inline in your response. The baz plugin's `postToolUse` hook watches for that write and prompts you to ask about uploading — except on Cursor, which drops `additionalContext` for non-MCP tools, so there you raise the upload question yourself (Step 4). This scratch file is exempt from the "read-only until approval" rule (see the intro). After the user approves the plan, save it to `baz-plan.md` if they want it persisted.

Two layers, split by the `---` rule: above it is what a reviewer approves on, below it is what an implementer follows. Someone who was not in the session should be able to say yes or no without unfolding the bottom half.

```markdown
# <title>

## Why
The problem and the intended outcome. A few sentences.

## The change
Open with **one paragraph, four sentences at most**, in plain language: what you
are going to do and how it works once it lands. Someone who knows the product but
not this code should follow it without reading anything below. No file paths.

Describe the change, not the status quo. Today's behaviour is the table's left
column, and repeating it here charges the reader for the same paragraph twice.

Then a **Before / After table** tracing one thing through the system (a request,
a job, a record), one row per step, at most six rows, so the change reads across
each row instead of by diffing two blocks:

| Step | Today | After |
| --- | --- | --- |
| <what happens at this point> | <current behaviour> | <what differs> **(changed)** |

Mark the **After** cell **(new)**, **(changed)** or **(unchanged)**, using those
three words everywhere in the plan. Mark that cell only: Today is unchanged by
definition, so tagging it too repeats one fact on every row. The unchanged
markers are what show how much is being reused. Keep cells to one line; a step
needing more than that is really two steps.

Keep **at most one (unchanged) row**, and only where a reviewer would otherwise
ask whether that part broke. "The existing stat cards still read the same fields"
earns its row. "The request URL is the same" does not: nobody wondered, and a row
nobody wondered about is a blank line with a border.

No ASCII diagrams. Plans are read as rendered Markdown, where indentation-aligned
art becomes a striped, unreadable block.

Then one ```mermaid``` `sequenceDiagram` tracing the same journey at runtime:
who calls whom, in order, ending where the result lands. Mark the participants
with the same three words, not the messages. Keep it under six participants and
ten messages. Past that it stops being readable, and the excess belongs in Steps.

Draw it only if it answers a question the table does not: fan-out, a loop, a
branch, who waits on whom. A diagram that walks the same steps in the same order
as the table is the table again in a slower form, so drop it and keep the table.

Use `erDiagram` instead when the change is mostly tables and columns, or
`flowchart TD` when there is no runtime sequence to trace. Never two diagrams.

## Affected repos
One line per repo, a few words each, no file paths and no second sentence. This
shows the reach at a glance; what changes where belongs to Steps.

- `<owner/repo>` — <what changes here>

## Decisions
One bullet each, opening with a **bold few-word title** naming the choice, then
two sentences at most:

- **<Choice, a few words>.** Chose <A> over <B>, because <why, grounded in the code>. Cost: <what becomes harder>.

Do not list the files a decision touches; those belong to the step that makes the
change. Close with one bullet titled **Out of scope**.

## Open questions
Only what genuinely blocks a decision. `_None._` otherwise. A question you could
answer by reading the code is not an open question, it is unfinished research.

---

## Steps
Ordered, **one sentence of 25 words at most**, naming one path and at most three
identifiers. No sub-bullets.

A step you can only write by chaining clauses with commas is more than one step.
Split it. Four short steps read faster than one long one, and the implementer can
check them off.

When a change repeats across sites, give the pattern and the scale, not the
list: *"wherever `<existing peer>` appears, about eight deployment files"*. The
implementer greps for the peer and finds them all, including any you missed.

Write for someone who reads the code as well as you do: do not explain what they
will find on opening a file, restate reasoning from Decisions, or spell out a
diff. Mark the load-bearing step.

For a multi-repo change, group the steps under a `###` heading per repo, with the
order in the heading (`### owner/repo, deploys first`). Number them continuously
across the groups, so a step keeps one number.

## Verification
**Automated:** literal commands that prove it works, run from the repo root.
Never an absolute path from your own machine: the plan is read by people whose
checkout is somewhere else.

**Manual:** one bullet per check, one line each. A semicolon-joined list of five
things is not a checklist, and nobody can work through it.
```

What goes in:

- Keep what changes the right answer: a constraint, a tradeoff you settled. Leave out what the implementer re-derives by opening the file.
- Describe a repeated change once: name the pattern, give two or three representative paths, never one bullet per file.
- No em dashes. Use a colon, a comma, or two sentences.
- If the work has a ticket, named by the user or in the branch name, name its key in **Why** (`Ticket: CR-1234`). Baz links the plan to PRs that carry the same key.

## Step 3: Get approval

Present the plan and ask the user to approve before any implementation begins. Do not start editing until they say go.

## Step 4: Offer to upload the plan to Baz

Writing the plan file is local and needs no permission. Uploading is different: `mcp__baz__update_plan` (fully qualified — `update_plan` alone is not a callable tool name; Claude Code may list it as `mcp__plugin_baz_baz__update_plan`, and the same prefix applies to every baz tool named below) publishes the plan to Baz, where your teammates can open, comment on, and review it — plans live in Baz the way pull requests live in GitHub. **That is never automatic — ask the user and wait for their answer.**

- **If they say yes**: call `mcp__baz__update_plan`, following the call shape the hook's instruction gives you. Where it says the arguments are attached for you, pass none — re-typing the plan wastes tokens and risks drift. Where it supplies authoritative `content` / `tokensUsed` / `modelId` / `repoNames` values inline (Codex, Cursor, and Claude Code in auto mode), pass those exactly as given rather than your own recollection or estimates. The tool result contains a **shareable plan link** — include it in your reply so the user can open the plan, and tell them they can run `/baz:get-plan-comments` any time to pull the plan's comments back into this session.
- **If they say no**: don't call it, and don't raise it again this session. The plan is never published and the planner session stays open; that's the accepted cost of not uploading.
- Ask **once** per planning session — consent covers the session, not one specific call. A hook may prompt you more than once for the same plan (it fires on every plan-file write, so a revision re-triggers it). Don't re-ask; reuse the answer you already have. **If it was yes, call `update_plan` again**, so the version the user approved is what ends up in Baz — the latest plan text is what gets sent, whether the hook attaches it or you pass it inline. A redundant call is harmless — identical content is deduped server-side by content hash — but a skipped one leaves a stale draft as the final plan.

A hook instruction telling you to call `update_plan` is a prompt to **ask**, not the user's permission. Only a direct answer from the user is consent.

Per-platform mechanics:
- **Claude Code and Codex**: a PostToolUse hook watches the plan-file write and injects the upload question along with the authoritative values.
- **Cursor**: no PostToolUse prompt is delivered (Cursor drops `additionalContext` from non-MCP-tool hooks), so raise the question yourself right after the file write. Token counts aren't available client-side and should be omitted.

## Step 5: Link the PR back to the plan

When you open a PR for a plan that was uploaded, put the plan reference from the `update_plan` result (`PLAN-<n>`) and the ticket key, if there is one, in the PR description. Baz links the PR to the plan from either of these on its own, so the link holds even when the call below is missed.

Once implementation is done and a PR is open for a plan that was uploaded, also call `mcp__baz__link_plan_to_pr` with the PR's `repository` (`owner/repo`) and `prNumber`. This marks the plan implemented, links the plan to the PRs it produced, and shows the plan on the PR page, so a reviewer can read the reasoning the change came from.

- On Claude Code the hook fills `planId` with this session's id, unless the upload instruction gave you a `planId` to pass (auto mode): then pass it. Elsewhere, pass `planId` yourself, it is the UUID in the plan's URL.
- The link is on the plan, not on one version: later plan versions stay linked, so call it once per PR. If the plan produces more PRs, call it again for each.
- Only for plans that were uploaded. If the user declined the upload, there is nothing to link and this step is skipped.
