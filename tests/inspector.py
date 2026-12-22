import json
import shutil
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

from check import functions, hearth, node
from playwright.sync_api import sync_playwright


def score():
    names = ["bell", "wood", "drum"]
    table = [[0] * 3 for _ in range(17)]
    for beats in range(1, 17):
        for i, size in enumerate((1, 2, 3)):
            if beats == size:
                table[beats][i] = 1
            if beats > size:
                rest = table[beats - size]
                table[beats][i] = sum(rest) - rest[i]
    calls, expected = [], []
    for beats in (-2147483648, *range(-1, 18), 2147483647):
        counts = table[beats] if 0 <= beats <= 16 else [0] * 3
        for name, result in zip(
            [*names, "phrases"], [*counts, sum(counts) + int(beats == 0)]
        ):
            calls.append([name, beats])
            expected.append(str(result))
    module = Path("build/chimes.wasm")
    assert node(module, calls)["values"] == expected
    with TemporaryDirectory() as work:
        path = Path(work) / "cases.json"
        path.write_text(json.dumps([[name, str(n)] for name, n in calls]))
        actual = [json.loads(line)["result"] for line in hearth("cases", module, path)]
        assert actual == expected
    print(len(expected), "phrase counts match Node and bottom-up enumeration")


def check_data(data):
    calls, offsets, profile = (data[key] for key in ("calls", "offsets", "profile"))
    assert len(offsets) == profile["summary"]["steps"]
    frequencies = Counter(offsets)
    owners = [None] * len(offsets)
    for i, c in enumerate(calls):
        a, b = c["start"], c["stop"]
        assert 0 <= a <= b <= len(owners)
        if c["parent"]:
            parent = calls[c["parent"] - 1]
            assert parent["start"] < a <= b <= parent["stop"]
            assert offsets[a - 1] == c["at"]
        owners[a:b] = [i] * (b - a)
    assert None not in owners
    for f in profile["functions"]:
        grouped = [c for c in calls if c["index"] == f["index"]]
        assert len(grouped) == f["calls"]
        assert sum(c["stop"] - c["start"] for c in grouped) == f["total"]
        for op in f["code"]:
            assert frequencies[op["at"]] == op["hits"]
    return owners


def inspect(page, path, width):
    page.set_viewport_size({"width": width, "height": 786})
    page.goto(path.resolve().as_uri())
    page.wait_for_function("document.querySelector('#rows .navrow') !== null")
    assert page.evaluate("document.documentElement.scrollWidth") <= width
    data = json.loads(page.locator("#data").text_content())
    owners = check_data(data)
    assert page.evaluate("Array.from(owner)") == owners
    with page.expect_download() as save:
        page.click("#save")
    assert json.loads(save.value.path().read_bytes()) == data
    page.click("#guide")
    page.locator("#help button").click()
    assert not page.locator("#help").is_visible()
    return data


def tree(page, data):
    click = page.click
    page.keyboard.press("ArrowRight")
    assert page.locator("#step").inner_text() == "Step 1"
    page.keyboard.press("ArrowLeft")
    assert page.locator("#prev").is_disabled()
    click("#later")
    assert page.locator(".navrow").first.get_attribute("data-id") == "64"
    click("#earlier")
    page.locator("#chart").click(position={"x": 12, "y": 63})
    assert page.locator("#subject").inner_text() == "chimes.bell"
    click("#inward")
    first = data["calls"][1]
    assert int(page.locator("#scrub").get_attribute("min")) == first["start"]
    assert int(page.locator("#scrub").get_attribute("max")) == first["stop"] - 1
    assert page.locator("#prev").is_disabled()
    click("#parent")
    assert page.locator("#subject").inner_text() == "chimes.phrases"
    assert page.locator("#body [aria-current]").get_attribute("data-at") == str(
        first["at"]
    )
    click("#reset")
    page.fill("#search", "CHIMES.DRUM")
    assert all("chimes.drum" in v for v in page.locator(".navrow").all_inner_texts())
    page.fill("#search", "missing row")
    assert "No matches" in page.locator("#rows").inner_text()
    page.fill("#search", "")
    click("#functions")
    assert "bell" in page.locator(".navrow").first.inner_text()
    click('#rows [data-id="1"]')
    assert page.locator("#step").inner_text() == "No steps"
    click("#calls")
    assert page.locator("#subject").inner_text() == "chimes.phrases"
    click("#cold")
    assert page.locator("#body .op").count() == 20
    assert page.locator("#body .op:enabled").count() == 0
    page.locator("#scrub").press("End")
    assert page.locator("#next").is_disabled()
    assert (
        page.locator("#current")
        .inner_text()
        .startswith("@" + str(data["offsets"][-1]) + " ")
    )


