---
sidebar_position: 3
title: wio diff
---

# `wio diff`

Show what would change if you ran `wio push` right now. Compares local files against the last deployed bundle. Does not upload anything.

## Usage

```bash
wio diff
```

## Flags

| Flag | Description |
|---|---|
| `--help` | Show usage |

## Behavior

- Reads `wio.yaml` for the last-deployed file manifest (stored by `wio push`)
- If no local manifest exists and you are logged in, falls back to fetching the manifest from the server
- Compares the manifest against the current local file set
- Prints added (`+`), modified (`~`), and removed (`-`) files
- If `wio push` has never run, reports all files as new
- `wio.yaml` is always excluded from comparison (it is never deployed)

## Example output

**Changes exist:**

```
  Changes since last deploy
  ──────────────────────────

  + blog/post-2.html
  ~ index.html
  - old-banner.png

  Run wio push to deploy these changes.
```

**Nothing changed:**

```
  No changes since last deploy.
```

**Never deployed:**

```
  No previous deploy found.
  All files would be uploaded on first push.
  Run: wio push to deploy first.
```

## Errors

| Condition | Message | Fix |
|---|---|---|
| No `wio.yaml` found | `No wio.yaml found` | Run `wio init <name>` or `wio link <name>` to create a project here. |

:::tip
Run `wio diff` before `wio push` to review changes, especially in CI pipelines.
:::
