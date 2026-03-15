---
sidebar_position: 2
title: wio pull
---

# `wio pull`

Download the remotely deployed files and write them to the local directory. Fetches the server's current archive and saves the manifest to `wio.yaml`.

Use this after linking a repo to get the remote files locally before making changes.

## Usage

```bash
wio pull
```

## Flags

| Flag | Description |
|---|---|
| `--help` | Show usage |

## Behavior

- Requires `wio.yaml` and an auth token
- Fetches both the deployed file archive and manifest from the server
- Compares remote files against local files by SHA-256 hash
- New remote files are written to disk automatically
- If local files differ from remote (conflicts), prompts interactively to replace all, merge file-by-file, or abort
- In non-interactive mode (no TTY), all remote files are written without prompting
- Updates `wio.yaml` with the latest manifest

## Example output

**Files written:**

```
  Pulling my-portfolio...  3 to add, 1 changed

  ? How do you want to proceed?
  > Replace all  — overwrite local with remote
    Merge        — choose per changed file
    Abort

  ✓ 4 files written
  ✓ config updated    wio.yaml

  Next →  wio diff
```

**Already up to date:**

```
  ✓ Already up to date
```

## Errors

| Condition | Message | Fix |
|---|---|---|
| No `wio.yaml` found | `No wio.yaml found` | Run `wio init <name>` or `wio link <name>` to create a project here. |
| Not logged in | `Not logged in` | Run `wio login <your-tag>` first. |
| Site not found on server | `Site "my-portfolio" not found` | Run `wio push` to deploy it first. |
| Network error | `Could not reach wio.onl` | Check your connection. Status: wio.onl/status |

:::note
Requires authentication. Run `wio login <user-tag>` first.
:::

:::tip
The typical workflow after cloning:
```bash
wio login <your-tag>
wio link my-site  # requires auth
wio pull          # download remote files
wio diff          # see what's changed locally
wio push          # deploy
```
:::
