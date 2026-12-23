import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { homedir } from "node:os"
import { extname, join } from "node:path"
import { pathToFileURL } from "node:url"

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".svg": "image/svg+xml" }
const folder = mkdtempSync(join(homedir(), ".hearth-"))
const pause = time => new Promise(done => setTimeout(done, time))

const server = createServer(({ url }, response) => {
    const path = join("build/site", new URL(url, "http://x").pathname.replace("/blood-hearth/", "/").replace(/\/$/, "/index.html"))
    if (!existsSync(path)) return response.writeHead(404).end()
    response.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(readFileSync(path))
}).listen(0, "127.0.0.1")
await new Promise(done => server.once("listening", done))
const home = `http://127.0.0.1:${server.address().port}/blood-hearth/`

const chromium = spawn(process.env.CHROME ?? "chromium", [
    "--headless=new", "--disable-extensions", "--remote-debugging-port=0", `--user-data-dir=${folder}/profile`, "about:blank",
], { stdio: "ignore", env: { ...process.env, TMPDIR: folder } })
const portFile = `${folder}/profile/DevToolsActivePort`
for (let i = 0; i < 200 && !existsSync(portFile); i++) await pause(50)
const targets = await (await fetch(`http://127.0.0.1:${readFileSync(portFile, "utf8").split("\n")[0]}/json`)).json()
const socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl)
await new Promise(done => socket.onopen = done)

const waiting = new Map()
const complaints = []
socket.onmessage = ({ data }) => {
    const { id, method, params, result } = JSON.parse(data)
    if (id) waiting.get(id)(result)
    if (method === "Runtime.exceptionThrown") complaints.push(params.exceptionDetails.exception?.description)
    if (method === "Log.entryAdded") complaints.push(params.entry.text)
    if (method === "Network.requestWillBeSent" && !/^(http:\/\/127\.0\.0\.1|file:|data:|blob:)/.test(params.request.url)) complaints.push(params.request.url)
}
const send = (method, params = {}) => new Promise(done => {
    waiting.set(waiting.size + 1, done)
    socket.send(JSON.stringify({ id: waiting.size, method, params }))
})
const see = async expression => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value
const text = id => see(`document.getElementById("${id}").textContent`)

async function until(id, wanted) {
    for (let i = 0; i < 100; i++) {
        if (wanted.test(await text(id))) return
        await pause(50)
    }
    assert.fail(`${id} says ${JSON.stringify(await text(id))}, not ${wanted}`)
}

async function click(selector) {
    const { x, y } = await see(`(() => {
        const found = document.querySelector(${JSON.stringify(selector)})
        found.scrollIntoView({ block: "center" })
        const { left, top, width, height } = found.getBoundingClientRect()
        return { x: left + width / 2, y: top + height / 2 }
    })()`)
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 })
}

async function press(key, code) {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, windowsVirtualKeyCode: code, text: key === "Enter" ? "\r" : undefined })
}

const choose = (id, value) => see(`(() => {
    const list = document.getElementById("${id}")
    list.value = "${value}"
    list.dispatchEvent(new Event("change"))
})()`)

const drop = (name, bytes) => see(`(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([Uint8Array.fromBase64("${Buffer.from(bytes).toString("base64")}")], "${name}"))
    document.body.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }))
})()`)

async function report(...args) {
    const path = join(folder, "report.html")
    const { status, stderr } = spawnSync("build/hearth", ["report", "-o", path, ...args], { encoding: "utf8" })
    assert(existsSync(path), stderr)
    await send("Page.navigate", { url: pathToFileURL(path).href })
    await until("heading", /./)
    rmSync(path)
    return status
}

