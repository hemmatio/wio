---
sidebar_position: 5
title: wio link
---

# `wio link`

Attach an existing project directory to a Wio site. Creates `wio.yaml` and syncs the remote manifest. Use this when you already have a site on Wio and want to connect a local directory to it.

## Usage

```bash
wio link <site-name>
wio link my-portfolio
```

## Arguments

| Argument | Required | Description |
|---|---|---|
| `site-name` | Yes | Site name to link to. Must already exist on the platform and be owned by you. |

## Flags

| Flag | Description |
|---|---|
| `--help` | Show usage |

## Behavior

- Requires authentication (run `wio login` first)
- Validates the site name format
- Checks that the named site exists and you are the owner
- Writes `wio.yaml` with the site name, auth token, and remote manifest
- Creates `AGENTS.md`, `CLAUDE.md`, and `GEMINI.md` from the sample template (non-fatal if missing)
- If a `.git` directory exists, appends `wio.yaml` to `.gitignore`

## Files created

| File | Description |
|---|---|
| `wio.yaml` | Project config with site name, auth token, and remote manifest |
| `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` | Agent instruction files (created if sample is available) |

## Example output

```
  Linking to my-portfolio...

  ✓ wio.yaml created
  ✓ project linked
  ✓ AGENTS.md, CLAUDE.md, GEMINI.md created
  ✓ wio.yaml added to .gitignore

  Next →  wio pull
          wio push
```

## Errors

| Condition | Message | Fix |
|---|---|---|
| Not logged in | `Not logged in` | Run `wio login <your-tag>` first. |
| Invalid name format | `Invalid site name "my site!"` | Names must be 1–32 chars, lowercase letters, numbers, and hyphens only. |
| Site doesn't exist | `Site "my-site" not found` | Run `wio init <name>` to create it. |
| Site owned by someone else | `You do not own site "my-site"` | Check the site name or log in with the correct account. |
| `wio.yaml` already exists (non-TTY) | `wio.yaml already exists. Aborting.` | Remove `wio.yaml` or run interactively to be prompted. |
| `wio.yaml` already exists (interactive) | Prompt: `wio.yaml already exists. Override? (y/N)` | Enter `y` to overwrite or `N` to abort. |

:::note
Requires authentication. Run `wio login <user-tag>` first.
:::
