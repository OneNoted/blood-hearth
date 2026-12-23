import { callOf } from "./hearth.js"
import { Timeline, Walk, number } from "./walk.js"
import { Listing, Scenes, node, showInstruction, showLocals, showNothing, showStack } from "./player.js"

const EXAMPLES = {
    chimes: { file: "chimes", name: "phrases", args: [11], at: 1489 },
    scale: { file: "scale", name: "distance", args: [-1, 1], at: 4 },
    interchange: { file: "interchange", name: "count", args: [8, 12, 0, 60], at: 33 },
    faders: { file: "faders", name: "mix", args: [2, 30000, -10000], at: 8 },
    logger: { file: "logger", name: "mean", args: [] },
    recorder: { file: "recorder", recording: "recorder.json", at: 90 },
}
const GUESSES = ["7", "3", "2", "1"]
const PARTS = ["#1d69ac", "#087970", "#6f54b8", "#a34969", "#b98a2e", "#5b7488"]

const byId = id => document.getElementById(id)
const worker = new Worker("engine.js", { type: "module" })
const waiting = new Map()
const timeline = new Timeline(byId("chart"))
const template = fetch("report.txt").then(response => response.text())
let module
let run
let ticket = 0
let timer

worker.onmessage = ({ data: { id, answer, error } }) => {
    const { resolve, reject } = waiting.get(id)
    waiting.delete(id)
    if (error === undefined) resolve(answer)
    else reject(new Error(error))
}

function ask(verb, ...args) {
    return new Promise((resolve, reject) => {
        waiting.set(++ticket, { resolve, reject })
        worker.postMessage({ id: ticket, verb, args })
    })
}

function say(text, failed = false) {
    byId("answer").textContent = text
    byId("answer").classList.toggle("failed", failed)
}

function seek(step) {
    if (!run) return
    const at = Math.max(0, Math.min(run.walk.steps - 1, step))
    run.at = at
    if (run.scope && (at < run.scope.start || at >= run.scope.stop)) run.scope = undefined
    paint()
}

function paint() {
    const { walk, at, scope, stopped } = run
    const call = walk.callAt(at)
    const failed = Boolean(stopped) && at === walk.steps - 1
    timeline.draw(walk, scope, call, at)
    run.listing.show(call, at, failed)
    const line = run.listing.line(walk.offsets[at])
    const slider = byId("timeline")
    slider.style.minHeight = 0
    slider.ariaValueMin = scope?.start ?? 0
    slider.ariaValueMax = (scope?.stop ?? walk.steps) - 1
    slider.ariaValueNow = at
    slider.ariaValueText = `Step ${number(at + 1)}, ${line.op} in ${walk.name(call.index)}`
    byId("position").textContent = `Step ${number(at + 1)} of ${number(walk.steps)}`
    byId("routine").textContent = walk.name(call.index)
    byId("path").textContent = callers(walk, call)
    byId("back").disabled = at === 0
    byId("step").disabled = byId("over").disabled = at === walk.steps - 1
    byId("out").disabled = !call.parent
    byId("inward").disabled = scope === call || (!scope && !call.parent)
    byId("whole").disabled = !scope
    const current = run
    run.scenes.at(at).then(scenes => {
        if (run !== current || run.at !== at) return
        showInstruction(walk, at, line, scenes, stopped)
        showStack(scenes.here)
        showLocals(scenes.before, scenes.here, walk.owner[at] === walk.owner[at - 1])
    })
}

function clear() {
    run = undefined
    timeline.clear()
    showNothing()
    byId("cost").tBodies[0].replaceChildren()
    byId("cost-note").textContent = ""
    for (const id of ["play", "back", "step", "over", "out", "inward", "whole", "save"]) byId(id).disabled = true
}

function callers(walk, call) {
    const names = []
    for (let at = walk.parent(call); at; at = walk.parent(at)) names.push(walk.name(at.index))
    return names.length ? `called by ${names.join(", by ")}` : "called from outside"
}

function over() {
    const { walk, at } = run
    const call = walk.callAt(at)
    const inner = walk.calls.slice(call.id + 1, call.last + 1).find(other => other.parent === call.id + 1 && other.start === at + 1)
    seek(inner ? Math.max(at + 1, inner.stop) : at + 1)
}

function out() { seek(run.walk.callAt(run.at).stop) }

function play(on) {
    clearInterval(timer)
    timer = undefined
    byId("play").textContent = on ? "Pause" : "Play"
    if (!on) return
    if (run.at === run.walk.steps - 1) seek(run.scope?.start ?? 0)
    const pace = Number(byId("speed").value) / 1000
    const from = run.at
    const since = performance.now()
    const end = (run.scope?.stop ?? run.walk.steps) - 1
    timer = setInterval(() => {
        const next = Math.min(end, from + Math.floor((performance.now() - since) * pace))
        if (next !== run.at) seek(next)
        if (next === end) play(false)
    }, Math.max(30, 0.5 / pace))
}

