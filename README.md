# neotools

Agent skills and free design assets in one folder on your computer. Paste one short prompt into any AI agent and it knows how to use them. A local dashboard shows what your agents are using right now.

**[See the website](https://neotools.space/)**, [search all 200 libraries](https://neotools.space/library/), or [compare the same page built with and without neotools](https://neotools.space/compare/).

![The Live page: one agent blocked with a needs-review flag, another building a pricing page](docs/live.jpg)

You need Python 3.8 or newer. There is nothing else to install.

> **Tested on macOS only so far.** It is written to work on Windows and Linux too, but nobody has tested it there yet. If something breaks, please [open an issue](https://github.com/mythosbrain/neotools/issues).

## Start

1. Get the files. On GitHub, press **Code**, then **Download ZIP**, and unzip it where you want to keep it. If someone sent you `neotools.zip`, unzip that.
2. Open a terminal in the `neotools` folder and run:

```bash
python3 neotools.py start
```

On Windows, use `py` instead of `python3`, or double-click `Start neotools.bat`. On a Mac you can also double-click `Start neotools.command`; the first time, macOS may block it because it was downloaded, and the terminal command above works either way.

The first run asks what to download:

| Choice | What you get | Size on disk |
|---|---|---|
| starter | Popular skills, components, effects and icons | about 160 MB |
| skills | Every agent skill in the list | about 750 MB |
| everything | All 200 libraries | about 7 GB |

Then the dashboard opens in your browser. Next time, the same command only opens the dashboard.

## Give it to your agent

In the dashboard, press **Copy mini prompt** and paste it into Claude Code, Codex, Cursor or any agent that can read files and run commands here. The prompt has the path of this folder, how to find skills, and how to report what it's doing.

To always have certain skills in the prompt, open **Skills** and press **Add to prompt** on each one. From a terminal:

```bash
python3 neotools.py prompt --copy
```

### Optional: connect the MCP server

The mini prompt works on its own. With the MCP connected, the agent gets 21 tools and its calls show up in the dashboard by themselves.

```bash
python3 neotools.py connect
```

This prints the setup for Claude Code, Codex and other apps. `connect claude` or `connect codex` runs it for you.

## Manage skills

![The Skills page, with buttons to add each skill to the prompt or switch it on in Claude Code](docs/skills.jpg)

In **Skills**, each skill has two controls:

- **Add to prompt** names it in your mini prompt. Nothing is copied.
- **Claude Code** switches it on for every new Claude Code session, by copying it to `~/.claude/skills`. Switching it off moves that copy to `.neotools/removed`. Skills you added yourself are never touched.

## See what your agent uses

**Live** in the dashboard shows each agent, its task, the skills and libraries it uses, and the flags it set. Agents set flags with the `set_flags` tool, or without MCP:

```bash
python3 neotools.py flag --agent my-agent --task "Pricing page" --status working --using skill:frontend-design --flag needs-review
```

Status is `working`, `waiting`, `blocked` or `done`. Flags are any short label.

Live shows only what goes through neotools. If an agent uses a skill from somewhere else and doesn't flag it, it won't appear.

## Get more, or check it

```bash
python3 neotools.py list
```

```bash
python3 neotools.py get lucide-static hyperui
```

```bash
python3 neotools.py doctor
```

To test a change to neotools itself, run the new-user test. It works in a temporary folder and downloads about 160 MB:

```bash
python3 tests/smoke.py
```

## Privacy and safety

- The dashboard answers only on this computer. Nothing is sent anywhere; the activity log is `.neotools/events.jsonl` in this folder.
- Downloads come straight from each project on npm or GitHub. GitHub ones are the project's latest version, so they can change over time.
- neotools never runs what it downloads, except the previews and effect demos you open in the dashboard. Those are isolated from the dashboard itself.
- Skills are instructions written by other people. Read one before you switch it on.

## Licences

neotools' own code is under the [MIT licence](LICENSE). The libraries it downloads are not covered by it: every library keeps its own licence and a `CREDIT.md`. Check them before you publish something built with one. See [THIRD-PARTY.md](THIRD-PARTY.md) for what ships inside this download.
