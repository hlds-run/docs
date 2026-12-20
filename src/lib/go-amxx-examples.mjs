import { constantsGo, formattedGo, helloGo, scopedConstantsGo, welcomeGo } from './go-amxx-compiler.mjs';

export const goAmxxExamples = [
  {
    id: 'hello-world', title: 'Hello World',
    description: 'Register a plugin and print a startup message in the server console.',
    source: helloGo,
  },
  {
    id: 'startup-checklist', title: 'Startup checklist',
    description: 'Send several console lines on map load with a shared module prefix.',
    source: `package main

const prefix = "[Workshop] "

func PluginInit() {
    RegisterPlugin("Workshop Startup", "1.0", "HLDS.run")
    ServerPrint(prefix + "Plugin initialized.")
    ServerPrint(prefix + "Check amxx plugins for the loaded version.")
    ServerPrint(prefix + "Ready for players.")
}
`,
  },
  {
    id: 'plugin-metadata', title: 'Plugin metadata only',
    description: 'Set the name, version and author shown by amxx plugins, without printing to the console.',
    source: `package main

const (
    name string = "Map Notes"
    version     = "1.2.0"
    author      = "HLDS.run"
)

func PluginInit() {
    RegisterPlugin(name, version, author)
}
`,
  },
  {
    id: 'string-constants', title: 'String constants',
    description: 'Join constant strings at compile time, with no runtime concatenation.',
    source: constantsGo,
  },
  {
    id: 'local-constants', title: 'Local constants and shadowing',
    description: 'Compare a package constant with a same-named local constant declared later.',
    source: scopedConstantsGo,
  },
  {
    id: 'public-slots', title: 'Public slot calculation',
    description: 'Compute a slot budget and combine %s, %d and %% in the same format string.',
    source: formattedGo,
  },
  {
    id: 'queue-capacity', title: 'Queue capacity in different bases',
    description: 'Use hex, binary, octal and underscore-separated decimal constants in an operator-facing log.',
    source: `package main

const (
    capacity   int = 0x20
    reserved   int = 0b0010
    warming    int = 0o4
    intervalMs int = 1_000
)

func PluginInit() {
    const open = capacity - (reserved + warming)
    ServerPrint("Queue settings: %d available of %d; poll interval: %d ms", open, capacity, intervalMs)
}
`,
  },
  {
    id: 'signed-offset', title: 'Signed timing offset',
    description: 'Combine unary minus, addition and subtraction to print a signed offset in milliseconds.',
    source: `package main

const baselineMs int = 100
const expectedMs int = 125
const correctionMs int = -5

func PluginInit() {
    const offsetMs int = baselineMs - expectedMs + correctionMs
    ServerPrint("Clock offset: %d ms", offsetMs)
}
`,
  },
  {
    id: 'local-copies', title: 'Local integer variables',
    description: 'Update a local in the startup callback and copy a player slot passed at runtime.',
    source: `package main

func PluginInit() {
    var queued int
    ServerPrint("Queue before setup: %d", queued)
    queued = 4
    ServerPrint("Queue after setup: %d", queued)
}

func ClientPutInServer(player int) {
    slot := player
    ServerPrint("Player arrived in slot %d", slot)
}
`,
  },
  {
    id: 'queue-limit', title: 'Queue limit branches',
    description: 'Choose a server message by comparing the live queue length with a limit.',
    source: `package main

const limit int = 8

func PluginInit() {
    queued := 6
    if queued < limit {
        ServerPrint("Queue has room: %d / %d", queued, limit)
    } else if queued == limit {
        ServerPrint("Queue is full: %d / %d", queued, limit)
    } else {
        ServerPrint("Queue is over capacity by %d", queued - limit)
    }
}
`,
  },
  {
    id: 'queue-budget-helper', title: 'Queue budget helper',
    description: 'Call the same int-returning Go function twice with different slot budgets.',
    source: `package main

func PluginInit() {
    public := available(32, 4)
    warmup := available(16, 2)
    ServerPrint("Available slots: %d public, %d warmup", public, warmup)
}

func available(total, reserved int) int {
    return total - reserved
}
`,
  },
  {
    id: 'queue-budget-floor', title: 'Queue budget with a floor',
    description: 'Use a local and an early return to keep the available slot count from going negative.',
    source: `package main

func PluginInit() {
    ServerPrint("Available: %d / %d", available(32, 4), available(4, 6))
}

func available(total, reserved int) int {
    remaining := total - reserved
    if remaining < 0 {
        return 0
    }
    return remaining
}
`,
  },
  {
    id: 'queue-ready-bool', title: 'Queue ready flag',
    description: 'Store a comparison in a local bool and update the flag before choosing a branch.',
    source: `package main

func PluginInit() {
    var paused bool
    queued := 3
    ready := !paused && queued < 8
    if ready {
        ServerPrint("Queue is ready")
    }
    paused = true
    ready = !paused && queued < 8
    if !ready {
        ServerPrint("Queue is paused")
    }
}
`,
  },
  {
    id: 'queue-if-init', title: 'Queue check with an initializer',
    description: 'Compute the free slots once and keep that local scoped to the if/else.',
    source: `package main

func PluginInit() {
    queued := 3
    if free := 8 - queued; free > 0 {
        ServerPrint("Free slots: %d", free)
    } else {
        ServerPrint("Queue is full")
    }
}
`,
  },
  {
    id: 'queue-range', title: 'Count queue batches with range',
    description: 'Iterate over a small constant number of batches without blocking on an unbounded loop.',
    source: `package main

func PluginInit() {
    total := 0
    for batch := range 4 {
        total = total + (batch + 1) * 2
    }
    ServerPrint("Total slots across batches: %d", total)
}
`,
  },
  {
    id: 'queue-counter-updates', title: 'Update a queue counter',
    description: 'Use Go compound assignments and increment or decrement statements on AMXX integer cells.',
    source: `package main

func PluginInit() {
    queued := 3
    queued += 2
    queued *= 2
    queued -= 1 + 2
    queued++
    queued--
    ServerPrint("Queued: %d", queued)
}
`,
  },
  {
    id: 'queue-compare-flags', title: 'Compare queue flags',
    description: 'Compare two bool values or the results of grouped conditions, without converting them to integers.',
    source: `package main

func PluginInit() {
    queued := 3
    var paused bool
    hasWork := queued > 0
    needsAttention := hasWork != paused
    if needsAttention == true && !paused == hasWork {
        ServerPrint("Queue needs attention")
    }
}
`,
  },
  {
    id: 'queue-bitmasks', title: 'Update queue flags with bit masks',
    description: 'Set, clear and toggle option bits in a signed 32-bit Go integer.',
    source: `package main

const slotOpen = 1
const notify = 4

func PluginInit() {
    flags := slotOpen
    flags |= notify
    flags &^= slotOpen
    if flags & notify != 0 {
        ServerPrint("Notify bit remains: %d", flags)
    }
}
`,
  },
  {
    id: 'queue-bit-shifts', title: 'Build queue flags with shifts',
    description: 'Build each flag with a constant shift and extract fields from a 32-bit value.',
    source: `package main

const slotBit = 3

func PluginInit() {
    flags := 1 << slotBit
    flags <<= 1
    ServerPrint("Flag mask: %d; low field: %d", flags, flags >> 2)
}
`,
  },
  {
    id: 'queue-admission-helper', title: 'Reuse a queue admission rule',
    description: 'Pass a bool condition to a private helper and use its bool result in a branch.',
    source: `package main

func canJoin(queued, limit int, paused bool) bool {
    return !paused && queued < limit
}

func PluginInit() {
    queued := 3
    paused := false
    if canJoin(queued, 8, paused || queued < 0) {
        ServerPrint("Queue admission is open")
    }
}
`,
  },
  {
    id: 'queue-policy-constants', title: 'Define a queue policy with bool constants',
    description: 'Name a compile-time rule and use it in conditions without storing it in a variable.',
    source: `package main

const (
    allowRemote bool = true
    reserveSlots = 2
    publishQueue = allowRemote && reserveSlots > 0
)

func PluginInit() {
    if publishQueue {
        ServerPrint("The remote queue is enabled")
    }
}
`,
  },
  {
    id: 'queue-switch', title: 'Choose a queue action with switch',
    description: 'Select one branch for an integer state, with grouped cases and a default.',
    source: `package main

func PluginInit() {
    state := 2
    switch state {
    case 0:
        ServerPrint("Queue is closed")
    case 1, 2:
        ServerPrint("Queue is open")
    default:
        ServerPrint("Unknown queue state: %d", state)
    }
}
`,
  },
  {
    id: 'queue-switch-predicates', title: 'Choose a queue action by condition',
    description: 'Use a tagless switch to evaluate boolean cases in order, until one is true.',
    source: `package main

func PluginInit() {
    queued := 3
    paused := false
    switch {
    case paused, queued == 0:
        ServerPrint("Queue is paused or empty")
    case queued < 8:
        ServerPrint("Queue can accept more players")
    default:
        ServerPrint("Queue is full")
    }
}
`,
  },
  {
    id: 'queue-switch-init', title: 'Choose a queue action with a scoped initializer',
    description: 'Compute the available slots once and keep that binding inside the switch.',
    source: `package main

func PluginInit() {
    queued := 3
    switch free := 8 - queued; {
    case free <= 0:
        ServerPrint("No free slots")
    default:
        ServerPrint("Slots open: %d", free)
    }
}
`,
  },
  {
    id: 'map-lifecycle', title: 'Trace the map lifecycle',
    description: 'Log precache, initialization, configuration and teardown on each map.',
    source: `package main

func PluginPrecache() {
    ServerPrint("AMXX lifecycle: precache")
}

func PluginInit() {
    RegisterPlugin("Go lifecycle", "1.0", "Go Lab")
    ServerPrint("AMXX lifecycle: init")
}

func PluginCfg() {
    ServerPrint("AMXX lifecycle: cfg")
}

func PluginEnd() {
    ServerPrint("AMXX lifecycle: end")
}
`,
  },
  {
    id: 'map-assets', title: 'Precache a model and a sound',
    description: 'Register constant asset paths during map precache before the map starts.',
    source: `package main

const playerModel = "models/player/leet/leet.mdl"
const footstep = "player/pl_step1.wav"

func PluginPrecache() {
    PrecacheModel(playerModel)
    PrecacheSound(footstep)
}

func PluginInit() {
    RegisterPlugin("Go map assets", "1.0", "Go Lab")
    ServerPrint("Model and sound precached")
}
`,
  },
  {
    id: 'map-state', title: 'Keep state between map callbacks',
    description: 'Count joins in a package variable and see it reset when AMX Mod X reloads the plugin.',
    source: `package main

const initial = 10
var joins int = initial
var ready bool

func PluginInit() {
    RegisterPlugin("Go map state", "1.0", "Go Lab")
    if !ready {
        ServerPrint("AMXX state: initial %d", joins)
    }
}

func PluginCfg() {
    ready = true
}

func ClientPutInServer(_ int) {
    if ready {
        joins++
        ServerPrint("AMXX state: joins %d", joins)
    }
}

func PluginEnd() {
    ServerPrint("AMXX state: final %d", joins)
}
`,
  },
  {
    id: 'raw-string', title: 'Raw string for a path',
    description: 'Keep backslashes verbatim in a Go raw string, then pass the path as a %s value.',
    source: `package main

const logPath = \`C:\\hlds\\cstrike\\addons\\amxmodx\\logs\`

func PluginInit() {
    ServerPrint("Windows log directory: %s", logPath)
}
`,
  },
  {
    id: 'unicode-console', title: 'Unicode console message',
    description: 'Use UTF-8 text and a Go Unicode escape in a console message.',
    source: `package main

const greeting = "Hello, server! ☀"
const arrow = "\\u2192"

func PluginInit() {
    ServerPrint("%s %s %s", arrow, greeting, "HLDS")
}
`,
  },
  {
    id: 'helper-evaluation-order', title: 'Update state in helpers in Go order',
    description: 'Check the order of side effects in arguments and comparisons, and short-circuit a call.',
    source: `package main

var count int

func step() int {
    count++
    return count
}

func current() int { return count }

func combine(first, second int) int { return 10 * first + second }

func PluginInit() {
    ServerPrint("AMXX order: %d %d %d", current(), combine(step(), step()), current())
    if step() < step() { ServerPrint("AMXX order: comparison") }
    if false && step() > 0 { ServerPrint("AMXX order: unexpected") }
    ServerPrint("AMXX order: final %d", current())
}
`,
  },
  {
    id: 'signed-runtime-division', title: 'Divide a signed runtime value',
    description: 'Compare quotient and remainder for positive, negative, and minimum 32-bit operands.',
    source: `package main

func quotient(delta, interval int) int {
    delta /= interval
    return delta
}

func remainder(delta, interval int) int {
    return delta % interval
}

func PluginInit() {
    ServerPrint("AMXX divide: %d %d", quotient(-7, 3), remainder(-7, 3))
    ServerPrint("AMXX divide: %d %d", quotient(7, -3), remainder(7, -3))
    ServerPrint("AMXX divide: %d %d", quotient(-7, -3), remainder(-7, -3))
    ServerPrint("AMXX divide: %d %d", quotient(-2147483648, -1), remainder(-2147483648, -1))
    ServerPrint("AMXX divide: %d %d", quotient(-2147483648, 3), remainder(-2147483648, 3))
    ServerPrint("AMXX divide: %d %d", quotient(2147483647, -2147483648), remainder(2147483647, -2147483648))
}
`,
  },
  {
    id: 'per-slot-array', title: 'Keep state per player slot',
    description: 'Index a fixed integer array with the real AMXX slot and clear its entry when that slot is released.',
    source: `package main

const maxSlots = 32
var visits [maxSlots+1]int

func PluginInit() {
    RegisterPlugin("Slot visits", "1.0", "Go Lab")
}

func ClientPutInServer(player int) {
    visits[player] = visits[player] + 1
    ServerPrint("AMXX array: joined %d %d", player, visits[player])
}

func ClientDisconnected(player int) {
    visits[player] = 0
    ServerPrint("AMXX array: cleared %d %d", player, visits[player])
}
`,
  },
  {
    id: 'per-slot-bool', title: 'Track active sessions by slot',
    description: 'Combine a bool array with the AMXX connection predicate and clear each slot independently.',
    source: `package main

const maxSlots = 32
var active [maxSlots+1]bool

func PluginInit() {
    RegisterPlugin("Active sessions", "1.0", "Go Lab")
}

func ClientPutInServer(player int) {
    if !active[player] && IsUserConnected(player) {
        active[player] = true
        ServerPrint("AMXX sessions: active %d", player)
    }
}

func ClientDisconnected(player int) {
    if active[player] {
        active[player] = false
        if !active[player] {
            ServerPrint("AMXX sessions: cleared %d", player)
        }
    }
}
`,
  },
  {
    id: 'scan-live-slots', title: 'Scan slots using the server’s capacity',
    description: 'Evaluate the integer range bound once and inspect the configured player slots.',
    source: `package main

var scans int

func capacity() int {
    scans++
    return GetMaxPlayers()
}

func PluginInit() {
    ServerPrint("AMXX scan: ready")
}

func ClientPutInServer(player int) {
    connected := 0
    for slot := range capacity() {
        if IsUserConnected(slot + 1) {
            connected++
        }
    }
    negative := -GetMaxPlayers()
    for range negative {
        connected = -1
    }
    ServerPrint("AMXX scan: %d %d %d", player, connected, scans)
}
`,
  },
  {
    id: 'variable-bit-shifts', title: 'Shift by a runtime bit count',
    description: 'Compare ordinary and large shift counts with signed 32-bit Go semantics.',
    source: `package main

func shiftLeft(value, count int) int {
    value <<= count
    return value
}

func shiftRight(value, count int) int {
    return value >> count
}

func PluginInit() {
    ServerPrint("AMXX shift: %d %d", shiftLeft(5, 3), shiftRight(-8, 3))
    ServerPrint("AMXX shift: %d %d", shiftLeft(1, 32), shiftRight(-4, 80))
    ServerPrint("AMXX shift: %d %d", shiftLeft(7, 0), shiftRight(5, 32))
}
`,
  },
  {
    id: 'slice-runtime-strings', title: 'Extract a byte range from a string',
    description: 'Split a label at a UTF-8 byte boundary, then reuse the original variable safely.',
    source: `package main
func PluginInit() {
    label := "π:ready"
    separator := 2
    prefix := label[:separator]
    rawByte := label[1:2]
    label = label[separator+1:]
    empty := label[len(label):]
    ServerPrint("AMXX string slices: %s %s %d", prefix, label, len(empty))
    ServerPrint("AMXX string slices: %d %d", int(rawByte[0]), len(rawByte))
}
`,
  },
  {
    id: 'generated-server-scalars', title: 'Use generated AMXX bindings',
    description: 'Read server flags and clamp a value through the generated native and forward registry.',
    source: `package main
func PluginInit() {
    value := Clamp(40, 1, 16)
    if IsDedicatedServer() && IsLinuxServer() {
        ServerPrint("AMXX generated: init %d", value)
    } else {
        ServerPrint("AMXX generated: init %d", Clamp(-4, 1, 16))
    }
}
func PluginCfg() {
    ServerPrint("AMXX generated: cfg %d", Clamp(-4, 1, 16))
}
`,
  },
  {
    id: 'generated-player-scalars', title: 'Inspect player state on join',
    description: 'Read basic player statistics and flags through generated AMXX bindings.',
    source: `package main

const (
    flagBot = 1 << iota
    flagProxy
    flagAlive
    flagConnecting
    flagAuthorized
)

func PluginInit() {}
func ClientPutInServer(player int) {
    var flags int
    if IsUserBot(player) { flags |= flagBot }
    if IsUserHLTV(player) { flags |= flagProxy }
    if IsUserAlive(player) { flags |= flagAlive }
    if IsUserConnecting(player) { flags |= flagConnecting }
    if IsUserAuthorized(player) { flags |= flagAuthorized }
    ServerPrint("AMXX player state: %d %d %d %d %d %d %d",
        player, GetUserUserID(player), GetUserHealth(player), GetUserArmor(player),
        GetUserFrags(player), GetUserDeaths(player), flags)
}
`,
  },
  {
    id: 'generated-string-input', title: 'Validate maps and read flags',
    description: 'Pass read-only Go strings to three generated AMXX bindings.',
    source: `package main
func accessFlags() string {
    return "a" + "c"
}
func PluginInit() {
    current := GetMapName()
    if IsMapValid(current) && CvarExists("mp_timelimit") && !IsMapValid("go_lab_never_a_map_25") {
        ServerPrint("AMXX string API: %d", ReadFlags(accessFlags()))
    } else {
        ServerPrint("AMXX string API: failed check")
    }
}
`,
  },
  {
    id: 'generated-mixed-input', title: 'Match a map name with the AMXX string API',
    description: 'Use two strings and an explicit prefix length with generated bindings; zero compares the complete strings.',
    source: `package main
func needle() string {
    return "dust"
}
func PluginInit() {
    label := "de_Dust2"
    exactOffset := Contain(label, needle())
    foldedOffset := Containi(label, needle())
    if Equal(label, "de_Dust2", 0) && Equali(label, "DE_DUST", 7) && !Equali(label, "DE_DUST", 0) {
        ServerPrint("AMXX string matching: %d %d", exactOffset, foldedOffset)
    } else {
        ServerPrint("AMXX string matching: failed check")
    }
}
`,
  },
  {
    id: 'generated-byte-classification', title: 'Classify bytes in a configuration token',
    description: 'Distinguish ASCII digits, letters and spaces from a UTF-8 lead byte.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    text := "7Az π"
    digit := IsDigit(int(text[0]))
    alpha := IsAlpha(int(text[1]))
    lower := IsCharLower(int(text[2]))
    space := IsSpace(int(text[3]))
    upper := IsCharUpper(int(text[1]))
    alnum := IsAlnum(int(text[2]))
    mask := 0
    if digit == true && alpha && lower && space && upper && alnum { mask = 1 }
    width := IsCharMB(int(text[4]))
    if IsAlpha(int(text[4])) { mask = -1 }
    ServerPrint("AMXX byte classes: %d %d", mask, width)
}
`,
  },
  {
    id: 'generated-player-origin', title: 'Read a player’s position into a fixed array',
    description: 'Read the connected player’s origin as three integer coordinates; check success before using them.',
    source: `package main
const originClient = 0

func PluginInit() {}
func ClientPutInServer(player int) {
    var position [3]int
    if GetUserOrigin(player, &position, originClient) {
        ServerPrint("AMXX origin: %d %d %d %d", player, position[0], position[1], position[2])
    }
}
`,
  },
  {
    id: 'generated-vector-basis', title: 'Convert a direction into angles and back',
    description: 'Read an input vector and write results to local three-component arrays.',
    source: `package main
const forward = 1
const right = 2
const up = 3

func PluginInit() {}
func PluginCfg() {
    direction := [3]float32{0, 1, 0}
    var angles [3]float32
    var basis [3]float32
    if !VectorToAngle(direction, &angles) { return }
    if !AngleVector(angles, forward, &basis) { return }
    forwardY := basis[1]
    if !AngleVector(angles, right, &basis) { return }
    rightX := basis[0]
    if !AngleVector(angles, up, &basis) { return }
    ServerPrint("AMXX vector basis: %f %f %f %f", angles[1], forwardY, rightX, basis[2])
}
`,
  },
  {
    id: 'generated-vector-lengths', title: 'Measure distances with three-cell vectors',
    description: 'Store coordinates in local float32 arrays and compare length with point-to-point distance.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    a := [3]float32{3, 0, 0}
    b := [3]float32{0, 4, 0}
    var c [3]float32
    c[0] = a[0]
    c[1] = b[1]
    lenC := VectorLength(c)
    gap := VectorDistance(a, b)
    same := GetDistanceF(c, c)
    ServerPrint("AMXX vector lengths: %f %f %f %f", lenC, gap, same, c[1])
}
`,
  },
  {
    id: 'generated-config-lifecycle', title: 'Read settings after all configs execute',
    description: 'Trace configuration stages and read a server setting once the configuration has taken effect.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    ServerPrint("AMXX config phase: plugin cfg")
}

