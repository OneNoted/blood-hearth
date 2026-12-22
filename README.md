# Hearth

A WebAssembly workbench written in Blood. Open a binary, find the instructions that produced an exported value and read their exact file offsets.

## First look

Install [mise](https://mise.jdx.dev/), review [mise.toml](mise.toml) and run these commands. Mise builds the pinned [Transfusion](https://github.com/AfkaraLP/transfusion) interpreter once. The sample binaries are included alongside their [source](examples/scale.wat).

```sh
mise trust
mise install
mise run test
mise run run -- exports examples/scale.wasm
mise run run -- disasm examples/scale.wasm
```

The first command after the tests reports these exports.

```text
func 0 "fahrenheit" (i32) -> (i32) @59
func 1 "distance" (i32, i32) -> (i32) @73
```

Start at byte 73. The function takes its second argument and calls function 0, then does the same for its first argument. At byte 81 it subtracts the two results. Look at byte 66 to see where each conversion rounds toward zero.

## Explore a call tree

Run `mise run demo` and open `build/chimes.html` locally. The [Chimes guest](examples/chimes/src/main.blood) counts all the ways to fill eleven beats with three instruments. Its WebAssembly runs inside Hearth. Select a colored bar to see its instructions, zoom to a call and step with the arrow keys.

The same command builds two device examples, `build/scan.html` and `build/interrupt.html`. Each page works offline as a single file. [Make a report from another guest](docs/releases/v0.9.0.md) or inspect its raw recording with **Save JSON**.

## Replay a device recording

```sh
mise run run -- replay examples/recorder.wasm examples/recorder.json
```

A [four-channel recorder](examples/recorder.c) reads six blocks of sensor data. The transcript supplies the ADC samples and clock readings. Hearth checks every device call, the exact 16 bytes of each transmitted packet and each return value. The third block has the highest peak so far, but the channel is still waiting for a quiet reading. [Record another run or change a packet](docs/releases/v0.7.0.md) to see where verification stops.

## Find hot instructions

```sh
mise run run -- profile-call examples/interchange.wasm cycle 6 4
mise run run -- profile examples/recorder.wasm examples/recorder.json
```

The first command finds a recursive call at byte 117. The second runs the recorder against six sample blocks and checks every reply. It visits 123 of the 131 instructions. [Read the profile](docs/releases/v0.8.0.md) to follow the calls, inspect skipped instructions and compare the work done on each block.

## See the answer change

```sh
mise run run -- check examples/scale.wasm
mise run run -- run examples/scale.wasm fahrenheit -40
mise run run -- trace examples/scale.wasm distance -1 1
mise run run -- cases examples/scale.wasm examples/scale.json
```

The first conversion returns -40. The second call takes 22 steps, visits both routines and returns 2. Look at the operands before the subtraction at byte 81. The last command prints one JSON record per request, including an out-of-range input and the successful call after it. [The execution guide](docs/releases/v0.2.0.md) covers the register display, arguments and budgets.

## Play through an effects table

```sh
mise run run -- session examples/patchbay.wasm examples/patchbay.json
mise run run -- trace examples/faders.wasm mix 2 30000 -10000
```

[Rewire a live patchbay](docs/releases/v0.6.0.md) and follow a C function pointer from linear memory to a stereo mixer. The trace shows why the second command produces 20000.

## Share memory between calls

```sh
mise run run -- session examples/logger.wasm examples/logger.json
```

The logger keeps four signed sensor readings. A simulated interrupt traps halfway through the session. The next call reads the sample written just before the trap. [Follow the logger](docs/releases/v0.5.0.md) to compare a shared session with isolated calls and inspect its startup routine.

## Follow control flow

```sh
mise run run -- run examples/interchange.wasm count 8 12 0 60
mise run run -- trace examples/interchange.wasm load 3
```

Two routes leave the interchange every eight and twelve minutes. The first command counts 563 seats and three simultaneous departures in one hour. Follow the [interchange exercise](docs/releases/v0.3.0.md) to see how it combines recursion, loops, a branch table and functions that return multiple values.

## Check a compiler

Run `mise run run -- run examples/level.wasm measure 3 12 9` to execute a sensor sampler compiled by Clang. It returns 102. Use `trace` in place of the second `run` to see the memory reads and writes.

With Python and Node, `mise run compiler` reproduces three differences between native Blood and the pinned Transfusion WebAssembly backend. [The compiler exercise](docs/releases/v0.4.0.md) shows how to compare a second compiler, inspect a trap and check the sampler against an independent calculation.

## Trace the binary layout

```sh
mise run run -- sections examples/scale.wasm
mise run run -- imports examples/ports.wasm
mise run run -- exports examples/ports.wasm
```

The section table separates each section's starting offset from its payload offset and length. Custom sections keep their names. The second fixture needs a read function, memory, a jump table and a mutable clock. Its first export forwards the host's read function. The second has a body in the file.

## Coverage

Hearth reads version 1 core binaries with single-byte value types and 32-bit sizes. Its interface reader checks section framing, type references, function counts, export names and local declarations. It skips unrelated payloads. The disassembler supports integer instructions, structured branches, direct and indirect calls, bulk memory and table operations and local and global access. Unsupported opcodes stop the listing with a byte offset. Use a full validator for general modules. Ordinary execution accepts closed modules with integer signatures and defined function tables. Replay also accepts integer function imports. It checks every body, even if the entry point never calls it.

Inputs are read into memory. The directory accepts up to 16 MiB and 65,536 sections. Interface vectors are limited to 65,536 elements. A function can declare 65,536 local slots, with a combined module budget of 262,144 local slots and a separate 262,144 signature elements across imported, defined and exported functions.

## Independent checks

With Node.js and Python 3 on the path, run `mise run oracle`. It constructs a module with 352 signed integer constants, including both widths' extremes and padded encodings. It checks every decoded value against the result of calling the matching export in Node, looks up the opcode at each printed byte offset, and checks the import and export directories.

The second suite compares 66 operators against Node over boundary values and seeded inputs. It also checks function calls and validation errors.

To rebuild the fixtures with [wasm-tools](https://github.com/bytecodealliance/wasm-tools), run `wasm-tools parse examples/scale.wat -o examples/scale.wasm` and repeat for `ports`. See [the binary format](https://www.w3.org/TR/wasm-core-1/#binary-format%E2%91%A0) for the encoding.
