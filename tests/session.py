import json
import random
from pathlib import Path
from tempfile import TemporaryDirectory

from check import hearth, node


def replay(calls):
    samples = []
    capacity = 1
    for name, *args in calls:
        answer = "()"
        if name == "header":
            answer = str(int.from_bytes(b"LOG1", "little"))
        elif name == "stamp":
            answer = "trap"
        elif name == "count":
            answer = str(len(samples))
        elif name == "clear":
            samples = []
        elif name == "reserve":
            if 0 <= args[0] <= 2 - capacity:
                answer = str(capacity)
                capacity += args[0]
            else:
                answer = "-1"
        elif name == "pages":
            answer = str(capacity)
        elif name in ["push", "interrupt"]:
            value = (args[0] + 32768) % 65536 - 32768
            samples = [value, *samples[:3]]
            if name == "interrupt":
                answer = "trap"
        elif name == "at":
            i = args[0]
            answer = str(samples[i]) if 0 <= i < len(samples) else "trap"
        else:
            assert name == "mean"
            answer = str(int(sum(samples) / len(samples))) if samples else "trap"
        yield answer


def check(folder, calls, shared):
    path = Path("examples/logger.wasm")
    casefile = folder / "logger.json"
    casefile.write_text(json.dumps([[str(x) for x in call] for call in calls]))
    actual = [
        json.loads(line)
        for line in hearth("session" if shared else "cases", path, casefile)
    ]
    if shared:
        expected = list(replay(calls))
        control = ["()" if v == "undefined" else v for v in node(path, calls)["values"]]
        assert control == expected
    else:
        expected = [next(replay([call])) for call in calls]
    for i, (row, want) in enumerate(zip(actual, expected, strict=True)):
        assert row.get("result", "trap") == want, (i, calls[i], row, want)
        if want == "trap":
            assert (
                row["at"] > 0
                and row["steps"] > 0
                and row["error"]
                in [
                    "memory.init: data segment out of bounds",
                    "unreachable executed",
                    "division by zero",
                ]
            ), row
    print(
        len(calls),
        "shared" if shared else "fresh",
        "calls including",
        expected.count("trap"),
        "expected traps",
    )


def main():
    rng = random.Random(92031)
    calls = [["header"], ["mean"], ["stamp"], ["count"], ["reserve", 1], ["pages"]]
    for _ in range(120):
        calls.extend(
            [
                ["push", rng.randrange(-100000, 100000)],
                ["at", rng.randint(-1, 5)],
                [
                    "interrupt" if rng.random() < 0.5 else "push",
                    rng.randrange(-32768, 32768),
                ],
                ["mean"],
                ["at", 0],
                ["count"],
                rng.choice(
                    [["stamp"], ["clear"], ["pages"], ["reserve", -1], ["header"]]
                ),
            ]
        )
    with TemporaryDirectory() as work:
        check(Path(work), calls, True)
        check(Path(work), calls[:101], False)
    steps = hearth("trace", "examples/logger.wasm", "push", 8)
    first = lambda name: next(i for i, line in enumerate(steps) if name in line)
    assert (
        first("memory.init")
        < first("data.drop")
        < first("memory.fill")
        < first("memory.copy")
    )
    print("Trace includes the initializer before the first sample")


if __name__ == "__main__":
    main()