func OnAutoConfigsBuffered() {
    ServerPrint("AMXX config phase: commands buffered")
}

func OnConfigsExecuted() {
    ServerPrint("AMXX config phase: settings ready")
    ServerPrint("Server gravity after configs: %f", GetCvarFloat("sv_gravity"))
}
`,
  },
  {
    id: 'generated-inverse-trig', title: 'Find an angle and preserve its quadrant',
    description: 'Compare inverse trig units and use atan2 with y first, x second.',
    source: `package main
const degrees = 1
const grades = 2

func PluginInit() {}
func PluginCfg() {
    a := FloatAtan(1, degrees)
    b := FloatAcos(0.5, degrees)
    c := FloatAsin(-0.5, grades)
    bearing := FloatAtan2(1, -1, degrees)
    ServerPrint("AMXX inverse angles: %f %f %f %f", a, b, c, bearing)
}
`,
  },
  {
    id: 'generated-extended-float', title: 'Convert integers and use extended float math',
    description: 'Convert a runtime cell to float32, compute a logarithm and compare hyperbolic functions.',
    source: `package main
const radians = 0
const degrees = 1

func PluginInit() {}
func PluginCfg() {
    count := 100
    amount := FloatFromInt(count)
    exponent := FloatLog(amount, 10)
    s := FloatSinh(0.5, radians)
    c := FloatCosh(0.5, radians)
    t := FloatTanh(90, degrees)
    ServerPrint("AMXX extended math: %f %f %f %f %f", amount, exponent, s, c, t)
}
`,
  },
  {
    id: 'generated-numeric-prefix', title: 'Parse numbers and check the consumed bytes',
    description: 'Read an integer or float prefix and distinguish a valid zero from failed conversion.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    end := -1
    slot := StrToLong(" 0x10tail", &end, 0)
    ServerPrint("AMXX prefix: integer %d at %d", slot, end)
    value := StrToFloatPrefix("-2.5ms", &end)
    ServerPrint("AMXX prefix: float %f at %d", value, end)
    zero := StrToLong("0", &end, 10)
    ServerPrint("AMXX prefix: zero %d at %d", zero, end)
    missing := StrToLong("oops", &end, 10)
    ServerPrint("AMXX prefix: invalid %d at %d", missing, end)
}
`,
  },
  {
    id: 'generated-text-inspection', title: 'Inspect and compare AMXX text',
    description: 'Measure UTF-8 bytes, find a token, compare prefixes and parse a numeric setting.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    text := "π:ready"
    ServerPrint("AMXX text: %d %d %d %d", StrLen(text), GetCharBytes(text), StrFind(text, "ready", false, 0), StrFind(text, "ready", false, 4))
    order := 0
    if StrCmp("alpha", "beta", false) < 0 { order = -1 }
    prefix := StrNCmp("ReadyNow", "ready", 5, true)
    ServerPrint("AMXX parses: %d %d %d %f", order, prefix, StrToNum("-12"), StrToFloat("-2.5"))
}
`,
  },
  {
    id: 'generated-cvar-bounds', title: 'Read and remove an owned ConVar bound',
    description: 'Set both bounds on a demo ConVar, read the lower bound into a local float32, then remove it.',
    source: `package main
