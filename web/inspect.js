const byId = id => document.getElementById(id)
const text = (id, value) => { byId(id).textContent = value }
const data = JSON.parse(byId("data").textContent)
const walk = new Walk(data)
const {profile, calls, offsets, routines, owner} = walk
const names = routines.map(f => f.name)
const opAt = new Map()
const byFunction = routines.map(() => [])

for (const f of routines) {
    for (const op of f.code) opAt.set(op.at, op.op)
}
for (const c of calls) byFunction[c.index].push(c.id)

const view = {
    scope: -1, selected: 0, fn: calls[0].index, pos: 0, mode: "calls",
    cold: false, page: 0, codePage: 0, rows: [], code: []
}
const navSize = 64
const codeSize = 192
const chart = byId("chart")
const timeline = new Timeline(chart)
const tip = byId("tooltip")
const scrub = byId("scrub")
const search = byId("search")

function scope() {
    return calls[view.scope] || {start: 0, stop: offsets.length, depth: 0}
}

function shown(c) {
    const s = scope()
    return view.scope < 0 || (c.id >= s.id && c.id <= s.last)
}

function draw() {
    const selection = calls[view.selected]
    const busy = selection && selection.start !== selection.stop
    timeline.draw(walk, calls[view.scope], selection, busy ? view.pos : -1)
}

chart.onpointermove = event => {
    const c = timeline.callAt(event)
    chart.style.cursor = c ? "pointer" : "default"
    tip.hidden = !c
    if (!c) return
    tip.textContent = names[c.index] + " · " + number(c.stop - c.start) + " steps · " + number(c.own) + " own"
    const r = chart.getBoundingClientRect()
    tip.style.top = (event.clientY - r.top + 17) + "px"
    tip.style.left = Math.max(0, Math.min(event.clientX - r.left + 12, r.width - tip.offsetWidth)) + "px"
}
chart.onpointerleave = () => { tip.hidden = true }
chart.onclick = e => {
    tip.hidden = true
    const c = timeline.callAt(e)
    if (c) selectCall(c.id)
}
chart.ondblclick = e => {
    const c = timeline.callAt(e)
    if (c && c.stop > c.start) zoom(c.id)
}
new ResizeObserver(draw).observe(byId("plot"))

function node(tag, value = "") {
    const n = document.createElement(tag)
    n.textContent = value
    return n
}

function highlight(root, current) {
    const old = root.querySelector('[aria-current="true"]')
    if (current === old) return
    old?.removeAttribute("aria-current")
    if (!current) return
    current.setAttribute("aria-current", "true")
    const row = current.getBoundingClientRect()
    const area = root.getBoundingClientRect()
    if (row.top < area.top + 34 || row.bottom > area.bottom) root.scrollTop += row.top - area.top - area.height / 2
}

function pageRange(label, back, forward, size, total, page) {
    const start = size * page
    const end = Math.min(start + size, total)
    byId(label).parentElement.hidden = total <= size
    text(label, number(start + 1) + "–" + number(end) + " of " + number(total))
    byId(back).disabled = start === 0
    byId(forward).disabled = end === total
    return [start, end]
}

function navigable(move) {
    const query = search.value.toLowerCase().trim()
    const tree = view.mode === "calls"
    for (const id of ["calls","functions"]) byId(id).setAttribute("aria-pressed", String(id === view.mode))
    view.rows = (tree ? calls.filter(shown) : [...routines].sort((a,b) => b.own - a.own))
        .filter(c => names[c.index].toLowerCase().includes(query))
    const row = view.rows.findIndex(c => tree ? view.selected === c.id : view.fn === c.index)
    view.page = move && row >= 0 ? Math.floor(row / navSize) : 0
    drawNav()
}

function drawNav() {
    const tree = view.mode === "calls"
    const rows = byId("rows")
    const [start,end] = pageRange("range", "earlier", "later", navSize, view.rows.length, view.page)
    text("nav-title", tree ? "Execution order" : "Whole run")
    text("units", tree ? "Steps" : "Own steps")
    const fragment = document.createDocumentFragment()
    for (const c of view.rows.slice(start,end)) {
        const item = node("button")
        item.className = "navrow"
        item.dataset.id = tree ? c.id : c.index
        const title = node("span")
        if (tree) title.style.paddingLeft = Math.min(7, c.depth - scope().depth) * 11 + "px"
        const key = node("b")
        key.style.background = walk.tone(c.index)
        title.append(key, names[c.index])
        const info = tree ? (c.stop > c.start ? number(c.stop - c.start) : "Device") : number(c.own)
        item.title = (tree ? "Step " + number(c.start) + ", " : "") + names[c.index] + " · " + info
        item.append(title,node("span",info))
        item.onclick = () => tree ? selectCall(c.id) : selectFunction(c.index)
        fragment.append(item)
    }
    if (!view.rows.length) {
        const none = node("p","No matches. Try a shorter name or clear the search.")
        none.className = "empty"
        fragment.append(none)
    }
    rows.replaceChildren(fragment)
    rows.scrollTop = 0
    highlightNav()
}

