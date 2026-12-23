# Hearth

A WebAssembly workbench written in Blood. Open a binary, find the instructions that produced an exported value and read their exact file offsets.

## First look

Install [Blood](https://blood-lang.org) and run these commands. The sample binaries are included alongside their [source](examples/scale.wat).

```sh
mkdir -p build
blood build -o build/hearth
build/hearth exports examples/scale.wasm
build/hearth disasm examples/scale.wasm
```

The first command after the build reports these exports.

```text
func 0 "fahrenheit" (i32) -> (i32) @59
func 1 "distance" (i32, i32) -> (i32) @73
```

Start at byte 73. The function takes its second argument and calls function 0, then does the same for its first argument. At byte 81 it subtracts the two results. Look at byte 66 to see where each conversion rounds toward zero.

## Explore a call tree

```sh
build/hearth report -o build/chimes.html examples/chimes.wasm phrases 11
build/hearth report -o build/scan.html --replay examples/recorder.json examples/recorder.wasm
```

Open `build/chimes.html` locally. The [Chimes guest](examples/chimes/src/instruments.blood) counts all the ways to fill eleven beats with three instruments. Its WebAssembly runs inside Hearth. Select a colored bar to see its instructions, zoom to a call and step with the arrow keys.

The second command builds a device example. Each page works offline as a single file. `mise run web` builds the same workbench as a page in `build/web` that opens a `.wasm` file you drop on it. [Make a report from another guest](docs/releases/v0.9.0.md) or inspect its raw recording with **Save JSON**.

## Replay a device recording

```sh
build/hearth replay examples/recorder.wasm examples/recorder.json
```

A [four-channel recorder](examples/recorder.c) reads six blocks of sensor data. The transcript supplies the ADC samples and clock readings. Hearth checks every device call, the exact 16 bytes of each transmitted packet and each return value. The third block has the highest peak so far, but the channel is still waiting for a quiet reading. [Record another run or change a packet](docs/releases/v0.7.0.md) to see where verification stops.

## Find hot instructions

```sh
build/hearth profile examples/interchange.wasm cycle 6 4
build/hearth profile --replay examples/recorder.json examples/recorder.wasm
```

The first command counts three calls of a recursive function, add `--json` to see them at byte 117 and every instruction that ran. The second runs the recorder against six sample blocks and checks every reply. It visits 123 of the 131 instructions. [Read the profile](docs/releases/v0.8.0.md) to follow the calls, inspect skipped instructions and compare the work done on each block.

## See the answer change

```sh
build/hearth check examples/scale.wasm
build/hearth run examples/scale.wasm fahrenheit -40
build/hearth trace examples/scale.wasm distance -1 1
build/hearth session --fresh examples/scale.wasm examples/scale.json
```

The first conversion returns -40. The second call takes 22 steps, visits both routines and returns 2. Look at the operands before the subtraction at byte 81. The last command prints one JSON record per request, including an out-of-range input and the successful call after it. [The execution guide](docs/releases/v0.2.0.md) covers the register display, arguments and budgets.

## Play through an effects table

```sh
build/hearth session examples/patchbay.wasm examples/patchbay.json
build/hearth trace examples/faders.wasm mix 2 30000 -10000
```

[Rewire a live patchbay](docs/releases/v0.6.0.md) and follow a C function pointer from linear memory to a stereo mixer. The trace shows why the second command produces 20000.

## Share memory between calls

```sh
build/hearth session examples/logger.wasm examples/logger.json
```

The logger keeps four signed sensor readings. A simulated interrupt traps halfway through the session. The next call reads the sample written just before the trap. [Follow the logger](docs/releases/v0.5.0.md) to compare a shared session with isolated calls and inspect its startup routine.

## Follow control flow

```sh
build/hearth run examples/interchange.wasm count 8 12 0 60
build/hearth trace examples/interchange.wasm load 3
```

Two routes leave the interchange every eight and twelve minutes. The first command counts 563 seats and three simultaneous departures in one hour. Follow the [interchange exercise](docs/releases/v0.3.0.md) to see how it combines recursion, loops, a branch table and functions that return multiple values.

## Check a compiler

Run `build/hearth run examples/level.wasm measure 3 12 9` to execute a sensor sampler compiled by Clang. It returns 102. Use `trace` in place of `run` to see the memory reads and writes.

## Trace the binary layout

```sh
build/hearth sections examples/scale.wasm
build/hearth imports examples/ports.wasm
build/hearth exports examples/ports.wasm
```

The section table separates each section's starting offset from its payload offset and length. Custom sections keep their names. The second fixture needs a read function, memory, a jump table and a mutable clock. Its first export forwards the host's read function. The second has a body in the file.

## Coverage

Hearth reads version 1 core modules with one memory. It validates and runs integers, floats, references, multiple results, bulk memory and table operations. SIMD instructions are listed but not run: `check` names the functions that use them, and the others still run. An imported function stops a call unless a transcript answers it.

A module may have 32 MiB and a function 50,000 locals. A run gets 100 million instructions, which `--steps` changes, 1,024 pages of memory and 16,384 nested calls. A report holds 262,144 instructions.

## Independent checks

`mise run test` compares 9,754 results of 136 numeric instructions with those of V8, kept in [tests/golden](tests/golden/numeric.json). With Node.js and [wasm-tools](https://github.com/bytecodealliance/wasm-tools) on the path, `mise run oracle` runs the exports of 300 random modules in both engines and compares their verdict on 1,200 damaged ones.

To rebuild the fixtures, run `wasm-tools parse examples/scale.wat -o examples/scale.wasm` and repeat for the others. See [the binary format](https://www.w3.org/TR/wasm-core-1/#binary-format%E2%91%A0) for the encoding.