const upperBound = 0
const lowerBound = 1

func PluginInit() {
    CreateIntCvar("go_lab_demo_bounds", 7)
}

func PluginCfg() {
    setting := GetCvarPointer("go_lab_demo_bounds")
    if !CvarHandleValid(setting) { return }
    if !SetPcvarBounds(setting, upperBound, true, 12.5) { return }
    if !SetPcvarBounds(setting, lowerBound, true, 2.5) { return }
    var limit float32
    if GetPcvarBounds(setting, lowerBound, &limit) {
        ServerPrint("AMXX lower bound: %f", limit)
    }
    if !SetPcvarBounds(setting, lowerBound, false, 0) { return }
    if !GetPcvarBounds(setting, lowerBound, &limit) {
        ServerPrint("AMXX lower bound: absent")
    }
    if GetPcvarBounds(setting, upperBound, &limit) {
        ServerPrint("AMXX upper bound: %f", limit)
    }
}
`,
  },
  {
    id: 'generated-cvar-value-roundtrip', title: 'Update and read an owned ConVar',
    description: 'Try integer, bool, float, and string setters on a demo ConVar; verify each update by reading it back.',
    source: `package main
func PluginInit() {
    CreateIntCvar("go_lab_demo_tuning", 7)
}

func PluginCfg() {
    setting := GetCvarPointer("go_lab_demo_tuning")
    if !CvarHandleValid(setting) { return }
    if SetPcvarNum(setting, -8) {
        ServerPrint("AMXX tuning int: %d", GetPcvarNum(setting))
    }
    if SetPcvarBool(setting, true) {
        ServerPrint("AMXX tuning bool string: %s", GetPcvarString(setting))
    }
    if SetPcvarFloat(setting, 2.5) {
        ServerPrint("AMXX tuning float: %f", GetPcvarFloat(setting))
    }
    if SetPcvarString(setting, "demo-mode") {
        ServerPrint("AMXX tuning text: %s", GetPcvarString(setting))
    }
}
`,
  },
  {
    id: 'generated-cvar-handles', title: 'Read one ConVar through a checked handle',
    description: 'Resolve a server setting once in the callback, then read the live value in three representations and read its flags.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    gravity := GetCvarPointer("sv_gravity")
    if !CvarHandleValid(gravity) {
        ServerPrint("AMXX gravity: missing")
        return
    }
    asInt := GetPcvarNum(gravity)
    asFloat := GetPcvarFloat(gravity)
    enabled := 0
    if GetPcvarBool(gravity) { enabled = 1 }
    flags := GetPcvarFlags(gravity)
    ServerPrint("AMXX gravity: %d %f %d %d", asInt, asFloat, enabled, flags)
    missing := GetCvarPointer("go_lab_never_registered_4f19")
    if !CvarHandleValid(missing) {
        ServerPrint("AMXX unknown ConVar: not found")
    }
}
`,
  },
  {
    id: 'generated-float32-selectors', title: 'Choose angle units and a rounding mode',
    description: 'Pass compile-time selectors for degrees, grades, and rounding toward zero versus down.',
    source: `package main
const degrees = 1
const grades = 2
const floor = 1
const towardZero = 3

func PluginInit() {}
func PluginCfg() {
    vertical := FloatSin(90.0, degrees)
    horizontal := FloatCos(200.0, grades)
    slope := FloatTan(45.0, degrees)
    down := FloatRound(-1.25, floor)
    truncated := FloatRound(-1.25, towardZero)
    ServerPrint("AMXX modes: %f %f %f %d %d", vertical, horizontal, slope, down, truncated)
}
`,
  },
  {
    id: 'generated-float32-math', title: 'Measure a 2D offset with AMXX float math',
    description: 'Measure a 3–4–5 offset, scale and compare it, and inspect how a negative fractional part is defined.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    var x float32 = -3.0
    var y float32 = 4.0
    xSquared := FloatMul(x, x)
    ySquared := FloatPower(y, 2.0)
    distance := FloatSqrt(FloatAdd(xSquared, ySquared))
    half := FloatDiv(distance, 2.0)
    magnitude := FloatAbs(x)
    fraction := FloatFract(-2.25)
    comparison := FloatCmp(half, magnitude)
    ServerPrint("AMXX offset: %f %f %f %f %d", distance, half, magnitude, fraction, comparison)
}
`,
  },
  {
    id: 'generated-player-roster', title: 'Read player slots into a fixed roster array',
    description: 'Read connected slots into a 32-cell local array and honor the length returned by AMX Mod X.',
    source: `package main

