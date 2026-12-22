import json
import random
from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory

from check import hearth, node


def compare(path, calls, expected):
    control = ["()" if v == "undefined" else v for v in node(path, calls)["values"]]
    with TemporaryDirectory() as root:
        pathlist = Path(root) / "calls.json"
        pathlist.write_text(json.dumps([[str(x) for x in call] for call in calls]))
        rows = [json.loads(v) for v in hearth("session", path, pathlist)]
    for i, (row, want, other) in enumerate(zip(rows, expected, control, strict=True)):
        if want == "trap":
            assert row["error"] and row["steps"] > 0 and row["at"] > 0
        assert row.get("result", "trap") == want == other, (
            i,
            calls[i],
            row,
            want,
            other,
        )
    print(
        path, len(calls), "results including", expected.count("trap"), "expected traps"
    )


def patchbay():
    rng = random.Random(22317)
    factory = [
        lambda x: x,
        lambda x: -x,
        lambda x: int(x / 2),
        lambda x: x if abs(x) >= 100 else 0,
        None,
    ]
    live = factory[:4] + [None] * 4
    extras = [lambda x: x + 12, None, lambda x: -x]
    calls = [["size"]]
    results = ["8"]
    for i in range(400):
        if i == 287:
            calls.append(["detach"])
            results.append("()")
            extras.clear()
        name, source = rng.choice(
            [("factory", factory), ("move", live), ("install", extras)]
        )
        count = rng.randint(0, 4)
        src = rng.randint(0, len(source))
        dst = rng.randint(0, 8)
        calls.append([name, dst, src, count])
        if dst + count <= 8 and src + count <= len(source):
            live[dst : dst + count] = source[src : src + count]
            results.append("()")
        else:
            results.append("trap")
        for slot in range(9):
            level = rng.choice(
                [-32768, -100, -99, 99, 100, 32767, rng.randrange(-32768, 32768)]
            )
            calls.append(["play", slot, level])
            fn = live[slot] if slot < 8 else None
            results.append(str(fn(level)) if fn else "trap")
    compare(Path("examples/patchbay.wasm"), calls, results)


def faders():
    path = Path("examples/faders.wasm")
    assert any("call_indirect" in line for line in hearth("disasm", path))
    rng = random.Random(107)
    edges = [-32768, -32767, -1, 0, 1, 32766, 32767]
    pairs = list(product(edges, repeat=2))
    pairs.extend(
        (rng.randint(-32768, 32767), rng.randint(-32768, 32767)) for _ in range(256)
    )
    calls = []
    results = []
    for left, right in pairs:
        for i, value in enumerate(
            (left + right, (left + right) / 2, (left - right) / 2, left * right / 32768)
        ):
            calls.append(["mix", i, left, right])
            results.append(str(max(-32768, min(32767, int(value)))))
    compare(path, calls, results)


if __name__ == "__main__":
    patchbay()
    faders()
