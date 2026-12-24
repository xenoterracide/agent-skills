---
name: completion-retrospective
description: |
  Use when a ticket is done and you need a session review of wasted tokens,
  repeated steps, and avoidable work. Use after a done ticket to record the
  savings as tracker work.
---

# Completion Retrospective

Read `.config/agent/project.yaml` before tracker work. When it is missing, stop
and name the path. Use `jira-workflow` for issue operations and `hemingway` for
prose. Follow this procedure without follow-up questions.

## Required Companion Skills

- **`jira-workflow`** — issue reads, creates, moves, comments, links, and ranks
- **`hemingway`** — issue descriptions and comments are prose

## Tracker calls

Use `createJiraIssueLink` with `linkType: Relates`. Pass the finding issue as
`inwardIssue` and the completed ticket as `outwardIssue`. Use `editJiraIssue`
with `rankBeforeIssue` or `rankAfterIssue` for rank calls. Omit
`rankCustomFieldId`.

## Procedure

Take the completed ticket key from the caller. When the caller omits it, use the
ticket just moved to done.

1. Read `.config/agent/project.yaml`. Read the ticket. Confirm its status
   matches `tracker.statuses.done`. Stop when it does not. If no key is
   available and no ticket was just moved, stop and name the missing key.
2. Review the session before the move to done, including subagent work. When no
   session history is available, report no findings. Look for redundant reads,
   extra tool calls, verbose command output, repeated commands, long prose, and
   slow checks. Exclude this retrospective's own calls.
3. Write one finding per waste. Each finding names the skill, command, or file
   to change and the expected saving in tokens or steps. Findings without a
   named target become observations.
4. Read open issues in `tracker.project` with one JQL statement:
   `project = <tracker.project> AND statusCategory != Done ORDER BY key ASC`.
   This statement replaces the `jira-workflow` project read. Do not run the
   generic `project = <tracker.project> ORDER BY key ASC` query.
   Treat issues whose status category is not Done as open. Treat a finding as a
   duplicate when an open issue names the same target and the same change,
   whatever the wording or count.

   Use the duplicate issue as the repeat target.

   When the duplicate issue has no outward `Relates` link to a completed
   ticket, keep the repeat as an observation. Do not create a task, add a
   link, or change priority.

   When it has such a link, add an outward `Relates` link to the completed
   ticket when absent.
   Count one link per completed ticket.
   Count only outward `Relates` links whose target status is `tracker.statuses.done`.
   Ignore repeat mentions inside one session. Map the distinct count to
   `1 Lowest, 2 Low, 3 Medium, 4 High, 5 or more Highest`. Change priority
   only when the bucket changes.

   Add the target to the affected keys when its priority bucket changes.

5. Create a `Task` issue in `tracker.project` for each actionable finding.
   Parent each `Task` to `tracker.retrospective_epic`. Set priority to Lowest.
   Use `Cut <named target>: <saving>` as the summary. Set the label to the full
   list containing only `<tracker.labels.project_prefix><repo>`. Confirm the
   issue lands in `tracker.statuses.captured`. Use the `jira-workflow` move rule
   when it does not. Add one outward `Relates` link from the new task to the
   completed ticket.
6. Rank the affected keys. Affected keys are children of
   `tracker.retrospective_epic` that were created in this run or whose
   `Relates` links changed in this run.
   Skip keys with no slot among epic children.
   Read children of `tracker.retrospective_epic` in rank order.
   Record the slots held by affected keys. Treat a missing link as count 1.
   Sort affected keys by priority bucket highest first, then distinct
   completed-ticket link count largest first, then key ascending.
   Build the target sequence by replacing the recorded slots with the sorted
   keys. Keep every other child in its current position.
   Leave other backlog ranks unchanged.
   Split the target sequence into contiguous runs of affected keys.
   For each run followed by an unaffected child, use `rankBeforeIssue`.
   Process its keys in target order. Anchor each call to that child.
   For the run ending at the last position, use `rankAfterIssue`.
   Process its keys in reverse target order.
   Anchor each call to the child before the run.
   When no unaffected child exists, use `rankBeforeIssue`.
   Process all keys except the last in target order.
   Anchor each call to the last key.
   Re-read children in rank order. Confirm the target sequence.
   Stop and report the mismatch when the order differs.
7. Add one comment to the completed ticket when observations exist.
   Use a separate comment call with the observations from step 4.
   Skip the comment when no observations exist.
8. Report the created keys. Report the comment ID only when a comment was
   posted. Report "no findings" when both lists are empty. Do not change the
   completed ticket's status. Add a findings summary. For each finding, list
   its target, saving, duplicate status, issue key or observation, and any
   priority, link, or rank change.

## Issue text

Use this shape for each finding description:

```markdown
Session finding: <what repeated or cost tokens, with a count>
Change: <skill, command, or file>
Expected saving: <tokens or steps per ticket>
```

Use this shape for each observation in the comment:

```markdown
Observation: <what happened>. No change proposed.
```

## Non-goals

- No automatic reparenting of legacy tasks.
- No new status or transition.
- No change to observation comments.

<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
-->