func PluginInit() {}

func ClientPutInServer(player int) {
    var players [32]int
    players[31] = -9
    var count int
    status := GetPlayers(&players, &count, "", "")
    ServerPrint("AMXX roster: %d %d %d %d %d", player, status, count, players[0], players[31])
}
`,
  },
  {
    id: 'generated-flag-and-version-text', title: 'Format an access mask and report AMXX version',
    description: 'Render access flags in canonical order, a signed integer as text, and the server’s AMXX version.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    // Letters a through z are the low 26 bits, regardless of input order.
    mask := ReadFlags("zca")
    flags := GetFlags(mask)
    empty := GetFlags(1 << 29)
    encoded := NumToString(-2147483648)
    version := GetAMXXVersion()
    ServerPrint("AMXX formatted text: %s %d %s %s", flags, len(empty), encoded, version)
}
`,
  },
  {
    id: 'map-rotation-preview', title: 'Preview a map rotation without changing maps',
    description: 'Read three server-configured slots, skip missing maps and the current map, and print the next choice.',
    source: `package main

const mapNameLimit = 63

// Select the first eligible slot after the current map, wrapping once.
func nextSlot(current int, first bool, second bool, third bool) int {
    ready := [3]bool{first, second, third}
    for step := 1; step <= len(ready); step++ {
        index := (current + step) % len(ready)
        if ready[index] {
            return index
        }
    }
    return -1
}

func PluginInit() {
    RegisterPlugin("Rotation Preview", "0.1", "HLDS.run")
}

func PluginCfg() {
    current := GetMapName()
    a := GetLocalInfo("go_lab_rotation_1")
    b := GetLocalInfo("go_lab_rotation_2")
    c := GetLocalInfo("go_lab_rotation_3")

    // A configured name at the buffer limit may have been truncated.
    var ready [3]bool
    active := -1
    if Equali(a, current, 0) {
        active = 0
    } else {
        ready[0] = len(a) > 0 && len(a) < mapNameLimit && IsMapValid(a)
    }
    if Equali(b, current, 0) {
        if active == -1 {
            active = 1
        }
    } else {
        ready[1] = len(b) > 0 && len(b) < mapNameLimit && IsMapValid(b)
    }
    if Equali(c, current, 0) {
        if active == -1 {
            active = 2
        }
    } else {
        ready[2] = len(c) > 0 && len(c) < mapNameLimit && IsMapValid(c)
    }
    switch nextSlot(active, ready[0], ready[1], ready[2]) {
    case 0:
        ServerPrint("Rotation: %s would go to %s", current, a)
    case 1:
        ServerPrint("Rotation: %s would go to %s", current, b)
    case 2:
        ServerPrint("Rotation: %s would go to %s", current, c)
    default:
        ServerPrint("Rotation: %s has no valid alternative", current)
    }
}
`,
  },
  {
    id: 'generated-player-network-stats', title: 'Read ping and loss into local variables',
    description: 'Pass two local int variables by address. Read them only when AMXX reports success.',
    source: `package main
func PluginInit() {}
func ClientPutInServer(player int) {
    var ping int
    var loss int
    if GetUserPing(player, &ping, &loss) {
        ServerPrint("Network stats: slot %d, ping %d ms, loss %d%%", player, ping, loss)
    }
}
`,
  },
  {
    id: 'generated-float32-cells', title: 'Read and pass AMXX float32 values',
    description: 'Use typed Go literals, read a fractional ConVar and call explicit Pawn float natives.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    var left float32 = -1.25
    var right float32 = FloatStr("2.5")
    var zero float32
    initial := left
    left = FloatAdd(left, 0x1.4p1)
    ServerPrint("AMXX float cells: %f %f %f %f %f", initial, left, FloatSub(initial, right), zero, GetCvarFloat("mp_roundtime"))
}
`,
  },
  {
    id: 'generated-capability-lookups', title: 'Find server messages and optional dependencies',
    description: 'Resolve a message after registration. A failed name lookup returns 0; do not use that sentinel for reverse lookup. Module and plugin indices can be 0.',
    source: `package main
