# Hearth

Step through a WebAssembly file: a `.wasm` debugger, profiler and disassembler for the browser and the command line.

[Try it live](https://onenoted.github.io/blood-hearth/) | [Docs](docs/commands.md) | [Releases](https://github.com/OneNoted/blood-hearth/releases) | [![CI](https://github.com/OneNoted/blood-hearth/actions/workflows/ci.yml/badge.svg)](https://github.com/OneNoted/blood-hearth/actions/workflows/ci.yml)

[![Hearth paused at an i32.add: the chart of all calls above, then the instruction, the code around it, the stack and the locals](docs/hearth.webp)](https://onenoted.github.io/blood-hearth/)

## What you can do with it

- **Walk a run in the browser, forwards and back.** Drop a `.wasm` file on [the page](https://onenoted.github.io/blood-hearth/), call an export and see the stack and the locals at every instruction. Nothing is uploaded.
- **Find out why a module trapped.** `hearth run` names each open call with its byte and instruction. [See one stop](https://onenoted.github.io/blood-hearth/#logger).
- **Count work instead of time.** `hearth profile` counts instructions per function. The numbers are the same on every machine, so a test can compare them.
- **Run a module without its host.** `hearth replay` answers imported functions from [a recording](docs/recordings.md) and checks every argument and byte. [Play one back](https://onenoted.github.io/blood-hearth/#recorder).
- **Hand somebody a run.** `hearth report` writes the call chart, the disassembly and every step, up to the end or the trap, into one HTML file that works offline.
- **Read a file without running it.** `hearth sections`, `imports`, `exports` and `disasm` show what is inside, down to the byte.

## Install

Open [the page](https://onenoted.github.io/blood-hearth/), there is nothing to install.

For the command line, download `hearth-linux-x86_64.tar.gz`, `hearth-linux-arm64.tar.gz` or `hearth-macos-arm64.tar.gz` from the [latest release](https://github.com/OneNoted/blood-hearth/releases/latest) and unpack it:

```sh
tar -xzf hearth-linux-x86_64.tar.gz
hearth/hearth --help
```

Or build it with [Blood](https://blood-lang.org) and Clang:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
git clone https://github.com/OneNoted/blood-hearth
cd blood-hearth
blood pkg update
mkdir -p build
blood build -o build/hearth
```

## A first session

`examples/chimes.wasm` counts the ways to fill a bar with a bell, a wood block and a drum if no instrument plays twice in a row.

```console
$ build/hearth run examples/chimes.wasm phrases 11
37
$ build/hearth profile examples/chimes.wasm phrases 11
3916 steps, depth 5, 367 of 1545 instructions visited

       own     total     calls  function
      3023      7014        52  chimes.bell (i32) -> (i32)
       737      2829        24  chimes.wood (i32) -> (i32)
       137      3916         1  phrases (i32) -> (i32)
        14        14         1  __blood_export_enter (i32, i32, i64) -> ()
         5         5         1  __blood_export_leave (i32) -> ()
$ build/hearth report -o build/chimes.html examples/chimes.wasm phrases 11
```

`examples/logger.wasm` divides by zero when it has no samples yet:

```console
$ build/hearth trace --lines 3 examples/logger.wasm mean
0  boot  @181  call 1  []
1    stamp  @168  i32.const 0  []
2    stamp  @170  i32.const 0  [0]
hearth: division by zero after 25 steps
  in mean @304  i32.div_s
```

## How it works

Hearth has its own reader, validator and interpreter and uses no browser engine. The validator turns each branch into a jump with a fixed target, so the interpreter is one flat loop. To go back in a run, it runs the call again up to the step you ask for.

If you want to read Blood, start with the engine. Its package has no capabilities, which means the compiler refuses any input or output in it, and a module from outside gets an error value, not a crash. A run is observed through a trait, `Watch`: a plain run, a profile, a trace and a recording are compiled into separate copies of the same loop, and the plain one pays nothing for the rest.

| Folder | What is in it |
| --- | --- |
| [wasm/](wasm) | The engine: `read`, `code`, `check`, `run`, `watch`, `drive` |
| [src/](src) | The command line |
| [web/](web) | The browser library and the report page |
| [site/](site) | The web page, built by `mise run site` |
| [examples/](examples) | Modules in WebAssembly text, C and Blood, [explained here](docs/examples.md) |
| [tests/](tests) | Expected output, and the checks against V8, the official test suite and a browser |

`blood test` runs the tests. One compares 9,754 results of 136 numeric instructions with those of V8, two others feed the engine 8,000 damaged or random modules. Three more checks need Node: `mise run suite` runs the [official WebAssembly test suite](https://github.com/WebAssembly/testsuite), where every check that stays within the limits below passes, more than 28,500. `mise run oracle` runs random modules in Hearth and V8. `mise run page` uses the web page in headless Chromium. The first two also need [wasm-tools](https://github.com/bytecodealliance/wasm-tools).

## Limits

- SIMD instructions are listed but not run. `check` names the functions that use them, and the others still work. Blood uses SIMD by default, so build a module with `BLOOD_CPU=-mno-simd128` to run all of it here.
- There is no WASI. A call to the host stops the run unless a recording answers it. An imported memory or table starts empty, at the smallest size the module asks for.
- Threads, exceptions, tail calls, garbage collected types, 64-bit memory, several memories and imported globals are not supported.
- The browser and reports show the first 262,144 instructions of a run.
- Function names are read from the file. Source lines are not.
- Blood is pre-alpha, and a new compiler can break the build.

## More

- [Commands](docs/commands.md), [profiles and reports](docs/profiles.md), [recordings](docs/recordings.md), [examples](docs/examples.md), [the engine as a library](docs/library.md)
- [Kestrel](https://github.com/OneNoted/blood-kestrel) assembles, links and simulates RISC-V firmware, if you like to see a machine at work.
- [Spruce](https://github.com/OneNoted/blood-spruce) is a scripting language with its own bytecode and a debugger that steps backwards.
- [All programs in this collection](https://github.com/OneNoted/blood-transfusions-boogaloo)
