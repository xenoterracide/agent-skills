<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
-->

# gh CLI

Read this when MCP tools are unavailable. Set `GH_PAGER=cat` on gh commands;
gh paginates output otherwise.

## Read the head SHA

```bash
gh pr view <n> --json headRefOid --jq .headRefOid
```

## Post a review with inline comments

POST the review with its JSON body on stdin:

```bash
gh api --method POST "repos/{owner}/{repo}/pulls/<n>/reviews" \
  --input - --jq .html_url <<'EOF'
{
  "commit_id": "<head SHA>",
  "event": "REQUEST_CHANGES",
  "body": "Not on the diff:\n\n- `src/app.sh:8` ...",
  "comments": [
    {
      "path": "src/app.sh",
      "line": 12,
      "side": "RIGHT",
      "body": "**Important:** ..."
    }
  ]
}
EOF
```

The command prints the review URL. Report it. The anchoring rules — `side`,
`line`, `start_line`, the 422 handling — live in `SKILL.md`; they bind this
route too.

## Skip findings the bot already posted

```bash
gh api --paginate "repos/{owner}/{repo}/pulls/<n>/comments" \
  --jq '.[] | select(.user.login == "<bot login>" and .line != null)
        | "\(.path):\(.line) \(.body)"'
```

## GraphQL via CLI

Use `gh api graphql` for operations REST does not cover.

### Query Review Threads

```bash
gh api graphql -f query='
query {
  repository(owner: "OWNER", name: "REPO") {
    pullRequest(number: N) {
      reviewThreads(first: 100) {
        nodes {
          id
          isResolved
          comments(first: 1) {
            nodes {
              id
              body
              author { login }
            }
          }
        }
      }
    }
  }
}' --jq '.data.repository.pullRequest.reviewThreads.nodes | map(select(.isResolved == false))'
```

### Reply to Review Thread

```bash
gh api graphql -f query='
mutation {
  addPullRequestReviewThreadReply(
    input: {
      pullRequestReviewThreadId: "THREAD_ID"
      body: "Fixed in commit SHA"
    }
  ) {
    comment { id }
  }
}'
```