func PluginInit() {}
func PluginCfg() {
    textMsg := GetUserMsgID("TextMsg")
    missing := GetUserMsgID("GoLabMissing")
    module := IsModuleLoaded("fakemeta")
    plugin := IsPluginLoaded("admin.amxx", true)
    invalidName := GetUserMsgName(-1)
    ServerPrint("AMXX lookups: %d %s %d %d %d %d", textMsg, GetUserMsgName(textMsg), missing, len(invalidName), module, plugin)
    // Metamod-R resolves the built-in svc_bad name at ID 0.
    ServerPrint("AMXX reverse zero: %s", GetUserMsgName(0))
    ServerPrint("AMXX missing dependencies: %d %d", IsModuleLoaded("missing_go_lab"), IsPluginLoaded("missing_go_lab", false))
}
`,
  },
  {
    id: 'generated-mixed-output', title: 'Read server and player text',
    description: 'Read a server setting and an info key; reassigning the key does not erase it before the native call.',
    source: `package main
func PluginInit() {
    setting := "sv_gravity"
    setting = GetCvarString(setting)
    absent := GetLocalInfo("go_lab_missing_probe_39")
    ServerPrint("AMXX text lookup: server %s %s %d %d", GetModName(), setting, len(setting), len(absent))
}
func ClientPutInServer(player int) {
    key := "name"
    key = GetUserInfo(player, key)
    ServerPrint("AMXX text lookup: player %d %s", player, key)
}
`,
  },
  {
    id: 'generated-string-forwards', title: 'Track authorization and player removal',
    description: 'Read borrowed callback text safely and trace per-map player lifecycle events without logging Steam IDs.',
    source: `package main
