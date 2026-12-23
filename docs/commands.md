# Commands

Every command takes a `.wasm` file, or `-` to read one from standard input. The examples run from the root of the repository.

| Command | What it prints |
| --- | --- |
| `sections FILE` | Each section with the byte it starts at, the byte its content starts at, and its size |
| `imports FILE` | The functions, memories, tables and globals the module needs |
| `exports FILE` | What the module offers, with signatures and the byte of the first instruction |
| `disasm FILE [FUNCTION]` | The instructions, all or those of one function by name or index |
| `check FILE` | Whether every function is valid, and which ones Hearth cannot run |
| `run FILE EXPORT ARGS..` | The results of one call |
| `trace FILE EXPORT ARGS..` | Each step with the values on the stack, then the results |
| `session FILE CALLS.json` | One line of JSON for each call in a file, all on one instance |
| `replay FILE RECORDING.json` | Whether a run matches a [recording](recordings.md) of its host |
| `profile FILE EXPORT ARGS..` | Instructions counted per function, see [profiles](profiles.md) |
| `report FILE EXPORT ARGS..` | One HTML file that shows the run, see [profiles](profiles.md#one-file-to-hand-on) |

The exit status is 0 when it worked, 1 when a module, a call or a recording was refused or the run stopped, and 2 for a mistake on the command line. `disasm` lists a broken function up to the byte it can't read, and then also ends with 1. Add `--help` to any command for its options.

## Look inside

```console
$ hearth exports examples/scale.wasm
func 0 "fahrenheit" (i32) -> (i32) @59
func 1 "distance" (i32, i32) -> (i32) @73
$ hearth disasm examples/scale.wasm distance
func 1 distance (i32, i32) -> (i32)
  73  local.get 1
  75  call 0
  77  local.get 0
  79  call 0
  81  i32.sub
  82  end
```

All numbers in the first column are bytes from the start of the file, in decimal. They are the same in every command, so byte 81 in a listing is byte 81 in a trace, a profile and an error.

`sections`, `imports`, `exports` and `disasm` read a file without checking its code. They work on modules that `check` refuses.

## Call a function

```console
$ hearth run examples/scale.wasm fahrenheit -40
-40
$ hearth run examples/interchange.wasm count 8 12 0 60
563 3
```

Arguments are decimal or hexadecimal, and `-1` and `0xffffffff` are the same `i32`. Floats are decimal numbers. A reference can only be `null`. Results of a function print in order, and `()` stands for none.

A run gets 100 million instructions. `--steps N` changes that for `run`, `trace`, `session`, `replay` and `profile`. When a run stops early, Hearth prints why and where:

```console
$ hearth run --steps 100 examples/interchange.wasm count 8 12 0 60
hearth: the instruction limit is reached after 100 steps
  in load @184  block
  in count @272  call 3
```

## Watch each step

```console
$ hearth trace examples/interchange.wasm load 3
0  load  @180  block  []
1  load  @182  block  []
2  load  @184  block  []
3  load  @186  block  []
4  load  @188  local.get 0  []
5  load  @190  br_table 3 0 1 2 default=3  [3]
6  load  @206  i32.const 91  []
7  load  @209  return  [91]
91
```

A line has the step, the function, the byte, the instruction about to run and up to eight values from the top of the stack. The function moves to the right with each call that is open, up to 32 of them. `--from N` starts later and `--lines N` prints more or fewer than 2,048 lines. The run itself goes on to the end.

## Make many calls

`session` takes a JSON array of calls, each an array of strings:

```json
[["count"], ["push", "13"], ["mean"]]
```

```console
$ hearth session examples/logger.wasm examples/logger.json
{"result":"0","steps":2}
{"result":"()","steps":17}
...
{"result":"7","steps":102}
{"error":"unreachable executed","at":243,"steps":15}
{"result":"-7","steps":9}
```

Memory, globals and tables stay between the calls, also after one that stopped. With `--fresh` every call gets a new instance.

## Limits

An imported memory or table starts empty, at the smallest size the module asks for.

| What | At most |
| --- | --- |
| File | 32 MiB |
| Locals of one function | 50,000 |
| Memory | 1,024 pages, 64 MiB |
| Calls inside calls | 16,384 |
| Steps in a report or in the browser | 262,144 |

SIMD instructions are listed but not run. Threads, exceptions, tail calls, garbage collected types, 64-bit memory and several memories are refused. A function that needs something Hearth cannot do is named by `check`, and the others in the file still run.
