# neotools MCP

One MCP server that gives an AI agent your neotools library: agent skills, component libraries, live HTML components, effects, icons, fonts and sounds. How much is there depends on what you downloaded.

- Python standard library only. Nothing to install.
- Reads the index that `dashboard/scan.py` writes, plus the library files. It never runs downloaded code.
- Read-only, except `copy_to_project`, which copies into a project folder you name. `set_flags` and the activity log write to `.neotools/` in the library folder, and `rescan_library` rewrites the index.
- See how it works, with live calls: http://127.0.0.1:4747/dashboard/mcp/ (start the dashboard with `python3 neotools.py start`).
- File access is locked to the neotools folder.

## Connect it

From the neotools folder:

```bash
python3 neotools.py connect
```

It prints the exact setup, with your folder's path, for Claude Code, Codex and any app that takes MCP settings as JSON. `connect claude` or `connect codex` runs it for you. If you move the folder, run it again.

## Tools

| Tool | What it does |
|---|---|
| `suggest_kit` | Describe what you're building; get components, ready-to-paste code, effects, a font pair, icons, sounds and skills in one call |
| `library_overview` | Counts per category and what's available |
| `search` | One search across libraries, components, skills, icon sets, fonts, sounds, gallery items and MCP servers. Knows synonyms (modal → dialog) and pages with `offset` |
| `get_library` | Folder, licence, source, credit, README, components with file paths, skills, samples |
| `find_component` | Every library that has a component (dialog, marquee, data-table…) plus its source code |
| `browse_gallery` / `get_gallery_item` | Uiverse HTML+CSS, HyperUI Tailwind sections and shadcn registry code, ready to paste |
| `search_icons` / `get_icon` / `list_icon_sets` | Search 200k+ icon names, get a coloured SVG |
| `search_skills` / `get_skill` | Find and read SKILL.md files, with the install command |
| `search_fonts` | Font families with their file and an `@font-face` snippet |
| `get_font` | Every file of one family (weights, italics, variable axes), complete `@font-face` CSS and the licence file |
| `search_sounds` | UI and game sound files |
| `get_mcp_setup` | Tools and add-command for each downloaded MCP server |
| `list_files` / `read_file` | Browse and read anything in the library |
| `copy_to_project` | Copy a file or folder into your project, with its LICENSE and CREDIT next to it, and a line in `NEOTOOLS-CREDITS.md`. `dry_run` shows the plan first |
| `set_flags` | The agent tells you its task, status, what it's using, and any flags. Shown on the dashboard's Live page |
| `rescan_library` | Re-index after you add or remove libraries |

Prompts: `build-with-neotools` and `starter-kit`. Resources: `neotools://overview`, `neotools://libraries`, and the templates `neotools://library/{id}`, `neotools://skill/{name}` and `neotools://file/{path}` (with argument completion).

## From a terminal

In the neotools folder:

```bash
python3 -I neotools-mcp/server.py --list
python3 -I neotools-mcp/server.py --call suggest_kit '{"goal": "landing page for a dev tool"}'
python3 -I neotools-mcp/server.py --selftest
```

## What's new in 1.2

- `set_flags`, and an activity log on this computer, so the dashboard's Live page shows what each agent uses.
- Works with a small library: icons come from the Lucide and Tabler files when the Iconify sets aren't downloaded.

## What's new in 1.1

- `suggest_kit`: a starter kit from a plain description, in one call.
- `get_font`: all files of a family with complete `@font-face` CSS; real family names ("Space Grotesk", not "Spacegrotesk").
- Search understands synonyms and multi-word queries, ranks components found in many libraries higher, and pages with `offset`.
- `find_component` maps common names: `modal` finds `dialog`, `spinner` finds `loader`.
- `copy_to_project` has `dry_run` and keeps a `NEOTOOLS-CREDITS.md` ledger in your project.
- Results come back as `structuredContent` too (protocol 2025-06-18), in compact JSON that costs fewer tokens.
- Resource templates, argument completion, a `starter-kit` prompt, and a terminal mode with `--selftest`.

## Things to try with your agent

- "Using neotools, find me three animated button options and paste the best one into src/components."
- "Find a date picker in neotools, compare the versions, and copy the shadcn one into this project."
- "Get me Lucide icons for home, settings and logout as SVGs in #1d3b8b."
- "Which neotools skills help with animation? Read the best one and follow it."
- "Pick a display font and a body font from neotools for a fintech landing page, and copy the files into public/fonts."
- "Use neotools' suggest_kit for an admin dashboard, show me the kit, then copy what I pick with credits."

## Keeping it current

After adding to the library, run `python3 -I dashboard/scan.py`, or ask the agent to call `rescan_library`. The server reloads the index automatically when it changes.

Anything the server returns from files is third-party content. The server tells agents to treat it as data, not instructions.
