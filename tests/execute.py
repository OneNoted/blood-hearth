import itertools
import json
import random
import subprocess as sp
from pathlib import Path
from tempfile import TemporaryDirectory

from check import functions, hearth, node


def compare(path, calls):
    reference = node(path, calls)["values"]
    casefile = path.with_suffix(".json")
    casefile.write_text(json.dumps([[str(x) for x in call] for call in calls]))
    actual = [json.loads(line) for line in hearth("cases", path, casefile)]
    assert len(reference) == len(actual) == len(calls)
    for call, expect, row in zip(calls, reference, actual):
        if expect == "trap":
            assert row.get("error") in (
                "division by zero",
                "integer overflow",
                "unreachable executed",
            ), (call, row)
        else:
            assert row.get("result") == expect.replace(",", " "), (call, expect, row)
        assert row["steps"] > 0
    return reference.count("trap")


def instructions():
    for width, start, base in ((32, 0x45, 0x67), (64, 0x50, 0x79)):
        for i in range(11):
            yield start + i, width, 1 if i == 0 else 2, 32
        for i in range(18):
            yield base + i, width, 1 if i < 3 else 2, width
    for opcode, source, target in [(0xA7, 64, 32), (0xAC, 32, 64), (0xAD, 32, 64)]:
        yield opcode, source, 1, target
    for opcode in range(0xC0, 0xC5):
        width = 32 if opcode < 0xC2 else 64
        yield opcode, width, 1, width


def arithmetic(folder):
    rng = random.Random(804)
    path = folder / "arithmetic.wasm"
    kinds = {32: 127, 64: 126}
    types, names, bodies, calls = [], [], [], []
    for opcode, width, arity, target in instructions():
        types.append(bytes([96, arity] + [kinds[width]] * arity + [1, kinds[target]]))
        names.append(f"op{opcode:02x}")
        bodies.append(
            bytes([0, 32, 0] + ([32, 1] if arity == 2 else []) + [opcode, 11])
        )
        edge = 1 << (width - 1)
        values = [
            -edge,
            -edge + 1,
            -128,
            -2,
            -1,
            0,
            1,
            2,
            width - 1,
            width,
            width + 1,
            edge - 1,
        ]
        pairs = list(itertools.product(values, repeat=arity))
        pairs += [
            tuple(rng.randrange(-edge, edge) for _ in range(arity)) for _ in range(64)
        ]
        for pair in pairs:
            calls.append([names[-1], *(str(v) if width == 64 else v for v in pair)])
    path.write_bytes(functions(types, range(len(types)), names, bodies))
    traps = compare(path, calls)
    print(
        f"Matched {len(calls)} calls over {len(types)} integer operators, including {traps} traps"
    )


def scale(folder):
    path = folder / "scale.wasm"
    path.write_bytes(Path("examples/scale.wasm").read_bytes())
    calls = [["fahrenheit", n] for n in range(-128, 129)]
    calls += [["distance", x, y] for x in range(-25, 26) for y in range(-10, 11)]
    assert compare(path, calls) == 0
    print(f"Matched {len(calls)} temperature results and roundoff cases")


def rejected(folder):
    path = folder / "bad.wasm"
    script = "const b=require('node:fs').readFileSync(process.argv[1]); console.log(WebAssembly.validate(b))"
    errors = (
        [0x42, 1],
        [0x41, 0, 0x6A],
        [0x20, 0],
        [0x10, 1],
        [0x41, 0, 0x41, 1],
        [0, 0x42, 1],
        [0x41, 0, 0x1B],
    )
    for body in errors:
        path.write_bytes(
            functions([bytes([96, 0, 1, 127])], [0], ["f"], [bytes([0, *body, 11])])
        )
        assert (
            sp.check_output(["node", "-e", script, path], text=True).strip() == "false"
        )
        outcome = sp.run(
            ["transfusion", "run", "--", "check", path],
            check=False,
            capture_output=True,
            text=True,
        )
        assert outcome.returncode == 2 and "hearth: byte " in outcome.stderr, (
            body,
            outcome,
        )
    print(f"Rejected the same {len(errors)} malformed function bodies as Node")


if __name__ == "__main__":
    with TemporaryDirectory() as work:
        arithmetic(Path(work))
        scale(Path(work))
        rejected(Path(work))
