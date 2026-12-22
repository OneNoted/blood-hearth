import json
import random
import re
import subprocess as sp
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

from check import functions, hearth, node


def report(command, module, *args):
    [line] = hearth(command, module, *args)
    result = json.loads(line)
    assert result["schema"] == 1
    routines = result["functions"]
    assert sum(f["own"] for f in routines) == result["summary"]["steps"]
    code = [op for f in routines for op in f["code"]]
    assert len({op["at"] for op in code}) == len(code) == result["instructions"]
    assert sum(op["hits"] != 0 for op in code) == result["visited"]
    assert (
        sum(f["calls"] for f in routines if f["imported"])
        == result["summary"]["imports"]
    )
    entries = Counter(span["index"] for span in result["spans"])
    for edge in result["edges"]:
        entries[edge["callee"]] += edge["count"]
    for i, f in enumerate(routines):
        assert f["index"] == i and entries[i] == f["calls"]
        assert sum(op["hits"] for op in f["code"]) == f["own"] <= f["total"]
    pos = 0
    for span in result["spans"]:
        assert span["start"] == pos <= span["stop"]
        pos = span["stop"]
    assert pos == result["summary"]["steps"]
    return result


def compare_trace(module, name, *args):
    data = report("profile-call", module, name, *args)
    lines = hearth("trace", module, name, *args)
    assert lines.pop() == node(module, [[name, *args]])["values"][0].replace(",", " ")
    ops = {
        (f["index"], op["at"]): op["op"] for f in data["functions"] for op in f["code"]
    }
    visits = Counter()
    stack = []
    elapsed = Counter()
    routes = Counter()
    maximum = 0
    prev = None
    for step, line in enumerate(lines):
        match = re.fullmatch(
            r"(\d+)  depth=(\d+) func=(\d+) @(\d+)  (.*)  \[.*\]", line
        )
        assert match, line
        n, depth, index, at = map(int, match.groups()[:4])
        assert n == step and ops[index, at] == match[5]
        if depth > len(stack):
            assert depth == len(stack) + 1
            if prev:
                routes[prev[0], prev[1], index] += 1
            stack.append(index)
        del stack[depth:]
        assert index == stack[-1]
        visits[at] += 1
        elapsed.update(stack)
        maximum = max(depth, maximum)
        prev = (index, at)
    assert maximum == data["depth"]
    for i, f in enumerate(data["functions"]):
        assert f["total"] == elapsed[i], f
        for op in f["code"]:
            assert op["hits"] == visits[op["at"]]
    for e in data["edges"]:
        assert routes.pop((e["caller"], e["at"], e["callee"])) == e["count"]
    assert not routes
    return len(lines)


def fibonacci(folder):
    module = folder / "fib.wasm"
    module.write_bytes(
        functions(
            [bytes.fromhex("60 01 7f 01 7f")],
            [0],
            ["fib"],
            [
                bytes.fromhex(
                    "00 2000 4102 48 047f 2000 05 2000 4101 6b 1000 2000 4102 6b 1000 6a 0b 0b"
                )
            ],
        )
    )

    def tree(n):
        if n < 2:
            return n, 7, 7, 1
        a, b = tree(n - 1), tree(n - 2)
        cost = a[1] + b[1] + 15
        return a[0] + b[0], cost, cost + a[2] + b[2], 1 + a[3] + b[3]

    rows = []
    trees = [tree(i) for i in range(14)]
    for i, (value, *_) in enumerate(trees):
        rows.extend([["call", "fib", str(i)], ["return", str(value)]])
    assert node(module, [["fib", i] for i in range(14)])["values"] == [
        str(t[0]) for t in trees
    ]
    tape = folder / "fib.json"
    tape.write_text(json.dumps(rows))
    data = report("profile", module, tape)
    [routine] = data["functions"]
    for key, col in [("own", 1), ("total", 2), ("calls", 3)]:
        assert routine[key] == sum(t[col] for t in trees)
    assert data["depth"] == 13
    assert [s["stop"] - s["start"] for s in data["spans"]] == [t[1] for t in trees]
    assert [e["count"] for e in data["edges"]] == [(routine["calls"] - 14) // 2] * 2
    return routine["calls"]


def devices(folder):
    data = report("profile", "examples/recorder.wasm", "examples/recorder.json")
    assert [f["calls"] for f in data["functions"]] == [6, 3, 3, 6]
    assert [f["own"] for f in data["functions"]] == [0, 0, 0, 720]
    assert [s["imports"] for s in data["spans"]] == [1, 3, 1, 3, 1, 3]
    assert sorted(e["count"] for e in data["edges"]) == [3, 3, 6]
    data = report("profile", "examples/interrupt.wasm", "examples/interrupt.json")
    assert [(s["row"], s["imports"]) for s in data["spans"]] == [(0, 1), (2, 2), (6, 1)]
    assert data["spans"][-1]["start"] == data["spans"][-1]["stop"]
    assert data["visited"] == data["instructions"] == 11
    wrong = json.loads(Path("examples/interrupt.json").read_text())
    wrong[-1][-1] = "24"
    path = folder / "wrong.json"
    path.write_text(json.dumps(wrong))
    run = sp.run(
        ["transfusion", "run", "--", "profile", "examples/interrupt.wasm", path],
        capture_output=True,
        check=False,
        text=True,
    )
    assert run.returncode == 2 and "row 8" in run.stderr and not run.stdout


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        folder = Path(tmp)
        devices(folder)
        calls = fibonacci(folder)
        rng = random.Random(705)
        jobs = [
            ("interchange", "cycle", rng.randint(1, 1440), rng.randint(1, 1440))
            for _ in range(12)
        ]
        jobs += [
            (
                "faders",
                "mix",
                i % 3,
                rng.randint(-32000, 32000),
                rng.randint(-32000, 32000),
            )
            for i in range(12)
        ]
        jobs += [("scale", "distance", -1, 1), ("interchange", "count", 8, 12, 0, 30)]
        count = sum(
            compare_trace(Path("examples") / (file + ".wasm"), *args)
            for file, *args in jobs
        )
        print(
            f"Matched {calls} recursive entries, two device tapes and {count} traced instructions in {len(jobs)} calls"
        )
        long = report(
            "profile-call", "examples/interchange.wasm", "count", 8, 12, 0, 60
        )
        assert long["summary"]["steps"] == 2717
        assert long["spans"][0]["stop"] > 2048
