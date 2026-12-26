# Opcode audit and rule coverage

The checked-in `opcode-coverage.json` inventories **427** core, compatibility,
editor helper, extension and extension-menu opcodes from the Blockdia VM and
blocks source. Native Stretch and Clipping account for 37 operations and 16 menus.
This includes bundled but not normally registered speech recognition and example
blocks. It does not include arbitrary downloaded extension implementations.

Each entry records its source, category, applicable rules, waiting and data-access
behavior, target scope, static-analysis limitation and relevant test suites.
The `scope` field describes the resource context; executable restrictions use
`targetTypes` (audited core/legacy restrictions) and `filter` (extension declarations).
`componentTypes` declares which components support an operation. These restrictions are
consumed by the analyzer, and extension declaration changes fail the inventory check.
Structural checks apply to every active block. A category without a specific
behavior diagnostic is deliberate: for example, collision results, hardware
connection state and camera measurements cannot be proven from project code.

Run `node scripts/linter-opcode-inventory.cjs` to compare the inventory against
installed dependencies. Both the locked packages and local checkouts must
provide the full inventory, including native geometry extensions. Run
`BLOCKDIA_LOCAL_PACKAGES=1 node scripts/linter-opcode-inventory.cjs` for the local
VM. This follows webpack's `BLOCKDIA_LOCAL_ROOT` and selects the local
scratch-blocks sources when `dist/vertical.js` exists. Alternatively, pass
both source directories explicitly with
`node scripts/linter-opcode-inventory.cjs ../scratch-vm ../scratch-blocks`.

The audit reads the returned `getInfo` descriptors, including local arrow
functions and object spreads, without executing extensions. Unknown block
helpers fail the audit. The same comparison runs in `rules.test.js`, included
by the existing CI unit-test command. When declarations change, inspect the
operation, interpreter/compiler behavior and extension helpers. Update its
classification and applicable rules, then add a positive case and a legal
counterexample for new diagnostics.

## Audited behavior families

- Structure: missing forward connections and connection cycles remain warnings.
  Unreferenced non-top-level blocks, residual shadows and inconsistent parent
  metadata are debug diagnostics, hidden by default. Legal loose top-level blocks
  and attached input/shadow blocks are allowed. Incoming links include hidden shadows.
- References: all seven core target inputs and their distinct sentinels; component
  targets/capabilities; costume/backdrop/sound selectors and backdrop event hats;
  scoped scalar/list IDs; `sensing_of` built-ins and target-local scalar names.
- Scope: sprite-only core operations and extension filters; stage/self versus
  named-sprite cloning and world properties; container definitions, relative
  membership and clone-deletion ancestry; failed component events and custom
  block parameters outside definitions. Prototype parameter shadows, legacy
  reporters and VM-supported cross-target aliases are legal. Dynamic references
  and missing container snapshots report coverage limitations. `scope.test.js`
  supplies independent positive/negative cases; model tests cover live membership
  changes without rescanning animation or runtime clones.
- Procedures: target-local definition/call signatures, argument IDs and VM default
  inputs, call shapes, parameter scope, legacy TurboWarp argument reporters,
  cyclic call graphs and registered VM addon callbacks. Extra default values and
  unregistered bundled debugger logging blocks are debug diagnostics. Malformed
  signatures, missing ordinary definitions and unregistered breakpoints remain warnings.
  Statement, reporter and Boolean calls can share a definition. A reporter
  that falls through without returning a value yields the empty string.
- Waiting: core explicit waits and async operations, `miscLimits`-conditional sound
  effects/volume, music timed operations, translation reporters, text-to-speech,
  speech recognition, and asynchronous micro:bit/EV3/WeDo/Boost commands. Hardware
  connectivity can change whether an operation actually waits. Compiler sound
  operations use the compatibility primitives; no rule promises a screen redraw.
- Data/cleanup: exact IDs and scope, writes, reads, displays/monitors, loose blocks,
  possible dynamic property reads, cloud exclusions, rooted procedure call graphs,
  resource names plus conservative index/dynamic/current-costume/component uses.
  Costume masks use exact names. Dynamic mask inputs and the current-costume
  option protect all possible sources on that sprite. Live mask changes filter
  cached suggestions without restarting analysis.
- Control/arithmetic: pure constant branches/repeat counts, empty pure structures,
  unconditional termination successors, constant loops without potential body
  exits, and non-finite arithmetic. Scratch coercions, comparisons and mathematical
  behavior are tested against real VM helpers. General loop termination, races,
  runtime list bounds and mutable-variable propagation are deliberately excluded.
- Public clone IDs: target, property and component checks resolve `@sprite:` IDs;
  container checks resolve `@container:` IDs and validate containing-container
  membership. Clone creation checks sources and disallows stage self-cloning.
  The `invalid-clone-id` rule checks creation suffixes and deletion ID namespaces,
  including whitespace, numeric-only custom IDs and reserved prefixes. Empty
  creation suffixes remain valid automatic allocation requests. ID constructors
  are constant-folded without invoking the VM, then checked by their consumers.
  Property reads through public IDs count toward variable use, and clone deletion
  is a possible exit when checking loops. The legacy ancestry-only deletion block
  accepts paths and rejects public IDs. The sole exception is
  `@container:_mycontainer_`, which addresses a literal container name.
  `clone-references.test.js` covers legal/invalid cases, rule disabling,
  stable locations, side-effect freedom and
  comparisons with VM ID allocation and string-construction behavior.
  Live clone existence, ownership, ID collisions, creation order and clone limits
  remain runtime limitations; scans never assume that an absent live clone cannot
  be created later. Existence predicates may intentionally query missing IDs.

## Meaning of coverage

The inventory counts classified opcodes. It does not measure code coverage or
guarantee that the linter finds every bug. Unknown blocks, dynamic references,
addon callbacks and expression budgets are reported separately. Unknown callbacks qualify cleanup
suggestions which they could invalidate. Pure-expression evaluation is bounded by
64 nested levels, 512 uncached nodes per request and 16 KiB strings. The UI scan
has a 250,000-work-unit ceiling and reports `incomplete` rather than an empty success.

Every registered rule has independently authored positive/negative, switch and
stable-location fixtures in `rules.test.js`. `vm-semantics.test.js` also loads a
real SB3-shaped project, compares VM serialization before/after inspection and
checks casting and sound lookup against the installed implementation. These
families are the test mapping in the inventory; they are not an assertion of a
separate semantic test for every runtime-dependent opcode.

Bundled debugger addon signatures (breakpoint, log, warn, error) are explicitly
known when registered with the VM. Their callbacks do not indirectly access
project data/resources or invoke project procedures. Breakpoint is a debugger
pause rather than a VM wait primitive. Other addon callbacks remain unknown.