function highlightNav() {
    const rows = byId("rows")
    const id = view.mode === "calls" ? view.selected : view.fn
    highlight(rows, rows.querySelector('[data-id="' + id + '"]'))
}

function scrollToNav() {
    const i = view.rows.findIndex(c => view.mode === "calls" ? c.id === view.selected : c.index === view.fn)
    if (i !== -1 && Math.floor(i / navSize) !== view.page) {
        view.page = Math.floor(i / navSize)
        drawNav()
    } else highlightNav()
}

function activeCall() {
    return view.mode === "calls" ? calls[view.selected] : null
}

function codeModel() {
    const f = routines[view.fn]
    const c = activeCall()
    const visits = c ? c.hits : walk.visits
    const total = c ? c.stop - c.start : f.total
    const own = c ? c.own : f.own
    const on = f.code.filter(x => visits.has(x.at)).length
    text("subject", f.name)
    text("signature", "#" + f.index + "   " + f.signature)
    text("usage", f.imported ? "Device call. The host supplies the result without running guest instructions." :
        (c ? "Call " + number(c.id + 1) : number(f.calls) + (f.calls === 1 ? " call" : " calls")) +
        " · " + number(own) + " own steps · " + number(total) + " with children · " + number(on) + " of " + number(f.code.length) + " instructions visited")
    byId("cold").disabled = f.imported
    byId("cold").setAttribute("aria-pressed", String(view.cold))
    byId("code").hidden = f.imported
    view.code = view.cold ? f.code.filter(op => !visits.has(op.at)) : f.code
    view.peak = view.code.reduce((n, op) => Math.max(n, visits.get(op.at)?.length || 0), 1)
    view.codePage = Math.max(0, Math.floor(view.code.findIndex(op => op.at === offsets[view.pos]) / codeSize))
    renderCode()
}

function renderCode() {
    const visits = activeCall()?.hits || walk.visits
    const [start,end] = pageRange("coderange", "backcode", "morecode", codeSize, view.code.length, view.codePage)
    const fragment = document.createDocumentFragment()
    for (const op of view.code.slice(start,end)) {
        const row = node("button")
        row.className = "op"
        row.dataset.at = op.at
        const hits = visits.get(op.at) || []
        row.disabled = !hits.length
        const bar = node("span")
        bar.className = "bar"
        const fill = node("i")
        fill.style.width = (100 * hits.length / view.peak) + "%"
        bar.append(fill)
        row.append(node("span",op.at),node("span",op.op),node("span",number(hits.length)),bar)
        row.title = op.op + (hits.length ? " · Jump to next visit" : " · Unvisited")
        row.onclick = () => {
            const next = hits.find(n => n > view.pos) ?? hits[0]
            if (next < scope().start || next >= scope().stop) view.scope = -1
            seek(next, true)
        }
        fragment.append(row)
    }
    if (!view.code.length) {
        const none = node("p", routines[view.fn].code.length ? "Every instruction ran. Turn off Unvisited only to see them." : "This function never ran, so its code is left out.")
        none.className = "empty"
        fragment.append(none)
    }
    byId("body").replaceChildren(fragment)
    byId("code").scrollTop = 0
    highlightLine()
}

function highlightLine() {
    const code = byId("code")
    const current = owner[view.pos] === view.selected && calls[view.selected]?.index === view.fn
    const found = current ? code.querySelector('[data-at="' + offsets[view.pos] + '"]') : null
    highlight(code, found)
    return found
}

