# Profiles and reports

A profile counts instructions. It doesn't measure time, so it is the same on every machine and can be compared in a test.

```console
$ hearth profile examples/interchange.wasm cycle 6 4
46 steps, depth 4, 32 of 121 instructions visited

       own     total     calls  function
        26        48         3  gcd (i32, i32) -> (i32)
        20        46         1  cycle (i32, i32) -> (i32)
```

`own` counts the instructions of a function itself. `total` includes the functions it called. `gcd` calls itself, so its three calls overlap and their totals add up to more than the whole run. The `own` column always adds up to the number of steps.

A host function takes no instructions, whatever time it needed.

## As data

`--json` prints everything on one line:

```sh
hearth profile --json examples/interchange.wasm cycle 6 4 | jq '.functions[] | select(.calls > 0) | {name, calls, own, total}'
```

| Field | Content |
| --- | --- |
| `schema` | 1 |
| `summary` | `calls` from outside, `imports` that were called, `steps` |
| `depth` | How many calls were open at the deepest point |
| `instructions`, `visited` | How many instructions the module has and how many of them ran |
| `functions` | For each function its `index`, `name`, `signature`, `imported`, `calls`, `own`, `total` and `code`, where each instruction has its byte `at`, its text `op` and its `hits` |
| `edges` | Who called whom, from which byte and how often |
| `spans` | The calls from outside in order, with the steps they cover. Row 0 is the start function |

Use the `index` to tell functions apart, since two may have the same name. In a module with more than 100,000 instructions, functions that didn't run have an empty `code`.

Instructions that never ran are the ones with no hits:

```sh
hearth profile --json --replay examples/recorder.json examples/recorder.wasm | jq -c '.functions[].code[] | select(.hits == 0)'
```

## One file to hand on

```sh
hearth report -o build/chimes.html examples/chimes.wasm phrases 11
```

The report is an HTML file that works offline. The bars on top are calls, from left to right in the order they ran, with the calls they made below them. A gold tick is a call to the host.

- Select a bar or an entry under **Calls** to see its instructions and how often each ran in this call.
- **Zoom to call** fills the chart with one call. **Caller** goes up a level.
- The left and right arrow keys move one instruction.
- Select an instruction to jump to the next time it runs.
- **Unvisited only** shows what this call skipped.
- **Functions** adds up all calls of a function.
- **Save JSON** saves the profile together with every call and the byte of every step.

If the run stops with an error, the report shows it up to that instruction, and the command prints the error and ends with 1. A report holds 262,144 steps. It contains the disassembly and the names of the module, so think about who gets it. Arguments and memory are not in it, only the results.

## In the browser

The [web page](https://onenoted.github.io/blood-hearth/) shows the same chart, and also the stack and the locals at each step. Drag along the chart, or use the buttons and the arrow keys. **Step over** runs a call to its end and **Step out** goes back to the caller. A run that stops with an error is shown up to that instruction. **Save this run as one HTML file** writes the report described above.

Each example has an address, for instance [#logger](https://onenoted.github.io/blood-hearth/#logger).
