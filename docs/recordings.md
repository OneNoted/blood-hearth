# Recordings

A module that imports functions needs a host. A recording takes its place: it says which calls the module makes, what comes back, and what has to be in memory at that moment. Hearth runs the module against it and stops at the first difference.

```console
$ hearth replay examples/recorder.wasm examples/recorder.json
verified 6 calls, 12 imports, 720 instructions
```

[The recorder](../examples/recorder.c) is C firmware with four channels. It reads blocks of samples from a converter, waits for a peak, asks for the time and sends a 16-byte packet once. [The recording](../examples/recorder.json) holds six blocks.

## The file

A recording is a JSON array. Each row is an array of strings, so that a 64-bit number survives every JSON reader.

| Row | Meaning |
| --- | --- |
| `["call", "scan", "1"]` | Call the export `scan` with 1 |
| `["import", "device", "adc", "1", "65552", "32", "=>", "3"]` | The module must now call `device.adc` with these three arguments, and gets 3 |
| `["expect-bytes", "65616", "010000000000200001003c0ffc080300"]` | During that import, memory must hold these bytes |
| `["write-bytes", "65552", "2003fc084006"]` | The host writes these bytes before it returns |
| `["return", "0"]` | The call must return 0 |

A call without results ends with `["return"]`. Imports without results still need the `=>`. `expect-bytes` rows come before `write-bytes` rows, and both directly follow their import. If the module has a start function, its imports come first in the file, before any call.

One import may check and write 64 KiB, and a recording may have 65,536 rows. All calls share one instance.

## A difference

Change the channel in the second row from 1 to 2:

```console
$ hearth replay examples/recorder.wasm wrong.json
hearth: wrong.json: row 2: argument 0 is 1, the transcript has 2, at byte 148
```

## Make a recording

Any host can write one while it runs the module. [record.mjs](../tests/oracle/record.mjs) does it for the recorder in Node, with samples from a JSON file:

```sh
node tests/oracle/record.mjs < examples/scans.json > build/scans.json
hearth replay examples/recorder.wasm build/scans.json
```

Addresses depend on the compiler, so a rebuilt module needs a new recording.

## Profile it, or look at it

`profile` and `report` take a recording in place of a call:

```sh
hearth profile --replay examples/recorder.json examples/recorder.wasm
hearth report --replay examples/recorder.json -o build/recorder.html examples/recorder.wasm
```

In the [browser](https://onenoted.github.io/blood-hearth/#recorder), open the `.wasm` file first and then drop the `.json` file on the page.
