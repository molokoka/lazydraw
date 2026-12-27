# lazydraw (highstat fork)

[![license](https://img.shields.io/github/license/highstat/lazydraw)](LICENSE)
[![repo](https://img.shields.io/badge/github-highstat%2Flazydraw-blue)](https://github.com/highstat/lazydraw)

```
  ┌─────────────────────────────────────────────────────────────────┐
  │ ≡ │ box select arrow line text eraser │ export │ ⟲ ⟳ │ ⚙ │ ?    │
  └─────────────────────────────────────────────────────────────────┘

  ┌──────────┐      ┌──────────┐       ┌─────────┐      ┌─────────────┐
  │    I     ├─────►│   love   ├───┬──►│   bun   ├─────►│   lazydraw  │
  └──────────┘      └──────────┘   │   └────┬────┘      └──────┬──────┘
                                   │        │                  │
                                   │        │                  │
  ┌──────────┐      ┌──────────┐   │   ┌────┴────┐      ┌──────▼──────┐
  │   draw   │◄─────┤   fast   │◄──┘   │ highstat│      │   Saved.    │
  └──────────┘      └──────────┘       └─────────┘      └─────────────┘
```

`lazydraw` is a fast, responsive terminal ASCII diagram editor and sketching tool for building flowcharts, architecture diagrams, and tables in your terminal, with export to ASCII, UTF-8, Markdown, and PNG.

> **Note**: This is an enhanced fork maintained by [highstat](https://github.com/highstat) with macOS shortcuts, Kitty keyboard protocol support, contextual table generation, floating selection mini-bar, direct PNG export, and improved saving UX.

---

## What's Changed in this Fork (New Features & Enhancements)

- **First-Class macOS `Cmd+Z` / `Cmd+Shift+Z` Undo/Redo**:
  - Full Kitty Keyboard Protocol progressive enhancement (`\x1b[>1u` and CSI `u` escape sequence normalization).
  - Works natively with modern terminals: Ghostty, Kitty, WezTerm, iTerm2, Alacritty, and Apple Terminal.
  - Sanitized modifier parsing so modifier keys don't interfere with Backspace or Delete.

- **Floating Context Mini-Bar over Selections**:
  - 1-click contextual action bar floating directly above the active selection:
    `[Shape: rect]` · `[Style: single]` · `[Dup]` · `[Align]` · `[Del]` · `[✕]`.
  - Can be dismissed instantly via the `[✕]` button, toggled in Settings (`Ctrl+,`), or via Command Palette (`view:toggleMiniBar`).

- **Contextual ASCII & Markdown Table Generator (`Cmd+T` / `app:insertTable`)**:
  - Insert customizable grid tables (`<cols>x<rows>`) with single, double, or dashed borders.
  - **Smart Placement**: Automatically creates the table directly at your active selection or mouse cursor instead of viewport center.

- **Native High-Resolution PNG Export (`--format png`)**:
  - Export diagrams directly to clean, retina-ready PNG images powered by `@resvg/resvg-js`.
  - Available both in CLI (`lazydraw export <name> --format png -o diagram.png`) and inside the interactive TUI export panel.

- **Transparent Saving & Workflow Indicators**:
  - **Interactive Status Bar Indicator**: Click or inspect `[● Unsaved (Save)]` / `[✓ Saved]`.
  - **Save As... Dialog (`Cmd+Shift+S`)**: Save drawings to custom names and paths on disk.
  - **Quick Save Actions**: Immediate `[save]` and `[save as...]` buttons inside the file browser popover.

- **Reliable Text Tool & Auto-Commit**:
  - Text input is never lost or discarded when switching tools or clicking another position; uncommitted text automatically commits to the canvas.

- **Curated & Collapsible Themes**:
  - Shows top 10 popular themes by default (`terminal`, `tokyo-night`, `catppuccin`, `dracula`, `nord`, `gruvbox`, `one-dark`, `monokai`, `night-owl`, `github-light`).
  - Click `[+36 more...]` to view the full library of 46 themes.

- **Full Unicode & Cyrillic Support**:
  - Drawing file names preserve Russian and international Unicode characters without corrupting `.ld.json` paths.
  - Brush / eraser size shortcuts support both `[` / `]` and Russian keyboard layout `х` / `ъ` with visual feedback toasts.

- **Full Selection Deletion**:
  - `Ctrl/Cmd+A` followed by `Del` or `Backspace` reliably wipes the entire selection across all tools.

---

## Install

### 1-Line Installer (Zero Dependencies, Standalone Binary)

No Bun, Node.js, or external runtimes required. Automatically downloads the compiled binary for your OS and architecture:

**macOS & Linux**:
```sh
curl -fsSL https://raw.githubusercontent.com/highstat/lazydraw/main/install.sh | bash
```

**Windows (PowerShell)**:
```powershell
irm https://raw.githubusercontent.com/highstat/lazydraw/main/install.ps1 | iex
```

---

### Via Bun

```sh
# Run instantly from GitHub
bunx github:highstat/lazydraw

# Install globally
bun install -g github:highstat/lazydraw
```

---

### From Source

Requires [Bun](https://bun.sh) (v1.3+).

```sh
git clone https://github.com/highstat/lazydraw.git
cd lazydraw
bun install
bun run build # builds standalone binary at dist/lazydraw
```

---

## Usage

```sh
lazydraw                     # open the last drawing
lazydraw architecture        # open or create a drawing by name
lazydraw ./diagram.ld.json   # open a specific file
lazydraw --import notes.txt  # import text as a diagram
lazydraw architecture --no-watch         # don't reload when the file changes on disk
lazydraw architecture --agent-pane w1:p1 # Herdr pane that comments are sent to
```

### Working beside a coding agent

**Live reload.** When another program writes the open file, lazydraw reloads it within a second and keeps your viewport; `u` undoes the reload. If you have unsaved edits, nothing is overwritten: saving pauses and lazydraw asks whether to keep yours or take theirs. `Esc` postpones the choice, and `Space w` or the status bar chip brings it back. The version you don't pick is saved to the version history (`Space u`). Saving always checks the file first, even with `--no-watch`.

**Comments for an agent.** `Space a c` comments on the selection; with nothing selected, drag over an area or click a box first. Commented areas are tinted and numbered, and a list with the same numbers stays at the bottom. `Space a l` moves into the list to edit or delete. `Space a s` sends all comments as one message: the file path, then each comment with its ASCII in a code fence. Without comments, `Space a s` asks for one about the selection or the whole drawing. Comments live in memory until they are sent, and mark a place on the canvas rather than follow a box that moves. Inside [Herdr](https://herdr.dev) the message lands in the agent's input as a draft that you review and submit yourself; `Space a S` submits it for you. The target is the pane given by `--agent-pane` or `LAZYDRAW_AGENT_PANE`; without one, you pick from the running agents. Outside Herdr, or when the agent can't take a draft, the message is copied to the clipboard.

### Exporting from CLI

Export a drawing directly to PNG or ASCII text without launching the TUI:

```sh
# Export to high-res PNG image
lazydraw export architecture --format png -o architecture.png

# Export to ASCII with Markdown code fence
lazydraw export architecture --basic --fenced -o diagram.txt

# List all stored drawings
lazydraw list
```

---

## Shortcuts & Controls

Shortcuts follow nvim: press `Space`, then the keys. Pause after `Space` to see what can follow.

| Shortcut | Action |
|---|---|
| `Space a c` | Comment on the selection or an area |
| `Space a l` | Edit or delete comments |
| `Space a s` / `Space a S` | Send comments to an agent as a draft / and submit |
| `Space w` / `Space W` | Save / save as... |
| `Space q` | Quit |
| `Space e` or `Space f f` | Files |
| `Space n` / `Space f r` / `Space f c` | New / rename / fork drawing |
| `Space u` | Version history |
| `Space x` | Export |
| `Space i t` / `Space i f` / `Space i m` | Insert table / text file / image or video |
| `Space v` / `Space d` | Select all / duplicate selection |
| `Space ,` | Settings |
| `Space t f` / `Space t m` | Cycle text font / toggle mini-bar |
| `:` / `?` | Command palette / help |
| `u` / `U` | Undo / redo |
| `y` / `d` / `p` | Copy / cut / paste |
| `Del` / `Backspace` | Erase selection |
| `b` / `s` | Cycle box shape / line style |
| `[` / `]` (or `х` / `ъ`) | Decrease / increase brush and eraser size |
| `1`–`7` or `r`,`v`,`a`,`l`,`t`,`e`,`P` | Switch tool (box, select, arrow, line, text, eraser, pencil) |
| `Space` + drag | Pan canvas |

The earlier `Ctrl` and `Cmd` shortcuts (`Ctrl+S`, `Cmd+Z`, `Ctrl+Q` twice, ...) still work, also while typing text. To change a key, set it in `keymap` in the config file, for example `"app:save": "<leader>s"`.

---

## Configuration & Storage

- **Drawings**: `${XDG_DATA_HOME:-~/.local/share}/lazydraw/drawings/<name>.ld.json`
- **Config**: `${XDG_CONFIG_HOME:-~/.config}/lazydraw/config.json`

Drawings are automatically saved when modified and on application exit.

---

## Development

```sh
bun install
bun start           # run from source
bun test            # run test suite (143 tests)
bun run typecheck   # TypeScript type check (tsc --noEmit)
bun run build       # build standalone binary at dist/lazydraw
```

---

## Acknowledgements & Upstream Notices

- **[Çağrı Gökpunar](https://github.com/cagrigokpunar/lazydraw)**: Author of the upstream `lazydraw` project.
- **[ASCIIFlow](https://github.com/lewish/asciiflow)** by Lewis Hemens: Core drawing logic, line routing, and glyph connections.
- **[OpenTUI](https://github.com/sst/opentui)** by SST: Terminal UI rendering engine.
- **[resvg-js](https://github.com/yisibl/resvg-js)**: High-performance SVG to PNG rasterization engine.

## License

[MIT License](LICENSE) © 2026 highstat.
Upstream notices and third-party licenses are documented in [LICENSE](LICENSE).
