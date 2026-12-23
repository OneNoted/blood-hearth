# Use the engine in your own program

## In a browser or in Node

`mise run site` writes `hearth.js` and `hearth.wasm` to `build/site`. Together they are the engine without a page. They keep nothing between calls and import nothing.

```js
import { load, callOf } from "./hearth.js"

const hearth = await load()
const module = new Uint8Array(await (await fetch("examples/scale.wasm")).arrayBuffer())

hearth.open(module).exports
hearth.run(module, callOf("distance", [-1, 1]))
hearth.peek(module, callOf("distance", [-1, 1]), 4)[0].operands
```

The last three lines return:

```js
[{ name: "fahrenheit", function: 0, params: ["i32"], results: ["i32"] }, { name: "distance", function: 1, params: ["i32", "i32"], results: ["i32"] }]
{ results: ["2"], steps: 22 }
[{ kind: "i32", value: "1" }, { kind: "i32", value: "9" }]
```

| Function | Answer |
| --- | --- |
| `open(module)` | Size, sections, imports, exports, and the functions that cannot run |
| `disassemble(module, index)` | Name, signature and instructions of one function |
| `run(module, request)` | Results and steps, for up to 50 million instructions |
| `inspect(module, request)` | The [profile](profiles.md#as-data), every call, the byte of every step, the results, and why it stopped if it did |
| `peek(module, request, first)` | Locals and stack at 64 steps from `first` on |

A request is what `callOf` returns or the text of a [recording](recordings.md). If Hearth refuses something, the function throws a `Refusal` with a message for people. In Node, pass the bytes of `hearth.wasm` to `load`.

Numbers in results are strings, because an `i64` doesn't fit in a JavaScript number.

## In Blood

The package `wasm` in this repository is the engine. It has no capabilities, so the compiler refuses any input or output in it.

```blood
fn answer(bytes: Vec<u8>) -> str fails { wasm.Error, wasm.BadValue, wasm.Crash } {
    let program = wasm.Program.load(bytes.clone())?
    let meter = wasm.Meter.new(program)
    let run = program.run("phrases", ["11"], wasm.Budget {}, mut meter)?
    "${wasm.text_of(run.results)} in ${run.totals.steps} steps, depth ${meter.depth}"
}
```

`wasm.Watch` is the trait to implement if you want to see something else: it gets each step, each call and each return.
