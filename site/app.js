import { callOf } from "./hearth.js"
import { Timeline, Walk, number } from "./walk.js"
import { Listing, Scenes, node, showInstruction, showLocals, showNothing, showStack, wide } from "./player.js"

const EXAMPLES = {
    chimes: {
        name: "phrases", args: [11], at: 1489,
        about: "How a bell (1 beat), a wood block (2) and a drum (3) can fill 11 beats, none twice in a row.",
    },
    scale: {
        name: "distance", args: [-1, 1], at: 4,
        about: "From -1 to 1 degree Celsius it is 3.6 degrees Fahrenheit. Rounding both ends first leaves 2.",
    },
    interchange: {
        name: "count", args: [8, 12, 0, 60], at: 33,
        about: "Two bus lines leave every 8 and 12 minutes. Counts the seats in an hour and how often both leave at once.",
    },
    faders: {
        name: "mix", args: [2, 30000, -10000], at: 8,
        about: "A stereo mixer in C. It picks one of its modes from an array of function pointers.",
    },
    logger: {
        name: "mean", args: [],
        about: "The mean of the last samples, before there are any. Step back to see where the 0 comes from.",
    },
    recorder: {
        recording: "recorder.json", args: [1], at: 90,
        about: "C firmware that reads a sensor and sends a packet. A recording plays the device.",
    },
}
const SHOWN = 40
const GUESSES = ["7", "3", "2", "1"]
const PARTS = ["#1d69ac", "#087970", "#6f54b8", "#a34969", "#b98a2e", "#5b7488"]

const byId = id => document.getElementById(id)
const worker = new Worker("engine.js", { type: "module" })
const waiting = new Map()
const timeline = new Timeline(byId("chart"))
const template = fetch("report.txt").then(response => response.text())
let module
let run
let own
let visit = 0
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
    if (!walk.steps) return timeline.draw(walk, undefined, walk.calls[0], -1)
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
        if (!walk.steps) showNothing("Only the device was called. No instruction ran.")
        byId("save").disabled = false
        byId("play").disabled = !walk.steps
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
    const rows = found.sections.slice(0, SHOWN).map(({ name, at, size }, i) => {
        const row = node("tr")
        const title = node("td")
        const key = node("i")
        key.style.background = PARTS[i % PARTS.length]
        title.append(key, name)
        row.append(title, node("td", number(at)), node("td", number(size)))
        return row
    })
    if (found.sections.length > SHOWN) rows.push(wide(`and ${number(found.sections.length - SHOWN)} more`))
    byId("sections").tBodies[0].replaceChildren(...rows)
    byId("parts").replaceChildren(...found.sections.slice(0, SHOWN).map(({ size }, i) => {
        const part = node("i")
        part.style.cssText = `flex-grow: ${size}; background: ${PARTS[i % PARTS.length]}`
        return part
    }))
    const needs = found.imports.slice(0, SHOWN).map(({ name, detail }) => {
        const row = node("tr")
        row.append(node("td", name), node("td", detail))
        return row
    })
    if (!needs.length) needs.push(wide("Nothing. It runs on its own."))
    if (found.imports.length > SHOWN) needs.push(wide(`and ${number(found.imports.length - SHOWN)} more`))
    byId("imports").tBodies[0].replaceChildren(...needs)
}

async function open(name, bytes, about = "") {
    const mine = visit
    play(false)
    const found = await ask("open", bytes)
    if (mine !== visit) return false
    module = { name, exports: found.exports, gaps: new Set(found.unchecked.map(gap => gap.function)) }
    clear()
    const gaps = found.unchecked.length
    byId("about").classList.toggle("warns", gaps > 0)
    byId("about").textContent = !gaps ? about :
        `${gaps === 1 ? "One function" : `${number(gaps)} functions`} of ${name}.wasm cannot run here: ${found.unchecked[0].why}.`
    byId("size").textContent = `${name}.wasm has ${number(found.size)} bytes, ${number(found.functions)} functions and ${number(found.instructions)} instructions.`
    const options = document.createDocumentFragment()
    for (const [i, item] of found.exports.entries()) options.append(new Option(item.name, i))
    byId("export").replaceChildren(options)
    describe(found)
    return true
}

async function get(path) {
    const response = await fetch(`examples/${path}`)
    if (!response.ok) throw new Error(`${path} did not load`)
    return new Uint8Array(await response.arrayBuffer())
}

async function openExample(key) {
    const { recording, name, args, at, about } = EXAMPLES[key]
    const mine = ++visit
    byId("example").value = key
    try {
        const [bytes, tape] = await Promise.all([get(`${key}.wasm`), recording && get(recording)])
        if (mine !== visit || !await open(key, bytes, about)) return
        if (name) byId("export").value = module.exports.findIndex(item => item.name === name)
        fields(args)
        await follow(tape ? new TextDecoder().decode(tape) : typed(), at)
    } catch (error) {
        if (mine === visit) say(error.message, true)
    }
}

function firstChoice({ exports, gaps }) {
    const plain = exports.findIndex(({ name, function: index }) => !gaps.has(index) && !/^(_|blood_|malloc|free)/.test(name))
    return Math.max(0, plain)
}

async function openFile(file) {
    if (!file) return
    const mine = ++visit
    try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        if (mine !== visit) return
        if (file.name.endsWith(".json")) return await follow(new TextDecoder().decode(bytes), 0)
        if (!await open(file.name.replace(/\.wasm$/, ""), bytes)) return
        own = file
        byId("own").textContent = file.name
        byId("own").selected = true
        history.replaceState(null, "", location.pathname)
        byId("export").value = firstChoice(module)
        fields()
        if (module.exports.length) await follow(typed())
        else say("This file exports no functions.", true)
    } catch (error) {
        if (mine === visit) say(`${file.name}: ${error.message}`, true)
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
byId("example").onchange = ({ target: { value } }) => {
    if (value === "own") return openFile(own)
    history.replaceState(null, "", `#${value}`)
    openExample(value)
}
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

const wanted = () => Object.keys(EXAMPLES).find(key => location.hash === `#${key}`)
addEventListener("hashchange", () => wanted() && openExample(wanted()))
openExample(wanted() ?? "chimes")