func PluginInit() {}
func ClientAuthorized(player int, authID string) {
    if authID == "BOT" {
        ServerPrint("AMXX callback text: bot %d %d", player, len(authID))
    } else {
        ServerPrint("AMXX callback text: authorized %d %d", player, len(authID))
    }
}
func ClientRemove(player int, dropped bool, reason string) {
    if dropped {
        ServerPrint("AMXX callback text: dropped %d %d", player, len(reason))
    } else {
        ServerPrint("AMXX callback text: removed %d %d", player, len(reason))
    }
}
`,
  },
  {
    id: 'string-helper-values', title: 'Pass and return strings from helpers',
    description: 'Build labels without mutating the caller’s string or overwriting an earlier result.',
    source: `package main
func badge(text string, loud bool) string {
    if loud {
        text += "!"
    }
    return text
}

func wrap(text string) string {
    return badge(text, true)
}

func PluginInit() {
    label := "π"
    first := badge(label, true)
    second := badge("lobby", false)
    ServerPrint("AMXX string helpers: %s %s %s %d", first, second, label, len(label))
    label = wrap(label)
    ServerPrint("AMXX string helpers: %s %s", badge(wrap("go"), true), label)
}
`,
  },
  {
    id: 'index-runtime-string-bytes', title: 'Read UTF-8 bytes from a string',
    description: 'Read byte values using constant and runtime indices without splitting characters incorrectly.',
    source: `package main
