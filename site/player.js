import { number } from "./walk.js"
import { explain, outline } from "./explain.js"

const byId = id => document.getElementById(id)
const WINDOW = 64
const LINE = 26

export function node(tag, text = "", kind = "") {
    const made = document.createElement(tag)
    made.textContent = text
    if (kind) made.className = kind
    return made
}

export class Scenes {
    #load
    #windows = new Map()

    constructor(load) { this.#load = load }

    #window(index) {
        if (!this.#windows.has(index)) this.#windows.set(index, this.#load(index * WINDOW).catch(() => []))
        return this.#windows.get(index)
    }

    async at(step) {
        const [before, here, after] = await Promise.all([step - 1, step, step + 1]
            .map(async step => step < 0 ? undefined : (await this.#window(Math.floor(step / WINDOW)))[step % WINDOW]))
        return { before, here, after }
    }
}

export class Listing {
    #walk
    #seek
    #index
    #lines = []
    #rows = new Map()
    #current

    constructor(walk, seek) {
        this.#walk = walk
        this.#seek = seek
        byId("listing").onscroll = () => this.#paint()
    }

    line(offset) { return this.#lines[this.#rows.get(offset)] }

    show(call, step, failed) {
        const offset = this.#walk.offsets[step]
        if (call.index !== this.#index) {
            this.#index = call.index
            this.#lines = outline(this.#walk.routines[call.index].code)
            this.#rows = new Map(this.#lines.map((line, row) => [line.at, row]))
            byId("lines").style.height = `${this.#lines.length * LINE}px`
        }
        this.#current = { step, offset, failed }
        const box = byId("listing")
        const top = this.#rows.get(offset) * LINE
        if (top < box.scrollTop + 2 * LINE || top > box.scrollTop + box.clientHeight - 3 * LINE) {
            box.scrollTop = top - box.clientHeight / 2 + LINE
        }
        this.#paint()
    }

    #paint() {
        const box = byId("listing")
        const first = Math.max(0, Math.floor(box.scrollTop / LINE) - 4)
        const last = Math.min(this.#lines.length, first + Math.ceil(box.clientHeight / LINE) + 8)
        const rows = []
        for (let row = first; row < last; row++) rows.push(this.#row(this.#lines[row], row))
        byId("lines").replaceChildren(...rows)
    }

    #row(line, row) {
        const visits = this.#walk.visits.get(line.at) ?? []
        const made = node("button", "", visits.length ? "line" : "line cold")
        made.type = "button"
        made.tabIndex = -1
        made.style.top = `${row * LINE}px`
        const op = node("span", line.op)
        op.style.paddingLeft = `${Math.min(line.depth, 12) * 1.4}ch`
        const callee = /^call (\d+)$/.exec(line.op)?.[1]
        if (callee) op.append(node("small", this.#walk.routines[callee].name))
        made.append(node("span", line.at, "at"), op, node("span", visits.length ? `${number(visits.length)}×` : "", "hits"))
        made.title = visits.length ? "Go to the next time this runs" : "Not reached in this run"
        if (line.at === this.#current.offset) {
            made.setAttribute("aria-current", "true")
            made.classList.toggle("fail", this.#current.failed)
        }
        made.onclick = () => {
            if (visits.length) this.#seek(visits.find(step => step > this.#current.step) ?? visits[0])
        }
        return made
    }
}

export function showInstruction(walk, step, line, scenes, stopped) {
    const { here, after } = scenes
    const name = index => walk.routines[index]?.name
    const taken = here?.taken ?? 0
    const ended = step === walk.steps - 1
    byId("op").textContent = line.op
    const hint = stopped?.startsWith("nothing answers") ? " A recording dropped on this page can answer it." : ""
    byId("told").textContent = ended && stopped ? `The run stops here: ${stopped}.${hint}` : explain(line.op, { target: line.target, name, taken })
    document.querySelector(".now").classList.toggle("stopped", Boolean(ended && stopped))
    const same = after && walk.owner[step] === walk.owner[step + 1]
    const left = same ? after.operands.slice(here.operands.length - Math.min(taken, here.operands.length)) : []
    const used = here ? here.operands.slice(here.operands.length - Math.min(taken, here.operands.length)) : []
    byId("effect").textContent = used.length && left.length ? `${values(used)} → ${values(left)}` :
        used.length ? `takes ${values(used)}` : left.length ? `leaves ${values(left)}` : ""
}

const values = slots => slots.length > 4 ? `${slots.length} values` : slots.map(slot => slot.value).join(", ")

export function showNothing(why = "Pick another function or change its arguments.") {
    for (const id of ["path", "effect", "position"]) byId(id).textContent = ""
    byId("routine").textContent = "Function"
    for (const id of ["lines", "stack", "locals"]) byId(id).replaceChildren()
    byId("op").textContent = "Nothing ran"
    byId("told").textContent = why
    byId("lines").style.height = 0
    document.querySelector(".now").classList.remove("stopped")
}

export function showStack(here) {
    const list = byId("stack")
    if (!here) return
    const room = Math.max(3, Math.floor((list.clientHeight - 8) / 36))
    const hidden = here.hidden_operands
    const crowded = here.operands.length + hidden > room
    const shown = here.operands.toReversed().slice(0, crowded ? room - 1 : room)
    const rest = here.operands.length + hidden - shown.length
    const old = [...list.children].reverse()
    const bricks = shown.map(({ kind, value }, i) => {
        const brick = node("li", "", i < here.taken ? "taken" : "")
        brick.append(node("span", kind), node("b", value))
        const before = old[shown.length - 1 - i]
        if (before?.textContent !== brick.textContent) brick.classList.add("new")
        return brick
    })
    if (rest) bricks.push(node("li", `${number(rest)} more below`, "more"))
    if (!bricks.length) bricks.push(node("li", "Empty", "none"))
    list.replaceChildren(...bricks)
}

export function showLocals(before, here, fresh) {
    if (!here) return
    const rows = here.locals.map(({ kind, value }, i) => {
        const row = node("tr", "", fresh && before?.locals[i]?.value !== value ? "fresh" : "")
        row.append(node("td", i), node("td", kind), node("td", value))
        return row
    })
    if (here.hidden_locals) rows.push(wide(`and ${number(here.hidden_locals)} more`))
    if (!rows.length) rows.push(wide("This function has none."))
    byId("locals").replaceChildren(...rows)
}

export function wide(text) {
    const row = node("tr")
    const cell = node("td", text)
    cell.colSpan = 3
    row.append(cell)
    return row
}