def devices(page, work):
    tape = Path("examples/interrupt.json")
    rows = json.loads(tape.read_text())
    target = work / "idle.json"
    target.write_text(json.dumps(rows[:1] + rows[-3:]))
    html = work / "idle.html"
    html.write_text("\n".join(hearth("report", "examples/interrupt.wasm", target)))
    inspect(page, html, 360)
    assert page.locator("#scrub").is_disabled()
    page.click('#rows [data-id="1"]')
    assert page.locator("#subject").inner_text() == "sample"
    assert page.locator("#code").is_hidden()
    assert page.locator("#inward").is_disabled()
    inspect(page, Path("build/interrupt.html"), 768)
    page.click("#next")
    assert page.locator("#subject").inner_text() == "interrupt"
    page.click('#rows [data-id="2"]')
    assert page.locator("#next").is_enabled()
    page.click("#parent")
    assert "call_indirect" in page.locator("#current").inner_text()
    inspect(page, Path("build/scan.html"), 1024)
    page.click("#inward")
    assert page.locator(".navrow").count() == 2
    page.click("#functions")
    assert page.locator("#reset").is_disabled()
    assert "720 own steps" in page.locator("#usage").inner_text()
    op = page.locator("#body .op:enabled").first
    op.click()
    assert page.locator("#step").inner_text() == "Step 132"


def long_code(page, work):
    module = work / "long.wasm"
    name = "</ScRiPt><b>wood</b>"
    module.write_bytes(
        functions(
            [bytes.fromhex("600000")], [0], [name], [b"\0" + b"\x01" * 403 + b"\x0b"]
        )
    )
    pagefile = work / "long.html"
    pagefile.write_text("\n".join(hearth("report-call", module, name)))
    inspect(page, pagefile, 320)
    assert page.locator("#subject").text_content() == name
    assert page.locator("#subject b").count() == 0
    page.click("#morecode")
    assert "193" in page.locator("#coderange").inner_text()
    page.click("#morecode")
    assert page.locator("#body .op").count() == 20
    page.click("#backcode")
    page.click("#next")
    assert "1–192" in page.locator("#coderange").inner_text()


def main():
    score()
    errors = []
    with sync_playwright() as app, TemporaryDirectory() as work:
        browser = app.chromium.launch(executable_path=shutil.which("chromium"))
        context = browser.new_context(offline=True, accept_downloads=True)
        page = context.new_page()
        page.set_default_timeout(3400)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "request",
            lambda req: None if req.url.startswith("file:") else errors.append(req.url),
        )
        for width in [320, 390, 800, 1280]:
            data = inspect(page, Path("build/chimes.html"), width)
            tree(page, data)
        devices(page, Path(work))
        long_code(page, Path(work))
        assert not errors, errors
        print(
            "Verified offline navigation, device-only runs, instruction paging and JSON downloads"
        )
        print(
            len(data["offsets"]),
            "steps across",
            len(data["calls"]),
            "calls at four widths",
        )
        browser.close()


if __name__ == "__main__":
    main()