const cases = {
    async "a visitor finds a finished run and can walk through it"() {
        await until("answer", /^= 37$/)
        await until("told", /Adds the top two values/)
        assert.equal(await text("position"), "Step 1,490 of 3,916")
        await click("#step")
        await until("op", /^local.tee 1$/)
        await click("#step")
        await until("op", /^call 13$/)
        await click("#over")
        await until("op", /^local.set 0$/)
        const after = await text("position")
        await click("#back")
        await until("op", /^return$/)
        await click("#out")
        await until("op", /^local.set 0$/)
        assert.equal(await text("position"), after)
        await click("#out")
        await until("routine", /^chimes.wood$/)
        await click("#timeline")
        await until("position", /^Step 1,9\d\d of/)
        await press("ArrowRight", 39)
        await press("End", 35)
        await until("position", /^Step 3,916 of/)
    },
    async "arguments are typed and refused with a reason"() {
        await see(`document.querySelector("#args input").select()`)
        await send("Input.insertText", { text: "16" })
        await press("Enter", 13)
        await until("answer", /^= 227$/)
        await see(`document.querySelector("#args input").select()`)
        await send("Input.insertText", { text: "many" })
        await click("#run")
        await until("answer", /expected i32, got "many"/)
    },
    async "every example runs, also when they are passed by quickly"() {
        for (const [name, answer] of Object.entries({ scale: /^= 2$/, interchange: /^= 563, 3$/, faders: /^= 20000$/, logger: /division by zero/, recorder: /^6 calls and 12 device answers match$/ })) {
            await choose("example", name)
            await until("answer", answer)
        }
        for (const name of ["recorder", "scale", "logger", "recorder", "chimes"]) await choose("example", name)
        await until("answer", /^= 37$/)
        await pause(300)
        assert.equal(await text("answer"), "= 37")
        await see(`location.hash = "#logger"`)
        await until("told", /^The run stops here: division by zero/)
    },
    async "a file of one's own opens, stays in the list and may be broken"() {
        await drop("interrupt.wasm", readFileSync("examples/interrupt.wasm"))
        await until("answer", /nothing answers the import/)
        const rows = JSON.parse(readFileSync("examples/interrupt.json", "utf8"))
        await drop("interrupt.json", JSON.stringify(rows))
        await until("answer", /^2 calls and 4 device answers match$/)
        await drop("idle.json", JSON.stringify([rows[0], ...rows.slice(-3)]))
        await until("told", /^Only the device was called/)
        await choose("example", "scale")
        await until("answer", /^= 2$/)
        await choose("example", "own")
        await until("answer", /nothing answers the import/)
        await drop("broken.wasm", "PNG")
        await until("answer", /^broken.wasm: byte 0: not a WebAssembly module$/)
    },
    async "the page fits a narrow phone"() {
        for (const width of [360, 768]) {
            await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: width < 600 })
            assert(await see("document.documentElement.scrollWidth <= innerWidth"), `wider than ${width}`)
        }
        await send("Emulation.clearDeviceMetricsOverride")
    },
    async "a report opens from disk and can be searched, zoomed and stepped"() {
        assert.equal(await report("examples/chimes.wasm", "phrases", "11"), 0)
        assert.match(await text("stat"), /^Returned 37 · 3,916 steps · 367 of 1,545/)
        await click("#next")
        assert.equal(await text("step"), "Step 1")
        await see(`document.getElementById("search").focus()`)
        await send("Input.insertText", { text: "WOOD" })
        assert.equal(await see(`document.querySelectorAll(".navrow").length`), 24)
        await click(".navrow")
        await click("#inward")
        assert.match(await text("heading"), /^chimes.wood · Call/)
        await click("#functions")
        assert.match(await see(`document.querySelector(".navrow").textContent`), /^chimes.bell3,023$/)
    },
    async "a report shows a run that stopped, a device and a hostile name"() {
        assert.equal(await report("examples/logger.wasm", "mean"), 1)
        assert.match(await text("stat"), /^Stopped: division by zero after 25 steps/)
        assert.equal(await text("current"), "@304  i32.div_s")
        assert.equal(await report("--replay", "examples/recorder.json", "examples/recorder.wasm"), 0)
        assert.equal(await text("heading"), "6 exported calls")
        const name = "</ScRiPt><b>odd"
        const path = join(folder, "odd.wasm")
        const code = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 3, 2, 1, 0, 7, name.length + 4, 1, name.length, ...Buffer.from(name), 0, 0, 10, 4, 1, 2, 0, 11]
        writeFileSync(path, Uint8Array.from(code))
        assert.equal(await report(path, name), 0)
        assert.equal(await text("subject"), name)
        assert.equal(await see(`document.querySelectorAll("#subject b, #heading b").length`), 0)
    },
}

let failed = 0
for (const domain of ["Page", "Runtime", "Log", "Network"]) await send(`${domain}.enable`)
await send("Page.navigate", { url: home })
for (const [title, run] of Object.entries(cases)) {
    try {
        await run()
        assert.deepEqual(complaints.splice(0), [])
        console.log(`ok ${title}`)
    } catch (error) {
        failed++
        console.log(`FAILED ${title}: ${error.message}`)
    }
}
socket.close()
server.close()
chromium.once("exit", () => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))
chromium.kill()
process.exitCode = failed ? 1 : 0