function zoom(call) {
    run.scope = call
    paint()
}

function fields(values = []) {
    const chosen = module.exports[byId("export").value]
    byId("args").replaceChildren(...(chosen?.params ?? []).map((type, i) => {
        const input = document.createElement("input")
        input.value = values[i] ?? (type.endsWith("ref") ? "null" : GUESSES[i] ?? "0")
        const fit = () => { input.style.width = `${Math.min(24, Math.max(5, input.value.length + 2.5))}ch` }
        input.oninput = fit
        fit()
        input.ariaLabel = `Argument ${i + 1}, ${type}`
        input.title = type
        input.autocomplete = "off"
        input.spellcheck = false
        return input
    }))
    byId("run").disabled = byId("export").disabled = !chosen
}

function typed() {
    const inputs = [...byId("args").querySelectorAll("input")]
    return callOf(module.exports[byId("export").value].name, inputs.map(input => input.value.trim()))
}

async function follow(request, at) {
    play(false)
    say("")
    const started = module
    try {
        const data = await ask("inspect", request)
        if (module !== started) return
        const walk = new Walk(data)
        const stopped = data.stopped?.split("\n")[0]
        const short = stopped?.startsWith("the instruction limit")
        run = {
            walk, data, stopped, at: 0, listing: new Listing(walk, seek),
            scenes: new Scenes(first => ask("peek", request, first)),
        }
        byId("save").disabled = byId("play").disabled = false
        seek(at ?? (stopped && !short ? walk.steps - 1 : 0))
        cost(walk)
        if (stopped && !short) return say(stopped, true)
        if (!short) return say(outcome(data))
        const shown = run
        const ending = await ask("run", request).then(
            ({ results, steps }) => `= ${results.join(", ") || "()"} after ${number(steps)} instructions`,
            error => error.message.split("\n")[0].replace(/\d+/, count => number(Number(count))))
        if (run === shown) say(`${ending}, the first ${number(walk.steps)} are here`)
    } catch (error) {
        if (module !== started) return
        clear()
        say(error.message, true)
    }
}

function outcome({ results, profile: { summary: { calls, imports, steps } } }) {
    if (results.length) return `= ${results.join(", ")}`
    if (calls > 1 || imports) return `${number(calls)} calls and ${number(imports)} device answers match`
    return `ran ${number(steps)} ${steps === 1 ? "instruction" : "instructions"}`
}

function cost(walk) {
    const { functions, summary, visited, instructions } = walk.profile
    const busy = functions.filter(routine => routine.calls).sort((a, b) => b.own - a.own || b.calls - a.calls)
    const most = Math.max(1, busy[0]?.own ?? 1)
    byId("cost").tBodies[0].replaceChildren(...busy.slice(0, 8).map(routine => {
        const row = node("tr")
        const name = node("td")
        const link = node("button", routine.name)
        link.type = "button"
        link.title = "Go to its first call"
        link.onclick = () => seek(walk.calls.find(call => call.index === routine.index).start)
        const bar = node("i")
        bar.style.cssText = `width: ${100 * routine.own / most}%; background: ${walk.tone(routine.index)}`
        name.append(link, bar)
        row.append(name, ...[routine.own, routine.total, routine.calls].map(count => node("td", number(count))))
        return row
    }))
    byId("cost-note").textContent = [
        busy.length > 8 && `${number(busy.length - 8)} more functions ran.`,
        `${number(visited)} of the file’s ${number(instructions)} instructions were reached in ${number(summary.steps)} steps.`,
    ].filter(Boolean).join(" ")
}

function describe(found) {
    const rows = found.sections.map(({ name, at, size }, i) => {
        const row = node("tr")
        const title = node("td")
        const key = node("i")
        key.style.background = PARTS[i % PARTS.length]
        title.append(key, name)
        row.append(title, node("td", number(at)), node("td", number(size)))
        return row
    })
    byId("sections").tBodies[0].replaceChildren(...rows)
    byId("parts").replaceChildren(...found.sections.map(({ size }, i) => {
        const part = node("i")
        part.style.cssText = `flex-grow: ${size}; background: ${PARTS[i % PARTS.length]}`
        return part
    }))
    const needs = found.imports.length ? found.imports.slice(0, 40).map(({ name, detail }) => [name, detail]) : [["Nothing. It runs on its own.", ""]]
    if (found.imports.length > 40) needs.push([`and ${number(found.imports.length - 40)} more`, ""])
    byId("imports").tBodies[0].replaceChildren(...needs.map(cells => {
        const row = node("tr")
        row.append(...cells.map(text => node("td", text)))
        return row
    }))
}

