# Changelog

## 0.10.0

Hearth now builds with Blood itself.

- A web page opens a `.wasm` file, runs a function and steps through it forwards and back, with the stack and the locals at each instruction.
- `f32` and `f64`, conversions that saturate, references, and all table and bulk memory instructions run. SIMD instructions are listed.
- When a run stops, the message names each open call with its byte and instruction.
- A function that Hearth cannot run no longer makes it refuse the whole file. `check` names it, and it accepts modules with imports.
- `trace` shows signed numbers, floats and references as such, moves each function to the right by how deep its call is, and can start at a later step with `--from`.
- `trace`, `run`, `session`, `replay` and `profile` take `--steps`, and the limit is 100 million instructions instead of one.
- `report` has the page inside the program and works from any folder. It shows the results of the run, or the run up to the instruction that stopped it.
- A refused module and a run that stops end with exit status 1. Status 2 is left for mistakes on the command line.
- `cases X J` is now `session --fresh X J`, `profile-call X F` is `profile X F`, `profile X J` is `profile --replay J X`, `report-call X F` is `report X F` and `report X J` is `report --replay J X`. The JSON of a profile needs `--json`.
- Names that Blood writes for its functions are shown as in the source.
- Gone: the text of a guest's own trap message, and the tests for the compiler Hearth was built with before.

## Earlier versions

- 0.9.0: reports, a call chart and disassembly in one offline HTML file.
- 0.8.0: profiles that count instructions per function and per call site.
- 0.7.0: recordings that stand in for a module's host.
- 0.6.0: tables, indirect calls and C function pointers.
- 0.5.0: sessions that keep memory between calls, start functions and bulk memory.
- 0.4.0: linear memory, globals and the first module compiled by Clang.
- 0.3.0: loops, branches, branch tables and several results.
- 0.2.0: validation, calls and traces of integer functions.
- 0.1.0: sections, imports, exports and disassembly.