func PluginInit() {
    text := "π" + "!"
    i := len(text) - 2
    ServerPrint("AMXX string bytes: %d %d %d", int(text[0]), int(text[i]), int(text[2]))
}
`,
  },
  {
    id: 'concat-runtime-strings', title: 'Build a string at runtime',
    description: 'Append UTF-8 text with + and += without overwriting an operand.',
    source: `package main

func PluginInit() {
    label := "π"
    path := label + "42"
    path += "/" + label
    label += label + "!"
    ServerPrint("AMXX concat text: %s %d", path, len(path))
    ServerPrint("AMXX concat text: %s %d", label, len(label))
}
`,
  },
  {
    id: 'compare-local-strings', title: 'Compare local strings by byte order',
    description: 'Compare stored strings to literals, including prefixes, case and non-ASCII bytes.',
    source: `package main

func PluginInit() {
    label := "Queue"
    snapshot := label
    marker := "π"
    if snapshot == "Queue" && label != "queue" {
        ServerPrint("AMXX compare text: exact")
    }
    if label < "Queued" && marker > "z" {
        ServerPrint("AMXX compare text: ordered")
    }
}
`,
  },
  {
    id: 'local-runtime-strings', title: 'Save and copy runtime strings',
    description: 'Keep a copy of the map name and count the bytes of a UTF-8 string.',
    source: `package main

func PluginInit() {
    var status string
    ServerPrint("AMXX string: empty %d", len(status))
    status = GetMapName()
    snapshot := status
    status = "π!"
    ServerPrint("AMXX string: previous %s %d; current %s %d", snapshot, len(snapshot), status, len(status))
}
`,
  },
  {
    id: 'runtime-text-getters', title: 'Print the current map and player name',
    description: 'Read text from AMX Mod X into separate runtime buffers and pass those values to %s.',
    source: `package main

func PluginInit() {
    ServerPrint("AMXX live text: map %s", GetMapName())
}

func ClientPutInServer(player int) {
    ServerPrint("AMXX live text: %d %s %s", player, GetUserName(player), GetMapName())
}
`,
  },
  {
    id: 'fixed-repeat-task', title: 'Run a task a fixed number of times',
    description: 'Let AMX Mod X execute a task three times, with the same ID on each callback.',
    source: `package main

const pulseTask = 201
var pulses int

func PluginInit() {
    SetRepeatingTask(250, pulseTask, 3)
}

func TaskTick(id int) {
    if id == pulseTask {
        pulses++
        ServerPrint("AMXX repeat: %d %d", id, pulses)
    }
}
`,
  },
  {
    id: 'one-shot-task', title: 'Schedule and cancel one-shot tasks',
    description: 'Schedule named tasks at startup and let AMX Mod X pass the task ID back on the server.',
    source: `package main

const helloTask = 101
const cancelledTask = 102
const statusTask = 103

func PluginInit() {
    RegisterPlugin("Go Lab tasks", "1.0", "Go Lab")
    SetTask(200, helloTask)
    SetTask(350, cancelledTask)
    SetTask(500, statusTask)
}

func PluginCfg() {
    CancelTask(cancelledTask)
}

func TaskTick(taskId int) {
    ServerPrint("AMXX task: fired %d", taskId)
}
`,
  },
  {
    id: 'local-scratch-array', title: 'Reuse zeroed local scratch arrays',
    description: 'Allocate fixed int and bool arrays in a callback and start each loop iteration from zero.',
    source: `package main

const samples = 3

func PluginInit() {
    for sample := range samples {
        var counters [samples]int
        var valid [samples]bool
        if !valid[0] {
            ServerPrint("AMXX scratch: before %d %d", sample, counters[0])
        }
        counters[0] = 9
        counters[sample] = sample + 10
        valid[0] = true
        if valid[0] {
            ServerPrint("AMXX scratch: after %d %d", sample, counters[sample])
        }
    }
}
`,
  },
  {
    id: 'fixed-array-sizes', title: 'Size fixed arrays with len and cap',
    description: 'Scan a player-sized table without repeating its length. Constant string lengths count UTF-8 bytes.',
    source: `package main
const label = "HL π"
const slots = 3
var seen [slots]bool

func PluginInit() {
    var counts [len(seen)]int
    for i := range len(counts) {
        counts[i] = i + 1
        seen[i] = counts[i] == len(seen)
        if seen[i] {
            ServerPrint("AMXX sizes: %d %d %d %d", i, counts[i], cap(seen), len(label))
        }
    }
}
`,
  },
  {
    id: 'fixed-array-range', title: 'Range over an array snapshot',
    description: 'Read each original value even while updating the source array.',
    source: `package main
var weights [3]int

func PluginInit() {
    weights[0] = 4
    weights[1] = 6
    weights[2] = 9
    for i, original := range weights {
        weights[2] = 99
        if i == 1 { continue }
        ServerPrint("AMXX array range: %d %d %d", i, original, weights[i])
    }
}
`,
  },
  {
    id: 'fixed-array-literals', title: 'Initialize fixed arrays with literals',
    description: 'Seed a package lookup table, then build local arrays in the order written.',
    source: `package main
