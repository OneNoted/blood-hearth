export const number = n => n.toLocaleString("en-US")

const COLORS = ["#1d69ac", "#087970", "#6f54b8", "#a34969", "#2a639c", "#37705a"]
const HOST = "#f5ba56"
const ROW = 28
const RULER = 27
const LEVELS = 9

export class Walk {
    constructor({ profile, calls, offsets }) {
        this.profile = profile
        this.calls = calls
        this.offsets = offsets
        this.routines = profile.functions
        this.owner = new Uint32Array(offsets.length)
        this.visits = new Map()
        this.layers = []
        this.#nest()
        this.#assign()
    }

    get steps() { return this.offsets.length }
    name(index) { return this.routines[index].name }
    tone(index) { return this.routines[index].imported ? HOST : COLORS[index % COLORS.length] }
    callAt(step) { return this.calls[this.owner[step]] }
    parent(call) { return call.parent ? this.calls[call.parent - 1] : undefined }

    #nest() {
        for (const [id, call] of this.calls.entries()) {
            const depth = call.parent ? this.parent(call).depth + 1 : 0
            Object.assign(call, { id, depth, last: id, deepest: depth, own: 0, hits: new Map() })
            const layer = this.layers[depth] ??= []
            layer.push(call)
        }
        for (const call of this.calls.toReversed()) {
            const parent = this.parent(call)
            if (!parent) continue
            parent.last = Math.max(parent.last, call.last)
            parent.deepest = Math.max(parent.deepest, call.deepest)
        }
    }

    #assign() {
        const open = []
        let next = 0
        for (let step = 0; step < this.steps; step++) {
            while (open.length && open.at(-1).stop <= step) open.pop()
            while (next < this.calls.length && this.calls[next].start === step) {
                const call = this.calls[next++]
                if (call.stop > step) open.push(call)
            }
            const call = open.at(-1)
            this.owner[step] = call.id
            call.own++
            for (const visits of [call.hits, this.visits]) {
                const at = this.offsets[step]
                if (visits.has(at)) visits.get(at).push(step)
                else visits.set(at, [step])
            }
        }
    }
}

export class Timeline {
    #canvas
    #bars = []
    #shown = { start: 0, stop: 1 }
    #picture = document.createElement("canvas")
    #drawn = []

    constructor(canvas) { this.#canvas = canvas }

    draw(walk, scope, selected, at) {
        const canvas = this.#canvas
        const { start, stop } = scope ?? { start: 0, stop: walk.steps }
        const depth = scope?.depth ?? 0
        const width = canvas.clientWidth
        const scale = width / Math.max(1, stop - start)
        const levels = Math.min(LEVELS, (scope?.deepest ?? walk.layers.length - 1) - depth + 1)
        const top = Math.max(depth, (selected?.depth ?? depth) - levels + 1)
        const height = RULER + ROW * Math.max(2, levels) + 10
        const ratio = Math.min(devicePixelRatio || 1, 2)
        const inputs = [walk, scope, top, width, ratio, document.fonts.status]
        if (inputs.some((input, i) => input !== this.#drawn[i])) {
            this.#drawn = inputs
            this.#shown = { start, stop }
            canvas.style.height = `${height}px`
            for (const page of [canvas, this.#picture]) {
                page.width = Math.round(width * ratio)
                page.height = Math.round(height * ratio)
            }
            const pen = this.#picture.getContext("2d")
            pen.scale(ratio, ratio)
            this.#paint(pen, walk, scope, { top, levels, width, height, scale })
        }
        const pen = canvas.getContext("2d")
        pen.setTransform(1, 0, 0, 1, 0, 0)
        pen.clearRect(0, 0, canvas.width, canvas.height)
        pen.drawImage(this.#picture, 0, 0)
        pen.scale(ratio, ratio)
        const bar = this.#bars.find(bar => bar.call === selected)
        if (bar) {
            pen.lineWidth = 2
            pen.strokeStyle = "#ffe1aa"
            pen.strokeRect(bar.left + 1, bar.y + 1, Math.max(1, bar.width - 2), ROW - 5)
        }
        if (at >= start && at < stop) playhead(pen, (at + .5 - start) * scale, height)
    }

    #paint(pen, walk, scope, { top, levels, width, height, scale }) {
        const { start, stop } = this.#shown
        const font = getComputedStyle(this.#canvas).fontFamily
        pen.textBaseline = "middle"
        pen.font = `12px ${font}`
        ruler(pen, start, stop, width, height)
        pen.textAlign = "left"
        pen.font = `600 13px ${font}`
        this.#bars = []
        for (let level = top; level < top + levels; level++) {
            const y = RULER + (level - top) * ROW
            for (const call of walk.layers[level]) {
                if (scope && (call.id < scope.id || call.id > scope.last)) continue
                const bar = place(call, start, scale, width, y)
                this.#bars.push(bar)
                pen.fillStyle = walk.tone(call.index)
                pen.fillRect(bar.left, y, bar.width, ROW - 3)
                caption(pen, bar, walk.name(call.index))
            }
        }
        if (!walk.steps) {
            pen.fillStyle = "#ffffff"
            pen.fillText("Only device calls ran.", 12, height - 22)
        }
    }

    clear() {
        this.#drawn = []
        this.#bars = []
        this.#canvas.getContext("2d").reset()
    }

    callAt(event) {
        const { x, y } = this.#point(event)
        return this.#bars.findLast(bar => x >= bar.left && x < bar.left + bar.width + .6 && y >= bar.y && y < bar.y + ROW)?.call
    }

    stepAt(event) {
        const { start, stop } = this.#shown
        const step = start + Math.floor(this.#point(event).x * (stop - start) / this.#canvas.clientWidth)
        return Math.max(start, Math.min(stop - 1, step))
    }

    #point(event) {
        const area = this.#canvas.getBoundingClientRect()
        return { x: event.clientX - area.left, y: event.clientY - area.top }
    }
}

function place(call, start, scale, width, y) {
    const x = Math.min(width - 1, (call.start - start) * scale)
    if (call.start === call.stop) return { call, y, left: Math.max(0, Math.min(x - 1, width - 4)), width: 4 }
    return { call, y, left: x, width: Math.max(1, (call.stop - call.start) * scale - 1.3) }
}

function caption(pen, { call, left, width, y }, name) {
    if (width <= 35) return
    const short = name.slice(name.lastIndexOf(".") + 1)
    const text = [`${name}  ${number(call.stop - call.start)}`, name, short]
        .find(text => text && pen.measureText(text).width + 16 <= width)
    if (!text) return
    pen.fillStyle = "#ffffff"
    pen.fillText(text, left + 8, y + 12)
}

function ruler(pen, start, stop, width, height) {
    const marks = Math.max(1, Math.min(Math.floor(width / 105), stop - start))
    for (let i = 0; i <= marks; i++) {
        const step = Math.round((stop - start) * i / marks)
        const x = step * width / Math.max(1, stop - start)
        pen.fillStyle = "#375369"
        pen.fillRect(Math.floor(x), RULER - 7, 1, height - RULER + 6)
        pen.textAlign = i === marks ? "right" : i ? "center" : "left"
        pen.fillStyle = "#c4d6e5"
        if (i === 0 || stop > start) pen.fillText(number(start + step), x, 9)
    }
}

function playhead(pen, x, height) {
    pen.fillStyle = "#ffda88"
    pen.fillRect(Math.round(x) - 1, 19, 2, height - 19)
    pen.beginPath()
    pen.moveTo(x, 25)
    pen.lineTo(x - 4, 18)
    pen.lineTo(x + 4, 18)
    pen.fill()
}