async function open(name, bytes) {
    play(false)
    const found = await ask("open", bytes)
    module = { name, exports: found.exports, gaps: new Set(found.unchecked.map(gap => gap.function)) }
    clear()
    const gaps = found.unchecked.length
    byId("about").textContent = !gaps ? "" :
        `${gaps === 1 ? "One function" : `${number(gaps)} functions`} of ${name}.wasm cannot run here: ${found.unchecked[0].why}.`
    byId("size").textContent = `${name}.wasm has ${number(found.size)} bytes, ${number(found.functions)} functions and ${number(found.instructions)} instructions.`
    byId("export").replaceChildren(...found.exports.map((item, i) => new Option(item.name, i)))
    describe(found)
}

async function openExample(key) {
    const { file, recording, name, args, at } = EXAMPLES[key]
    const get = async path => {
        const response = await fetch(`examples/${path}`)
        if (!response.ok) throw new Error(`${path} did not load`)
        return response
    }
    try {
        await open(file, new Uint8Array(await (await get(`${file}.wasm`)).arrayBuffer()))
        if (recording) {
            fields([1])
            await follow(await (await get(recording)).text(), at)
        } else {
            byId("export").value = module.exports.findIndex(item => item.name === name)
            fields(args)
            await follow(typed(), at)
        }
    } catch (error) {
        say(error.message, true)
    }
}

function firstChoice({ exports, gaps }) {
    const plain = exports.findIndex(({ name, function: index }) => !gaps.has(index) && !/^(_|blood_|malloc|free)/.test(name))
    return Math.max(0, plain)
}

async function openFile(file) {
    if (!file) return
    try {
        if (file.name.endsWith(".json")) return await follow(await file.text(), 0)
        await open(file.name.replace(/\.wasm$/, ""), new Uint8Array(await file.arrayBuffer()))
        byId("own").textContent = file.name
        byId("own").selected = true
        byId("export").value = firstChoice(module)
        fields()
        if (module.exports.length) await follow(typed())
        else say("This file exports no functions.", true)
    } catch (error) {
        say(`${file.name}: ${error.message}`, true)
    }
}

async function save() {
    const json = JSON.stringify(run.data).replaceAll("<", "\\u003c")
    const page = (await template).replace("@@DATA@@", () => json)
    const link = node("a")
    link.href = URL.createObjectURL(new Blob([page], { type: "text/html" }))
    link.download = `${module.name}.html`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const moves = {
    ArrowLeft: () => seek(run.at - 1),
    ArrowRight: () => seek(run.at + 1),
    PageUp: () => seek(run.at - Math.ceil(run.walk.steps / 50)),
    PageDown: () => seek(run.at + Math.ceil(run.walk.steps / 50)),
    Home: () => seek(run.scope?.start ?? 0),
    End: () => seek((run.scope?.stop ?? run.walk.steps) - 1),
}

byId("call").onsubmit = event => {
    event.preventDefault()
    follow(typed())
}
byId("export").onchange = () => {
    fields()
    follow(typed())
}
byId("example").onchange = event => openExample(event.target.value)
byId("file").onchange = async event => {
    await openFile(event.target.files[0])
    event.target.value = ""
}
byId("play").onclick = () => run && play(!timer)
byId("speed").onchange = () => timer && play(true)
for (const [id, move] of Object.entries({ back: moves.ArrowLeft, step: moves.ArrowRight, over, out })) {
    byId(id).onclick = () => {
        play(false)
        move()
    }
}
byId("inward").onclick = () => zoom(run.walk.callAt(run.at))
byId("whole").onclick = () => zoom(undefined)
byId("save").onclick = save

const strip = byId("timeline")
strip.onpointerdown = event => {
    if (!run || event.button) return
    play(false)
    strip.setPointerCapture(event.pointerId)
    seek(timeline.stepAt(event))
}
strip.onpointermove = event => {
    if (strip.hasPointerCapture(event.pointerId)) seek(timeline.stepAt(event))
}
addEventListener("keydown", event => {
    if (!run || event.altKey || event.metaKey || event.ctrlKey || event.target.closest("input, select, #listing")) return
    const onStrip = event.target === strip
    if (!onStrip && event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
    if (!moves[event.key]) return
    event.preventDefault()
    play(false)
    moves[event.key]()
})
addEventListener("dragover", event => {
    event.preventDefault()
    byId("bench").classList.add("over")
})
addEventListener("dragleave", event => {
    if (!event.relatedTarget) byId("bench").classList.remove("over")
})
addEventListener("drop", event => {
    event.preventDefault()
    byId("bench").classList.remove("over")
    openFile(event.dataTransfer.files[0])
})
new ResizeObserver(() => run && paint()).observe(strip)
document.fonts.ready.then(() => run && paint())

const wanted = location.hash.slice(1)
if (wanted in EXAMPLES) byId("example").value = wanted
openExample(byId("example").value)
