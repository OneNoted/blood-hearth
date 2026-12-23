# Examples

All of them are small enough to read next to their source. The links open them in the browser.

## Scale

[Open](https://onenoted.github.io/blood-hearth/#scale), [source](../examples/scale.wat)

`distance` converts two temperatures from Celsius to Fahrenheit and subtracts them. Between -1 and 1 degree there should be 3.6 degrees Fahrenheit, which is 3 as a whole number, but it returns 2:

```sh
hearth trace examples/scale.wasm distance -1 1
```

Look at byte 66. Each conversion divides by five and drops the fraction before the subtraction at byte 81 sees it.

## Chimes

[Open](https://onenoted.github.io/blood-hearth/#chimes), [source](../examples/chimes/src/instruments.blood)

A bell takes one beat, a wood block two and a drum three. How many ways are there to fill eleven beats, if no instrument plays twice in a row? `phrases 11` finds 37 by trying each instrument and calling itself for the rest. It is compiled from Blood, which put `drum` inside its callers, so only `bell` and `wood` show up as functions.

## Interchange

[Open](https://onenoted.github.io/blood-hearth/#interchange), [source](../examples/interchange.wat)

One bus line carries 36 people every 8 minutes, another 55 every 12. `count 8 12 0 60` adds up the first hour and returns two values: 563 seats and 3 minutes in which both leave. The module has a recursive function, a loop, a `br_table` and functions with two results.

## Logger

[Open](https://onenoted.github.io/blood-hearth/#logger), [source](../examples/logger.wat)

A logger that keeps its last four samples. On an empty logger, `mean` divides by zero. In a session it has samples to work with:

```sh
hearth session examples/logger.wasm examples/logger.json
```

The seventh call writes a sample and then stops on purpose. The eighth can still read it, because memory survives a call that stopped. A start function writes the header first, which is why every trace begins with `boot`.

## Faders

[Open](https://onenoted.github.io/blood-hearth/#faders), [source](../examples/faders.c)

A stereo mixer in C with an array of function pointers. The trace shows how Clang turned one into an address in memory, an index and a `call_indirect`.

## Patchbay

[Source](../examples/patchbay.wat)

Eight channels, each an entry in a table of functions. [The session](../examples/patchbay.json) installs effects, moves them and plays through them. Two calls fail at the same byte for different reasons: once the channel is empty, once it holds a function that takes no input.

```sh
hearth session examples/patchbay.wasm examples/patchbay.json
```

## Recorder and interrupt

[Open](https://onenoted.github.io/blood-hearth/#recorder), [source](../examples/recorder.c)

C firmware that reads a converter and a clock and sends packets. It is explained under [recordings](recordings.md). [Interrupt](../examples/interrupt.wat) is a smaller one that calls its host from the start function and through a table.

## Level and ports

[level.c](../examples/level.c) averages samples from memory. [ports.wat](../examples/ports.wat) imports a function, a memory, a table and a global, and is there for `hearth imports`.

## Build them again

```sh
wasm-tools parse examples/scale.wat -o examples/scale.wasm
clang --target=wasm32 -nostdlib -Oz -Wl,--no-entry -Wl,--export=mix -Wl,--strip-all examples/faders.c -o examples/faders.wasm
mise run guest
```

The first line works for every `.wat` file. For `level.c` and `recorder.c`, export `measure` and `scan` instead of `mix`. `mise run guest` builds chimes with Blood. Another version of a compiler can move bytes and change counts.
