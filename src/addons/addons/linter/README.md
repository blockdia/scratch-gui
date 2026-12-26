# Code checks

An opt-in React editor window. This addon reads project data; it never executes
primitives, compiles scripts, applies fixes or adds SB3 metadata. Its rule
switches use the existing addon settings store. URL-configured addons retain the
host's temporary-settings behavior.

Warnings describe potential behavior problems, not invalid programs. Suggestions
identify data with no statically visible use. Unknown extensions and dynamic
sprite names are not inferred; affected coverage is reported. Variable use is deliberately conservative: writes,
loose blocks, visible monitors and possible dynamic `sensing_of` reads all count.
Cloud variables are excluded. All original targets are checked; clones are not.

## Problems panel

Results are compact rows grouped by target. Click a row to select it and navigate;
arrow keys move focus, Enter/Space activate, and Left/Right collapse or expand a
target. Search matches all entered words across the message, target, rule and
location. Escape clears a nonempty search or closes the filter panel. Filters and
rule switches live behind the filter icon; Details shows the selected issue's
reason and related waiting operations. Diagnostic icons use Microsoft Codicons
(the pinned source and CC BY 4.0 license are in `icons/`).

Builtin opcode names are not translated or displayed by this addon. Locations
retain user-defined variable/list and procedure names; related waiting operations
use numbered navigation links. This avoids a duplicate block translation table.

## Warp checks

`semantics.js` contains the explicit builtin and bundled extension operation table. It is grounded in
`scratch-vm/src/blocks/scratch3_{control,motion,looks,sound,sensing,event}.js`,
`src/engine/sequencer.js` and `src/compiler/irgen.js` in the sibling VM repository.

- Wait, wait-until and glide can yield while waiting; interpreter warp execution
  can retry a normal yield until its warp timer expires.
- Timed say/think, ask and sound-until-done can wait for asynchronous completion.
- Broadcast-and-wait and backdrop-and-wait can wait for triggered scripts, including
  a whole tick. They need not wait when no matching script exists.
- Compiler waiting behavior is not identical to interpreter scheduling. Results
  therefore say **may wait or yield**, never **will refresh the screen**.
- Ordinary loop yields, recursion and termination are not independently flagged.
  A non-warp callee can still execute under its caller's warp context. Calls are
  followed by target-local procedure code, with cycle detection and related
  locations for actual waiting operations. Unknown extension calls are skipped.

## Lifecycle and locations

The generator yields small work units; the model advances at most 250 units or
8 ms per batch. A generation invalidates pending work on edits, replacement,
hiding and closing. Edits debounce for 400 ms. Target and monitor fingerprints
exclude runtime values so animation does not rescan the project each frame.
Changes to the current costume, backdrop or costume mask filter cached resource
candidates immediately, including during a scan. The model
requests these candidates with the analyzer's `includeCurrentCostumes` context
option. Standalone analysis excludes current costumes and mask sources by default.
The mask block uses exact costume names, including numeric names. Dynamic inputs
and the current-costume option retain every possible source on that sprite.

Results use IDs, not names, for navigation. The adapter activates the code tab,
selects the owning original target and waits at most two seconds for Blockly.
Variables/lists navigate to their reporter in the data flyout; globals use the
stage. Deleted/unavailable locations refresh the results. Closing or hiding the
window cancels pending navigation.

Tests: `npx jest --runInBand test/unit/addons/linter test/unit/editor-windows/linter-window.test.js`.
The addon directory is excluded by the repository's general lint command; check
it explicitly with `npx eslint --no-ignore src/addons/addons/linter/*.{js,jsx}`.

## Expanded rule registry

`rules.js` is the source of truth for the 22 rule switches, categories, severities
and defaults. Existing IDs are unchanged. Reference/structure checks are warnings
and default on. New control-flow and cleanup suggestions default off; the existing
unused-data suggestion stays on. The addon itself remains opt-in.

See [COVERAGE.md](./COVERAGE.md) for the opcode audit, verification command and
precise limits. The optional fourth analyzer argument provides `runtimeOptions`,
`compilerOptions`, an `addonBlocks` map, `externalBroadcasts`, `extensions` and an
`onCoverage` callback. Trusted extension descriptors are keyed by exact opcode and
may declare `mayWait`, `targetInput: [inputName, allowedSentinels]`, or
`dataAccess: 'dynamic'`, and `targetTypes: ['sprite']` or `['stage']`; the analyzer never calls extension code to obtain them.
The optional `containers` snapshot contains `{path}` definitions. Omitting it
reports limited container coverage instead of treating every container as missing.
The return value remains a diagnostic array. Diagnostics additionally carry a
localized reason key and stable per-detail IDs.

Resource findings open the owning target's costume/sound editor and select the
asset using a transient `EDITOR_SELECT_RESOURCE` UI request. This does not change
the sprite's running costume. Resource identity includes its kind, name and asset
ID; deletion or renaming makes old locations unavailable.

## Target and container scope

Scope checks distinguish the executing target from a named target selection.
The stage cannot clone itself, execute sprite movement/visibility/size operations,
or read its own sprite world properties, but can clone a named sprite and operate
on named containers and components. VM-supported cross-target operations remain
legal, including both click hats, costume/backdrop aliases and backdrop-and-wait.
Extension `filter` and `componentTypes` declarations are statically inventoried;
the analyzer consumes them, and the inventory check rejects declaration drift.

Container references use project definitions, not folder names alone. Relative
selections require membership, and the ancestry-only container deletion block
requires its path to be an ancestor of the executing sprite. The separate
delete-by-ID block can address any runtime container clone. Original sprites are not rejected
just because a clone does not currently exist: clones reuse their scripts.
Container definition changes invalidate the live results; animation, effects,
visibility and runtime clone instances do not restart analysis.

Public original references (`@sprite:` and `@container:`) are resolved against
the project, including property and component checks. The clone-ID rule validates
custom creation suffixes and full deletion references; an empty creation suffix
requests an automatic ID. ID string constructors are evaluated without executing
blocks. Runtime clone existence, identity and collisions are reported as unknown,
so an existence predicate or a reference to a future clone is not a missing-target
warning. Property reads through clone IDs conservatively retain possible variable
uses without guessing their owner.

Component events reject load failures as well as incompatible types. Custom
block parameters outside definitions are reported, while prototype parameter
shadows and TurboWarp's legacy special reporters remain legal.
The optional `return` mutation selects the shape of each call (0 for a stack,
1 for a reporter, 2 for a Boolean). A procedure can be called in multiple
shapes. A reporter that falls through returns the VM's default empty string.

## Debug diagnostics

Debug results remain in the analyzer/model snapshot but are hidden by default in
Code checks. Enable **Show debug information** in Filters and rules, or select
Debug as the severity. Hidden debug results do not contribute to the displayed
counts or empty-state filtering. Closing the window resets this view preference.

Debug covers unreferenced non-top-level blocks, residual shadow blocks,
inconsistent parent metadata, extra procedure defaults and unregistered bundled
debugger logging blocks. Missing forward references, graph cycles, malformed
signatures, unknown procedures and unregistered debugger breakpoints remain
warnings. A debug parent diagnostic does not suppress semantic checks on blocks
with incoming references. Valid covered shadows are excluded as before.

Block diagnostics include a detached technical snapshot in Details: target and
block IDs, opcode, connections, fields and mutation. Graph diagnostics also show
incoming slots, the recorded parent and missing references; redundant defaults
show parsed arrays and expected/actual counts; logging diagnostics identify the
required addon and registration state. Related blocks remain navigable.
