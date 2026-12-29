---
name: tasks
description: "Reads, creates, and updates records in bb Tasks. Use when a prompt mentions a task key such as ABC-12, or to file, list, hand off, or finish tracked work."
---

# Tasks

Keep the task's record useful, and report the outcome where the work is tracked.

## Work a task

1. **Read it before acting**: `bb tasks show ABC-12`. It has the description,
   status, subtasks, comments, attachments, worker threads, and their pull
   requests. Add `--json` when the result drives commands or code.

2. **Fetch the attachments that matter** instead of guessing what is in them:

   ```sh
   bb tasks attachment get <attachment-id> --out <path>
   ```

3. **Attach this thread** if it wasn't delegated from Tasks:
   `bb tasks attach ABC-12`. Workers attach without `--main`; see
   [Main thread](#main-thread).

4. **Do the work.** Comment at each real milestone: a finished investigation, a
   change ready to validate, a blocker. Say what changed or was learned, what
   validation ran, and what risk is left. No progress pings or play-by-play.

   ```sh
   bb tasks comment ABC-12 --body "Implemented the change; focused validation now passes."
   ```

5. **Attach results** that belong with the task, such as a report or screenshot:

   ```sh
   bb tasks attachment add ABC-12 --file ./report.md
   ```

6. **Set the status**: `done` only when the completion criteria are met,
   `in_review` when a person or agent still has to review.

   ```sh
   bb tasks update ABC-12 --status in_review
   ```

   If you are blocked, keep the status accurate, and comment with the blocker,
   what you tried, and what would unblock it.

Statuses are `backlog`, `todo`, `in_progress`, `in_review`, `done`, and
`canceled`.

## Main thread

A task can have one main thread, shown at the top of the task page. The first
dispatch to a task with no attached threads becomes its main thread. Nothing else
picks one: a later dispatch, a plain attach, thread hierarchy, and preset names
never do. A replacement manager attaches with `--main`, which replaces the
current one:

```sh
bb tasks attach ABC-12 --main
bb tasks main set ABC-12 --thread thr_manager
bb tasks main clear ABC-12
```

`main set` accepts any thread already attached to the task and defaults to the
current thread. `main clear` leaves every thread attached. Detaching the main
thread removes the marker and never promotes another thread.
`bb tasks threads ABC-12` lists the main thread first, then live threads, newest
first. It shows the marker in its MAIN column, and as `isMain` with `--json`.

## Link tasks in responses

When you refer the user to a task, including one you just made, put this on its
own line instead of writing the key as text:

```md
::task{key="ABC-12"}
```

It shows a live card. An optional `title="…"` is shown while it loads, or if the
key no longer resolves.

## Find and organize

- `bb tasks list` returns 100 rows; pass `--limit 1-500`. For the next page,
  repeat the same filters and sort with `--cursor <nextCursor>`. Any change to
  the list makes a cursor stale, so start again without it.
- `--sort created` and `--sort updated` list the newest tasks first, by creation
  or last change.
- `--project` takes a tracker project such as `ABC`, never a bb project ID
  (`proj_...`). `bb tasks project list` shows both.
- `bb tasks status` reports on the plugin. For a task's status, use
  `bb tasks list --status <status>`.
- `bb tasks update ABC-12 --parent ABC-10` makes it a subtask, and `--no-parent`
  moves it to the top level.
- `bb tasks move ABC-12 --project XYZ` moves it with its subtasks. It gets a new
  key; use that from then on, though the old one still resolves.
- `bb tasks detach ABC-12 [--thread <id>]` removes a thread that is done with
  the task, such as one that was replaced. Without `--thread` it detaches this
  one.
- `comment --notify` also sends the comment to the thread behind the task's
  latest agent reply, and wakes it if idle. Use it only when that thread should
  act. With no earlier agent reply, the comment is only recorded.
- Repeat `--label`, `--status`, `--priority`, `--add-label`, and
  `--remove-label`, or separate values with commas.

## Read when needed

- [references/attachments.md](references/attachments.md): attach to a comment or
  a new task, remove files, or choose the machine (always, in a thread without
  an environment).
- [references/delegation.md](references/delegation.md): dispatch a task to an
  agent, set up execution presets, or start a thread from a preset without a
  task.