function transport() {
    const s = scope()
    const c = calls[view.selected]
    const empty = !c || c.start === c.stop
    const roots = profile.spans.filter(span => span.row > 0)
    text("heading", view.scope < 0 ?
        (roots.length === 1 ? names[roots[0].index] : number(profile.summary.calls) + " exported calls") :
        names[s.index] + " · Call " + number(s.id + 1))
    text("stat", [
        data.results.length && "Returned " + data.results.join(", "),
        data.stopped && "Stopped: " + data.stopped.split("\n")[0],
        number(s.stop - s.start) + " steps",
        number(profile.visited) + " of " + number(profile.instructions) + " instructions visited in run",
        "Peak depth " + number(profile.depth),
    ].filter(Boolean).join(" · "))
    text("current", empty ? (c ? names[c.index] + " · device" : "Uncalled function") :
        "@" + offsets[view.pos] + "  " + opAt.get(offsets[view.pos]))
    text("step", empty ? (c ? "At " + number(c.start) : "No steps") : "Step " + number(view.pos))
    byId("prev").disabled = !offsets.length || !c || view.pos <= s.start
    byId("next").disabled = !offsets.length || !c || view.pos >= s.stop - (empty ? 0 : 1)
    byId("reset").disabled = view.scope < 0
    byId("parent").disabled = !c?.parent
    byId("inward").disabled = empty || view.scope === view.selected
    scrub.min = s.start
    scrub.max = Math.max(s.start, s.stop - 1)
    scrub.value = view.pos
    scrub.disabled = s.stop <= s.start
    draw()
}

function selectCall(id) {
    const c = calls[id]
    if (!c) return
    const reset = !shown(c)
    if (reset) view.scope = -1
    view.selected = id
    view.fn = c.index
    view.pos = c.start
    view.cold = false
    const switchMode = view.mode !== "calls" || search.value.length > 0
    view.mode = "calls"
    if (switchMode || reset) {
        search.value = ""
        navigable(true)
    } else scrollToNav()
    codeModel()
    transport()
}

function selectFunction(index) {
    const id = byFunction[index][0] ?? -1
    view.scope = -1
    view.fn = index
    view.selected = id
    view.pos = calls[id]?.start ?? 0
    view.cold = false
    scrollToNav()
    codeModel()
    transport()
}

function zoom(id) {
    view.scope = id
    if (id >= 0) {
        view.mode = "calls"
        view.selected = id
        view.fn = calls[id].index
        view.pos = calls[id].start
        view.cold = false
    }
    search.value = ""
    navigable(true)
    codeModel()
    transport()
}

function seek(pos, keep = false) {
    if (pos < scope().start || pos >= scope().stop) return
    const id = owner[pos]
    const c = calls[id]
    const redraw = view.cold || (view.mode === "calls" ? id !== view.selected : c.index !== view.fn)
    view.selected = id
    view.fn = c.index
    view.pos = pos
    view.cold = false
    if (redraw) {
        scrollToNav()
        codeModel()
    } else if (!highlightLine() && !keep) {
        const i = view.code.findIndex(op => op.at === offsets[pos])
        if (i !== -1) {
            view.codePage = Math.floor(i / codeSize)
            renderCode()
        }
    }
    transport()
}

byId("prev").onclick = () => seek(view.pos - 1)
byId("next").onclick = () => {
    const c = calls[view.selected]
    if (c) seek(view.pos + Number(c.start !== c.stop))
}
byId("parent").onclick = () => {
    const c = calls[view.selected]
    if (!c?.parent) return
    const id = c.parent - 1
    if (view.scope === view.selected) zoom(id)
    selectCall(id)
    seek(c.start - 1)
}
byId("reset").onclick = () => zoom(-1)
byId("inward").onclick = () => zoom(view.selected)
scrub.oninput = () => seek(Number(scrub.value))
for (const id of ["calls","functions"]) {
    byId(id).onclick = () => {
        if (id === view.mode) return
        if (id === "calls" && view.selected < 0) {
            view.selected = 0
            view.fn = calls[0].index
            view.pos = calls[0].start
        }
        if (id === "functions") view.scope = -1
        view.mode = id
        view.cold = false
        navigable(true)
        codeModel()
        transport()
    }
}
byId("cold").onclick = () => { view.cold = !view.cold; codeModel() }
byId("earlier").onclick = () => { view.page--; drawNav() }
byId("later").onclick = () => { view.page++; drawNav() }
byId("backcode").onclick = () => { view.codePage--; renderCode() }
byId("morecode").onclick = () => { view.codePage++; renderCode() }
search.oninput = () => navigable(false)
byId("guide").onclick = () => byId("help").showModal()
document.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey || byId("help").open || event.target.tagName === "INPUT") return
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault()
        byId(event.key === "ArrowRight" ? "next" : "prev").click()
    }
})
byId("save").onclick = () => {
    const link = node("a")
    const url = URL.createObjectURL(new Blob([byId("data").textContent], {type: "application/json"}))
    link.href = url
    link.download = "hearth.json"
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

navigable(true)
codeModel()
transport()
if (data.stopped && !data.stopped.startsWith("the instruction limit")) seek(offsets.length - 1)