const slots = 4
var prices = [slots]int{1: 5, 9}
var sequence int

func step() int {
    sequence++
    return sequence * 10
}

func PluginInit() {
    offsets := [slots]int{2: step(), 0: step()}
    var enabled [2]bool = [2]bool{1: true}
    if enabled[1] && !enabled[0] {
        ServerPrint("AMXX literals: %d %d %d %d %d", prices[1], prices[2], offsets[0], offsets[2], offsets[3])
    }
}
`,
  },
  {
    id: 'fixed-array-values', title: 'Copy and compare fixed arrays',
    description: 'Keep independent array state and compare every element with one expression.',
    source: `package main
var defaults = [3]int{4, 6, 9}
var live [3]int

func PluginInit() {
    live = defaults
    snapshot := live
    if live == snapshot { ServerPrint("AMXX array values: same") }
    live[2] = 99
    if live != snapshot {
        ServerPrint("AMXX array values: %d %d", live[2], snapshot[2])
    }
    snapshot = snapshot
    live = snapshot
    if defaults == live { ServerPrint("AMXX array values: restored") }
}
`,
  },
  {
    id: 'standard-for-loops', title: 'Loop with a condition and a post statement',
    description: 'Try the three-part for syntax and observe that continue still runs the post statement.',
    source: `package main
func PluginInit() {
    sum := 0
    for i := 1; i <= 5; i++ {
        if i == 2 { continue }
        if i == 5 { break }
        sum += i
    }
    remaining := 3
    for remaining > 0 { remaining-- }
    rounds := 0
    for rounds < 64 { rounds++ }
    ServerPrint("AMXX for: %d %d %d", sum, remaining, rounds)
}
`,
  },
  {
    id: 'multi-name-short-declaration', title: 'Declare several local values',
    description: 'Declare two local values in one statement, then introduce a new local while updating an existing one.',
    source: `package main

var budget = 12

func PluginInit() {
    budget, queued := budget, 3
    budget, original := budget - queued, budget
    if queued > 0 {
        budget, delta := budget - 1, original - budget
        ServerPrint("AMXX short: %d %d", budget, delta)
    }
    ServerPrint("AMXX short: %d %d", budget, original)
}
`,
  },
  {
    id: 'inferred-fixed-array-lengths', title: 'Infer a fixed array length',
    description: 'Omit the numeric length in a literal and verify the largest index determines the array size.',
    source: `package main

var queue = [...]int{4: 9, 0: 3, 5}

func PluginInit() {
    enabled := [...]bool{2: true, false}
    if enabled[2] && !enabled[3] {
        ServerPrint("AMXX inferred: %d %d %d %d", len(queue), cap(enabled), queue[1], queue[3])
    }
}
`,
  },
  {
    id: 'parallel-scalar-assignment', title: 'Swap values without a temporary',
    description: 'Swap two task priorities, rotate a flag and observe left-to-right writes to a repeated target.',
    source: `package main

var activePriority = 4

func PluginInit() {
    nextPriority := 9
    enabled := true
    activePriority, nextPriority, enabled = nextPriority, activePriority, !enabled
    if !enabled {
        ServerPrint("AMXX parallel: %d %d", activePriority, nextPriority)
    }
    nextPriority, nextPriority = 12, 13
    ServerPrint("AMXX parallel: %d", nextPriority)
}
`,
  },
  {
    id: 'iota-constant-groups', title: 'Define task IDs and flags with iota',
    description: 'Number a task range and generate bit masks while skipping a reserved slot.',
    source: `package main
const (
    taskWelcome = 100 + iota
    _
    taskStatus
)

func PluginInit() {
    const (
        enabled int = 1 << iota
        staged
        quiet
    )
    ServerPrint("AMXX iota: %d %d %d %d %d", taskWelcome, taskStatus, enabled, staged, quiet)
}
`,
  },
  {
    id: 'integer-convar', title: 'Read an integer server setting',
    description: 'Register a named ConVar and read its live value instead of hard-coding it in the plugin.',
    source: `package main

const budget = "go_lab_budget"

func PluginInit() {
    RegisterPlugin("Go budget", "1.0", "Go Lab")
    CreateIntCvar(budget, 7)
}

func PluginCfg() {
    ServerPrint("AMXX convar: cfg %d", GetCvarNum(budget))
}

func ClientPutInServer(player int) {
    ServerPrint("AMXX convar: join %d %d", player, GetCvarNum(budget))
}
`,
  },
  {
    id: 'player-native-getters', title: 'Read connected slots and player count',
    description: 'Read live AMXX server state as Go bool and int expressions.',
    source: `package main

func PluginInit() {
    ServerPrint("AMXX getters: initial %d", GetPlayersNum())
}

func ClientPutInServer(player int) {
    if IsUserConnected(player) && !IsUserConnected(0) {
        count := GetPlayersNum()
        ServerPrint("AMXX getters: join %d %d", player, count)
    }
}
`,
  },
  {
    id: 'player-departure', title: 'Log player departures',
    description: 'Read the departing slot without sending a network message to a disconnected client.',
    source: `package main

func PluginInit() {
    RegisterPlugin("Departure log", "1.0", "Go Lab")
}

func ClientDisconnected(player int) {
    ServerPrint("AMXX departure: slot %d", player)
}
`,
  },
  {
    id: 'player-welcome', title: 'Player welcome',
    description: 'Export a join callback and send one chat message to the joining player only.',
    source: welcomeGo,
  },
  {
    id: 'player-help', title: 'Player help and join log',
    description: 'Use the actual player slot in a console log and send two help lines only to that player.',
    source: `package main

const serverName = "Workshop"

func PluginInit() {
    RegisterPlugin("Workshop Help", "1.1", "HLDS.run")
}

func ClientPutInServer(slot int) {
    ServerPrint("[%s] Player joined in slot %d", serverName, slot)
    ClientPrint(slot, "Welcome to %s! Your slot is %d.", serverName, slot)
    ClientPrint(slot, "Need help? Ask an admin in chat.")
}
`,
  },
];
