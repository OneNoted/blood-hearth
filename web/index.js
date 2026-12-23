import { load } from "./hearth.js"

const byId = id => document.getElementById(id)
const number = n => n.toLocaleString("en-US")
const suggestions = {
    chimes: { phrases: [11] },
    interchange: { count: [8, 12, 0, 60], cycle: [6, 4], sort: [9, 5], routes: [8, 12, 24], load: [3] },
    scale: { fahrenheit: [-40], distance: [-1, 1] },
    logger: { push: [10], interrupt: [5] },
    recorder: { scan: [1] },
}
const recordings = { recorder: "recorder.json" }

const hearth = load()
const template = fetch("report.html").then(response => response.text())
let current
let page

function rows(table, items) {
    table.replaceChildren(...items.map(cells => {
        const row = document.createElement("tr")
        for (const cell of cells) row.insertCell().textContent = cell
        return row
    }))
}

function say(text, failed = false) {
    byId("answer").textContent = text
    byId("answer").classList.toggle("failed", failed)
}

async function attempt(work) {
    try { return await work(await hearth) } catch (error) { say(error.message, true) }
}

function fields() {
    const chosen = current?.exports[byId("export").value]
    const values = suggestions[current?.name]?.[chosen?.name] ?? []
    byId("params").replaceChildren(...(chosen?.params ?? []).map((type, i) => {
        const label = document.createElement("label")
        const input = document.createElement("input")
        input.value = values[i] ?? (type.endsWith("ref") ? "null" : "0")
        input.autocomplete = "off"
        input.spellcheck = false
        label.append(type, input)
        return label
    }))
    for (const id of ["run", "inspect", "export"]) byId(id).disabled = !chosen
}

function request() {
    return [current.exports[byId("export").value].name, [...byId("params").querySelectorAll("input")].map(input => input.value.trim())]
}

const embedded = "<style>header { display: none } main { padding: 0 !important; max-width: none } body { overflow: hidden }</style></head>"

async function show(data) {
    const json = JSON.stringify(data).replaceAll("<", "\\u003c")
    page = (await template).replace("@@DATA@@", () => json)
    byId("report").srcdoc = page.replace("</head>", embedded)
    byId("report").hidden = false
    byId("save").disabled = false
}

function fit() {
    const body = byId("report").contentDocument.body
    new ResizeObserver(() => { byId("report").style.height = `${body.offsetHeight}px` }).observe(body)
}

function save() {
    const link = document.createElement("a")
    link.href = URL.createObjectURL(new Blob([page], { type: "text/html" }))
    link.download = `${current.name}.html`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

async function open(name, bytes) {
    byId("report").hidden = true
    byId("save").disabled = true
    say("")
    current = undefined
    byId("export").replaceChildren()
    byId("name").textContent = name
    byId("about").textContent = ""
    await attempt(tool => {
        const found = tool.open(bytes)
        current = { name, bytes, exports: found.exports }
        const open = found.unchecked.length
        byId("about").textContent = `${number(found.size)} bytes, ${number(found.functions)} functions, ${number(found.instructions)} instructions` +
            (open ? `. ${number(open)} functions cannot run here: ${found.unchecked[0].why}` : "")
        byId("export").replaceChildren(...found.exports.map((item, i) => new Option(`${item.name} (${item.params.join(", ")})`, i)))
        const suggested = found.exports.findIndex(item => suggestions[name]?.[item.name])
        byId("export").value = Math.max(0, suggested)
        rows(byId("imports"), found.imports.length ? found.imports.map(i => [i.name, i.kind, i.detail]) : [["This module needs nothing from its host."]])
        rows(byId("sections"), found.sections.map(s => [s.name, `@${s.at}`, `${number(s.size)} bytes`]))
    })
    fields()
}

const run = () => attempt(tool => {
    const { results, steps } = tool.run(current.bytes, ...request())
    say(`${results.join(" ") || "()"}\n${number(steps)} instructions`)
})

const inspect = () => attempt(async tool => {
    await show(tool.inspect(current.bytes, ...request()))
    run()
})

const replay = transcript => attempt(async tool => {
    if (!current) throw new Error("Open the .wasm file this recording belongs to first.")
    const data = tool.replay(current.bytes, transcript)
    const { calls, imports, steps } = data.profile.summary
    say(`verified ${number(calls)} calls and ${number(imports)} imports\n${number(steps)} instructions`)
    await show(data)
})

async function openExample(name) {
    const bytes = await (await fetch(`examples/${name}.wasm`)).arrayBuffer()
    await open(name, bytes)
    if (recordings[name]) await replay(await (await fetch(`examples/${recordings[name]}`)).text())
    else await inspect()
}

async function openFile(file) {
    if (!file) return
    if (file.name.endsWith(".json")) await replay(await file.text())
    else await open(file.name.replace(/\.wasm$/, ""), await file.arrayBuffer())
}

byId("export").onchange = fields
byId("call").onsubmit = event => {
    event.preventDefault()
    run()
}
byId("inspect").onclick = inspect
byId("save").onclick = save
byId("report").onload = fit
byId("example").onchange = event => openExample(event.target.value)
byId("file").onchange = async event => {
    await openFile(event.target.files[0])
    event.target.value = ""
}
addEventListener("dragover", event => {
    event.preventDefault()
    byId("bench").classList.add("over")
})
addEventListener("dragleave", () => byId("bench").classList.remove("over"))
addEventListener("drop", event => {
    event.preventDefault()
    byId("bench").classList.remove("over")
    openFile(event.dataTransfer.files[0])
})

openExample(byId("example").value)
