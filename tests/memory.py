import json
import random
import subprocess as sp
from pathlib import Path
from tempfile import TemporaryDirectory

from check import hearth, node, number, section, sized, vector


def probe(folder):
    path = folder / "access.wasm"
    loads = [
        (40, 54, 32, 4),
        (41, 55, 64, 8),
        (44, 58, 32, 1),
        (45, 58, 32, 1),
        (46, 59, 32, 2),
        (47, 59, 32, 2),
        (48, 60, 64, 1),
        (49, 60, 64, 1),
        (50, 61, 64, 2),
        (51, 61, 64, 2),
        (52, 62, 64, 4),
        (53, 62, 64, 4),
    ]
    types = []
    exports = []
    bodies = []
    cases = []
    expected = []
    for i, (load, store, width, n) in enumerate(loads):
        tag = 127 if width == 32 else 126
        types.append(bytes([96, 2, 127, tag, 1, tag]))
        name = f"read{load}"
        exports.append(sized(name.encode()) + bytes([0]) + number(i))
        bodies.append(
            sized(bytes([0, 32, 0, 32, 1, store, 0, 3, 32, 0, load, 0, 3, 11]))
        )
        for address in [0, 1, 7, 253, 65536 - n - 3, 65536 - n - 2, 65535, -1]:
            for bits in [
                -1,
                0,
                127,
                -129,
                0x76543210,
                -(1 << (width - 1)),
                (1 << (width - 1)) - 1,
            ]:
                cases.append([name, address, str(bits) if width == 64 else bits])
                first = (address & 0xFFFFFFFF) + 3
                if first + n > 65536:
                    expected.append("trap")
                else:
                    raw = (bits & ((1 << (8 * n)) - 1)).to_bytes(n, "little")
                    expected.append(
                        str(
                            int.from_bytes(
                                raw, "little", signed=load <= 41 or load % 2 == 0
                            )
                        )
                    )
    path.write_bytes(
        bytes.fromhex("0061736d01000000")
        + section(1, vector(types))
        + section(3, vector([number(i) for i in range(len(types))]))
        + section(5, bytes([1, 0, 1]))
        + section(7, vector(exports))
        + section(10, vector(bodies))
    )
    check(path, cases, expected)
    print(
        f"Matched {len(cases)} memory access results, including {expected.count('trap')} traps"
    )


def check(path, cases, expected):
    control = node(path, cases)["values"]
    casefile = path.with_suffix(".json")
    casefile.write_text(json.dumps([[str(x) for x in call] for call in cases]))
    answers = [json.loads(line) for line in hearth("cases", path, casefile)]
    assert len(answers) == len(cases) == len(control) == len(expected)
    for call, row, ref, want in zip(cases, answers, control, expected):
        if want == "trap":
            assert ref == want and "memory access out of bounds" in row.get(
                "error", ""
            ), (call, row, ref)
        else:
            assert want == ref == row.get("result"), (call, row, ref, want)


def measure(folder):
    path = folder / "level.wasm"
    sp.run(
        [
            "clang",
            "--target=wasm32",
            "-nostdlib",
            "-Oz",
            "-Wl,--no-entry",
            "-Wl,--export=measure",
            "examples/level.c",
            "-o",
            path,
        ],
        check=True,
    )
    rng = random.Random(6108)
    calls = [
        ["measure", i, n, rng.randrange(256)]
        for i in range(7)
        for n in (0, 1, 3, 4, 15, 32, 63, 64, 65)
    ]
    calls.extend(
        ["measure", rng.randrange(6), rng.randint(1, 64), rng.randrange(256)]
        for _ in range(81)
    )
    expected = []
    for _, index, n, phase in calls:
        if index >= 6 or not 1 <= n <= 64:
            expected.append("-1")
        else:
            adjust = (-80, 20, 7, -11, 0, 4)[index]
            total = sum(max(0, (phase + i * 19) % 256 + adjust) for i in range(n))
            expected.append(str(total // n))
    check(path, calls, expected)
    print(f"Matched {len(calls)} Clang-compiled sampler calls with Node and Python")


if __name__ == "__main__":
    with TemporaryDirectory() as work:
        probe(Path(work))
        measure(Path(work))
