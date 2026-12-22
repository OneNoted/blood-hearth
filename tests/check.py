import json
import random
import re
import subprocess as sp
from pathlib import Path
from tempfile import TemporaryDirectory


def hearth(action, path, *args):
    return sp.check_output(
        ["transfusion", "run", "--", action, path, *map(str, args)], text=True
    ).splitlines()


def node(path, calls=()):
    return json.loads(
        sp.check_output(
            ["node", "tests/reference.mjs", path], input=json.dumps(calls), text=True
        )
    )


def number(n, signed=False, padding=0):
    out = bytearray()
    while True:
        digit = n & 127
        n >>= 7
        last = (-1 if signed and digit & 64 else 0) == n
        if last and len(out) + 1 >= padding:
            return bytes(out) + bytes([digit])
        out.append(digit | 128)


def sized(data):
    return number(len(data)) + data


def section(tag, data):
    return bytes([tag]) + sized(data)


def vector(items):
    return number(len(items)) + b"".join(items)


def functions(types, indices, names, bodies):
    return (
        bytes.fromhex("0061736d01000000")
        + section(1, vector(types))
        + section(3, vector([number(i) for i in indices]))
        + section(
            7,
            vector(
                [
                    sized(n.encode()) + bytes([0]) + number(i)
                    for i, n in enumerate(names)
                ]
            ),
        )
        + section(10, vector([sized(body) for body in bodies]))
    )


def check_interface(path, reference):
    for action, expected in (
        ("imports", reference["imports"]),
        ("exports", reference["exports"]),
    ):
        actual = []
        for line in hearth(action, path):
            if not line:
                continue
            kind, _, rest = line.split(" ", 2)
            fields = {}
            if action == "imports":
                fields["module"], end = json.JSONDecoder().raw_decode(rest)
                assert rest[end] == "."
                rest = rest[end + 1 :]
            fields["name"], _ = json.JSONDecoder().raw_decode(rest)
            fields["kind"] = "function" if kind == "func" else kind
            actual.append(fields)
        assert actual == expected, (action, path, actual, expected)


def constants(path):
    rng = random.Random(317)
    names, values, bodies, indices = [], [], [], []
    for i, width in enumerate((32, 64)):
        edge = 1 << (width - 1)
        samples = [-edge, -edge + 1, -65, -64, -1, 0, 1, 63, 64, edge - 2, edge - 1]
        samples += [rng.randrange(-edge, edge) for _ in range(165)]
        for j, value in enumerate(samples):
            encoded = number(
                value, signed=True, padding=(width + 6) // 7 if j % 2 else 0
            )
            names.append(f'λ{width}."{j}"')
            values.append((width, str(value)))
            indices.append(i)
            bodies.append(bytes([0, 65 + i]) + encoded + bytes([11]))
    types = [bytes([96, 0, 1, t]) for t in (127, 126)]
    path.write_bytes(functions(types, indices, names, bodies))
    reference = node(path, [[name] for name in names])
    check_interface(path, reference)
    decoded = []
    data = path.read_bytes()
    for line in hearth("disasm", path):
        match = re.fullmatch(r"  (\d+)  i(32|64)\.const (-?\d+)", line)
        if match:
            offset, width, value = match.groups()
            assert data[int(offset)] == (65 if width == "32" else 66)
            decoded.append((int(width), value))
    assert decoded == values
    assert [v for _, v in decoded] == reference["values"]
    print(f"Matched {len(values)} constants, instruction offsets and export names")


if __name__ == "__main__":
    for fixture in ("examples/scale.wasm", "examples/ports.wasm"):
        check_interface(fixture, node(fixture))
    with TemporaryDirectory() as work:
        constants(Path(work) / "constants.wasm")
