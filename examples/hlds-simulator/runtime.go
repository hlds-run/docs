//go:build js && wasm

// Browser demo snapshot from the standalone HLDS Simulator prototype (2026-12-05).
// The docs build this exact narrow demonstration until a standalone release
// is available. The integration does not make this file a general purpose VM.

package main

import (
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"slices"
	"strings"
	"syscall/js"
	"unicode/utf8"
)

// Snapshot of internal/sim/amxx.go.

// Limits apply on both the CLI and the browser boundary. This reader deliberately
// accepts only the stock AMXX 1.10.0.5490 formats used by the spike fixture.
const (
	MaxInputBytes = 2 << 20
	maxImageBytes = 4 << 20
	maxMemory     = 8 << 20
	maxSymbols    = 4096
)

var little = binary.LittleEndian

type program struct {
	code, data []byte
	publics    map[string]int
	metadata   Plugin
	natives    []string
}

func loadAMXX(file []byte) (*program, error) {
	const amxxHeader, entrySize = 7, 17
	if len(file) > MaxInputBytes {
		return nil, fmt.Errorf("AMXX input exceeds %d bytes", MaxInputBytes)
	}
	if len(file) < amxxHeader || string(file[:4]) != "XXMA" {
		return nil, fmt.Errorf("expected a stock AMXX container")
	}
	if little.Uint16(file[4:6]) != 0x0300 {
		return nil, fmt.Errorf("unsupported AMXX container version 0x%04x", little.Uint16(file[4:6]))
	}
	count := int(file[6])
	head := amxxHeader + count*entrySize
	if count == 0 || head > len(file) {
		return nil, fmt.Errorf("invalid AMXX section table")
	}
	var section []byte
	var imageSize, memSize uint64
	for pos := amxxHeader; pos < head; pos += entrySize {
		if file[pos] != 4 {
			continue
		}
		if section != nil {
			return nil, fmt.Errorf("ambiguous 32-bit AMXX sections")
		}
		diskSize := uint64(little.Uint32(file[pos+1:]))
		imageSize = uint64(little.Uint32(file[pos+5:]))
		memSize = uint64(little.Uint32(file[pos+9:]))
		offset := uint64(little.Uint32(file[pos+13:]))
		if offset < uint64(head) || offset+diskSize > uint64(len(file)) || diskSize == 0 ||
			imageSize == 0 || imageSize > maxImageBytes || memSize < imageSize || memSize > maxMemory {
			return nil, fmt.Errorf("invalid AMXX section bounds")
		}
		section = file[offset : offset+diskSize]
	}
	if section == nil {
		return nil, fmt.Errorf("no 32-bit AMXX section")
	}
	compressed := bytes.NewReader(section)
	zr, err := zlib.NewReader(compressed)
	if err != nil {
		return nil, fmt.Errorf("open AMXX zlib stream: %w", err)
	}
	raw, err := io.ReadAll(io.LimitReader(zr, int64(imageSize)+1))
	if closeErr := zr.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return nil, fmt.Errorf("read AMXX zlib stream: %w", err)
	}
	if uint64(len(raw)) != imageSize || compressed.Len() != 0 {
		return nil, fmt.Errorf("AMXX compressed/image size mismatch")
	}
	return loadAMX(raw, memSize)
}

func loadAMX(raw []byte, memSize uint64) (*program, error) {
	const headerSize, symbolSize = 56, 8
	if len(raw) < headerSize || little.Uint16(raw[4:6]) != 0xf1e0 {
		return nil, fmt.Errorf("not a 32-bit AMX image")
	}
	if raw[6] != 8 || raw[7] != 8 {
		return nil, fmt.Errorf("unsupported AMX file/VM version %d/%d", raw[6], raw[7])
	}
	flags := little.Uint16(raw[8:10])
	if flags&^uint16(0x10) != 0 || little.Uint16(raw[10:12]) != symbolSize {
		return nil, fmt.Errorf("unsupported AMX flags or symbol record size")
	}
	at := func(n int) uint64 { return uint64(little.Uint32(raw[n:])) }
	size := at(0)
	cod, dat, hea, stp := at(12), at(16), at(20), at(24)
	publics, natives, libraries, pubvars, tags, names := at(32), at(36), at(40), at(44), at(48), at(52)
	if !(headerSize <= publics && publics <= natives && natives <= libraries &&
		libraries <= pubvars && pubvars <= tags && tags <= names && names+2 <= cod &&
		cod < dat && dat <= hea && hea == size && size == uint64(len(raw)) &&
		hea < stp && stp == memSize && stp <= maxMemory) ||
		cod%4 != 0 || dat%4 != 0 || hea%4 != 0 || stp%4 != 0 {
		return nil, fmt.Errorf("invalid AMX image sections")
	}
	if (natives-publics)%symbolSize != 0 || (libraries-natives)%symbolSize != 0 ||
		(tags-pubvars)%symbolSize != 0 || (tags-pubvars)/symbolSize > maxSymbols ||
		(natives-publics)/symbolSize > maxSymbols || (libraries-natives)/symbolSize > maxSymbols {
		return nil, fmt.Errorf("invalid AMX symbol tables")
	}
	readName := func(addr uint64) (string, error) {
		if addr < names+2 || addr >= cod {
			return "", fmt.Errorf("AMX symbol offset outside name table")
		}
		end := min(cod, addr+65)
		name := raw[addr:end]
		n := bytes.IndexByte(name, 0)
		if n <= 0 {
			return "", fmt.Errorf("invalid AMX symbol name")
		}
		return string(name[:n]), nil
	}
	p := &program{
		code:    raw[cod:dat],
		data:    raw[dat:hea],
		publics: make(map[string]int),
	}
	for pos := publics; pos < libraries; pos += symbolSize {
		addr := at(int(pos))
		name, err := readName(at(int(pos + 4)))
		if err != nil {
			return nil, err
		}
		if pos >= natives {
			if addr != 0 {
				return nil, fmt.Errorf("unexpected address in native %q", name)
			}
			p.natives = append(p.natives, name)
			continue
		}
		if addr >= dat-cod || addr%4 != 0 {
			return nil, fmt.Errorf("invalid AMX public address in %q", name)
		}
		if _, exists := p.publics[name]; exists {
			return nil, fmt.Errorf("duplicate AMX public %q", name)
		}
		p.publics[name] = int(addr)
	}
	// AMX Mod X 1.10 reads these string exports before plugin_init. Other
	// public variables do not participate in this simulator's metadata.
	fields := map[string]*string{
		"PluginName": &p.metadata.Name, "PluginVersion": &p.metadata.Version,
		"PluginAuthor": &p.metadata.Author, "PluginURL": &p.metadata.URL,
		"PluginDescription": &p.metadata.Description,
	}
	for pos := pubvars; pos < tags; pos += symbolSize {
		name, err := readName(at(int(pos + 4)))
		if err != nil {
			return nil, err
		}
		field, known := fields[name]
		if !known {
			continue
		}
		str, err := p.readString(int32(at(int(pos))))
		if err != nil {
			return nil, fmt.Errorf("%s: %w", name, err)
		}
		*field = str
	}
	return p, nil
}

// Snapshot of internal/sim/vm.go.

// Numeric opcodes match AMX Mod X 1.10.0.5490's amx.cpp. These are the
// instructions emitted by the original fixture; this is not a full Pawn VM.
const (
	opLoadSPri = 3
	opConstPri = 11
	opPushPri  = 36
	opPushC    = 39
	opPushS    = 41
	opStack   = 44
	opProc    = 46
	opRetn    = 48
	opJump     = 51
	opJzer     = 53
	opJnz      = 54
	opNot      = 84
	opZeroPri  = 89
	opEqCPri   = 105
	opSysreqC = 123

	maxInstructions = 20000
	maxStackCells   = 128
	maxStringBytes  = 1024
)

func (s *Session) call(public string, hostArgs ...int32) (int32, error) {
	p := s.program
	pc, ok := p.publics[public]
	if !ok {
		return 0, fmt.Errorf("AMX public %q was not found", public)
	}
	var pri int32
	var frame bool
	// Model the stack as cells appended from high to low virtual addresses.
	// Host call frame at high addresses: pushed arguments (right to left),
	// the byte count, a zero host return address, then PROC saves FRM.
	stack := make([]int32, 0, maxStackCells)
	for i := len(hostArgs) - 1; i >= 0; i-- {
		stack = append(stack, hostArgs[i])
	}
	stack = append(stack, int32(len(hostArgs)*4), 0)
	frameFloor := len(stack) + 1
	frameRead := func(offset int32) (int32, error) {
		index := frameFloor - 1 - int(offset/4)
		if offset < 12 || offset%4 != 0 || index < 0 || index >= len(hostArgs) {
			return 0, fmt.Errorf("%s: unsupported or invalid argument frame offset %d", public, offset)
		}
		return stack[index], nil
	}
	read := func() (int32, error) {
		if pc < 0 || pc > len(p.code)-4 || pc%4 != 0 {
			return 0, fmt.Errorf("instruction outside AMX code at %d", pc)
		}
		v := little.Uint32(p.code[pc:])
		pc += 4
		return int32(v), nil
	}

	for step := 0; step < maxInstructions; step++ {
		at := pc
		op, err := read()
		if err != nil {
			return 0, err
		}
		if !frame && op != opProc {
			return 0, fmt.Errorf("%s: expected PROC at %d", public, at)
		}
		switch op {
		case opProc:
			if frame {
				return 0, fmt.Errorf("%s: nested PROC is unsupported", public)
			}
			frame = true
			stack = append(stack, 0) // saved frame
		case opPushC, opPushS, opPushPri:
			value := pri
			if op != opPushPri {
				value, err = read()
				if err != nil {
					return 0, err
				}
			}
			if op == opPushS {
				value, err = frameRead(value)
				if err != nil {
					return 0, err
				}
			}
			if len(stack) >= maxStackCells {
				return 0, fmt.Errorf("%s: stack limit", public)
			}
			stack = append(stack, value)
		case opLoadSPri, opConstPri, opEqCPri:
			value, err := read()
			if err != nil {
				return 0, err
			}
			switch op {
			case opLoadSPri:
				pri, err = frameRead(value)
				if err != nil {
					return 0, err
				}
			case opConstPri:
				pri = value
			case opEqCPri:
				if pri == value {
					pri = 1
				} else {
					pri = 0
				}
			}
		case opNot:
			if pri == 0 {
				pri = 1
			} else {
				pri = 0
			}
		case opStack:
			bytes, err := read()
			if err != nil {
				return 0, err
			}
			if bytes < 0 || bytes%4 != 0 || int(bytes/4) > len(stack)-frameFloor {
				return 0, fmt.Errorf("%s: unsupported or invalid STACK adjustment", public)
			}
			stack = stack[:len(stack)-int(bytes/4)]
		case opZeroPri:
			pri = 0
		case opJump, opJzer, opJnz:
			target, err := read()
			if err != nil {
				return 0, err
			}
			if op == opJump || (op == opJzer && pri == 0) || (op == opJnz && pri != 0) {
				pc = int(target)
			}
		case opSysreqC:
			index, err := read()
			if err != nil {
				return 0, err
			}
			if index < 0 || int(index) >= len(p.natives) || len(stack) <= frameFloor {
				return 0, fmt.Errorf("%s: invalid native call at %d", public, at)
			}
			bytes := stack[len(stack)-1]
			if bytes < 0 || bytes%4 != 0 || int(bytes/4) > len(stack)-frameFloor-1 {
				return 0, fmt.Errorf("%s: invalid native argument size at %d", public, at)
			}
			args := make([]int32, int(bytes/4))
			for j := range args {
				args[j] = stack[len(stack)-2-j]
			}
			pri, err = s.native(p.natives[index], args)
			if err != nil {
				return 0, fmt.Errorf("%s at code byte %d: %w", public, at, err)
			}
		case opRetn:
			if len(stack) != frameFloor {
				return 0, fmt.Errorf("%s: unbalanced stack on return", public)
			}
			return pri, nil
		default:
			return 0, fmt.Errorf("%s: unsupported AMX opcode %d at code byte %d", public, op, at)
		}
	}
	return 0, fmt.Errorf("%s: instruction budget exhausted", public)
}

func (p *program) readString(address int32) (string, error) {
	i := int(address)
	if i < 0 || i%4 != 0 || i > len(p.data)-4 {
		return "", fmt.Errorf("invalid AMX string address %d", address)
	}
	b := make([]byte, 0, 32)
	for ; i <= len(p.data)-4 && len(b) <= maxStringBytes; i += 4 {
		c := little.Uint32(p.data[i:])
		switch {
		case c == 0:
			return string(b), nil
		case len(b) == maxStringBytes:
			return "", fmt.Errorf("overlong AMX string")
		case c > 255:
			return "", fmt.Errorf("packed/non-byte AMX strings are unsupported")
		default:
			b = append(b, byte(c))
		}
	}
	return "", fmt.Errorf("unterminated or overlong AMX string")
}

// Snapshot of internal/sim/session.go.

const (
	maxTasks  = 64
	maxEvents = 256
	maxTimeMS = 60 * 60 * 1000
	maxSteps  = 128
	minTaskMS = 100
	maxTaskMS = 60000

	// Fixed CS 1.6 test roster. These are not real clients or bots.
	maxClientSlots         = 32
	firstSyntheticClient  = 1
	lastSyntheticClient   = 2
	firstSyntheticUserID  = 1000
	printConsole          = 2
	printChat             = 3
	printCenter           = 4
	clientConsoleTextBytes = 125
)

type Plugin struct {
	Name    string `json:"name"`
	Version string `json:"version"`
	Author  string `json:"author"`
	URL string `json:"url,omitempty"`
	Description string `json:"description,omitempty"`
}

type Event struct {
	TimeMS      int64  `json:"timeMs"`
	Kind        string `json:"kind"`
	Value       string `json:"value"`
	DueMS       int64  `json:"dueMs,omitempty"`
	TaskID      *int32 `json:"taskId,omitempty"`
	IntervalMS  int64  `json:"intervalMs,omitempty"`
	ClientID    int32  `json:"clientId,omitempty"`
	UserID      int32  `json:"userId,omitempty"`
	Destination string `json:"destination,omitempty"`
}

type PendingTask struct {
	ID        int32  `json:"id"`
	Callback  string `json:"callback"`
	DueMS     int64  `json:"dueMs"`
	Repeat    string `json:"repeat"`
	Remaining *int32 `json:"remaining,omitempty"`
}

type Snapshot struct {
	TimeMS int64          `json:"timeMs"`
	Plugin Plugin         `json:"plugin"`
	Events []Event        `json:"events"`
	// Keep legacy one-shot snapshots unchanged. An extended run always includes
	// queue, including [] when no task is left.
	Queue  *[]PendingTask `json:"queue,omitempty"`
	Server  *ServerState  `json:"server,omitempty"`
	Players *[]SyntheticPlayer `json:"players,omitempty"`
}

type task struct {
	due       int64
	interval  int64
	callback  string
	id        int32
	repeat    string
	remaining int32
	free      bool
	running   bool
}

type Session struct {
	program  *program
	plugin   Plugin
	events   []Event
	tasks    []*task
	now      int64
	failed   error
	extended bool
	clients  *[maxClientSlots+1]int32 // nil preserves the fixed roster of the original print demo
	disconnecting int32
}

func New(file []byte) (*Session, error) {
	p, err := loadAMXX(file)
	if err != nil {
		return nil, err
	}
	s := &Session{program: p}
	if err := s.readPluginMetadata(); err != nil {
		return nil, err
	}
	if _, err := s.call("plugin_init"); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Session) readPluginMetadata() error {
	s.plugin = s.program.metadata
	if s.plugin.Name != "" {
		return s.record("plugin:register", s.plugin.Name, 0)
	}
	return nil
}

func (s *Session) Snapshot() Snapshot {
	result := Snapshot{TimeMS: s.now, Plugin: s.plugin, Events: slices.Clone(s.events)}
	if s.extended {
		queue := make([]PendingTask, 0)
		for _, t := range s.tasks {
			if t.free {
				continue
			}
			item := PendingTask{ID: t.id, Callback: t.callback, DueMS: t.due, Repeat: t.repeat}
			if t.repeat == "finite" {
				remaining := t.remaining
				item.Remaining = &remaining
			}
			queue = append(queue, item)
		}
		slices.SortStableFunc(queue, func(a, b PendingTask) int {
			if a.DueMS < b.DueMS {
				return -1
			}
			if a.DueMS > b.DueMS {
				return 1
			}
			return 0
		})
		result.Queue = &queue
	}
	return result
}

// Advance visits each virtual deadline up to the target, independent of how
// the caller groups steps. Equal deadlines use scheduler slot order; like AMXX,
// new tasks can reuse idle slots. This is not the engine's frame clock.
func (s *Session) Advance(deltaMS int64) error {
	if s.failed != nil {
		return s.failed
	}
	if deltaMS < 0 || deltaMS > maxTimeMS-s.now {
		return fmt.Errorf("advance duration must be between zero and the remaining simulation limit")
	}
	target := s.now + deltaMS
	for {
		var next *task
		for _, t := range s.tasks {
			if !t.free && t.due <= target && (next == nil || t.due < next.due) {
				next = t
			}
		}
		if next == nil {
			s.now = target
			return nil
		}
		s.now = next.due
		if next.repeat == "finite" && next.remaining == 0 {
			// In stock AMXX the slot exists until its first deadline, but
			// a finite loop with zero repeats never calls its callback.
			next.free = true
			continue
		}
		if err := s.recordTask("task:run", next, 0); err != nil {
			s.failed = err
			return err
		}
		next.running = true
		_, err := s.call(next.callback, next.id)
		next.running = false
		if err != nil {
			s.failed = err
			return err
		}
		if next.free {
			continue // A callback can remove itself or other tasks with its ID.
		}
		switch next.repeat {
		case "once":
			next.free = true
		case "finite":
			next.remaining--
			if next.remaining == 0 {
				next.free = true
			}
		}
		if !next.free {
			next.due += next.interval
			if next.due > maxTimeMS {
				next.free = true
			}
		}
	}
}

// Run uses explicit virtual time steps. Browser and CLI share this entry point.
func Run(file []byte, steps []int64) (Snapshot, error) {
	if len(steps) > maxSteps {
		return Snapshot{}, fmt.Errorf("too many simulation steps (maximum %d)", maxSteps)
	}
	s, err := New(file)
	if err != nil {
		return Snapshot{}, err
	}
	for _, step := range steps {
		if err := s.Advance(step); err != nil {
			return Snapshot{}, err
		}
	}
	return s.Snapshot(), nil
}

func (s *Session) record(kind, value string, due int64) error {
	if len(s.events) >= maxEvents {
		return fmt.Errorf("simulation trace budget exhausted")
	}
	s.events = append(s.events, Event{TimeMS: s.now, Kind: kind, Value: value, DueMS: due})
	return nil
}

func (s *Session) recordTask(kind string, t *task, due int64) error {
	if err := s.record(kind, t.callback, due); err != nil {
		return err
	}
	if t.id != 0 || t.repeat != "once" || kind == "task:cancel" || kind == "task:change" {
		id := t.id
		s.events[len(s.events)-1].TaskID = &id
	}
	return nil
}

func (s *Session) schedule(t *task) error {
	for i, slot := range s.tasks {
		if slot.free && !slot.running {
			s.tasks[i] = t
			return s.recordTask("task:schedule", t, t.due)
		}
	}
	if len(s.tasks) >= maxTasks {
		return fmt.Errorf("set_task: queue limit reached")
	}
	s.tasks = append(s.tasks, t)
	return s.recordTask("task:schedule", t, t.due)
}

// changeTask follows the stock task manager: queued tasks restart from
// the current time, while an active callback keeps its current deadline and
// consumes the new interval only once when it returns.
func (s *Session) changeTask(id int32, interval int64) (int32, error) {
	s.extended = true
	var matched int32
	for _, t := range s.tasks {
		if t.free || t.id != id {
			continue
		}
		// Avoid mutating any task when the full atomic change would fail.
		hasNext := !t.running || t.repeat == "infinite" || (t.repeat == "finite" && t.remaining > 1)
		if hasNext && s.now+interval > maxTimeMS {
			return 0, fmt.Errorf("change_task: deadline exceeds the simulation limit")
		}
		matched++
	}
	if len(s.events)+int(matched) > maxEvents {
		return 0, fmt.Errorf("simulation trace budget exhausted")
	}
	for _, t := range s.tasks {
		if t.free || t.id != id {
			continue
		}
		t.interval = interval
		var due int64
		if !t.running {
			t.due = s.now + interval
			due = t.due
		} else if t.repeat == "infinite" || (t.repeat == "finite" && t.remaining > 1) {
			due = t.due + interval
		}
		if err := s.recordTask("task:change", t, due); err != nil {
			return 0, err
		}
		s.events[len(s.events)-1].IntervalMS = interval
	}
	return matched, nil
}

func (s *Session) isClientInGame(slot int32) bool {
	if slot < 1 || slot > maxClientSlots {
		return false
	}
	if s.clients != nil {
		return s.clients[slot] != 0
	}
	return slot >= firstSyntheticClient && slot <= lastSyntheticClient
}

// userID is the model's connection identity, not an engine or Steam ID.
// A lifecycle slot can be reused with a new connection identity.
func (s *Session) userID(slot int32) int32 {
	if slot < 1 || slot > maxClientSlots {
		return 0
	}
	if !s.isClientInGame(slot) {
		return -1
	}
	if s.clients != nil {
		return s.clients[slot]
	}
	return firstSyntheticUserID + slot - firstSyntheticClient
}

// clientPrint models the literal-message path for official Counter-Strike 1.6.
// The trace records intended deliveries without adding wire-protocol padding.
func (s *Session) clientPrint(args []int32) (int32, error) {
	if len(args) != 3 {
		return 0, fmt.Errorf("client_print: this simulator supports exactly three arguments and a literal message")
	}
	index := args[0]
	if index < 0 || index > maxClientSlots {
		return 0, fmt.Errorf("client_print: invalid player id %d", index)
	}
	destination := ""
	switch args[1] {
	case printConsole:
		destination = "console"
	case printChat:
		destination = "chat"
	case printCenter:
		destination = "center"
	default:
		return 0, fmt.Errorf("client_print: use print_console, print_chat or print_center")
	}
	recipients := make([]int32, 0)
	if index != 0 {
		if s.isClientInGame(index) && index != s.disconnecting {
			recipients = append(recipients, index)
		}
	} else {
		for slot := int32(1); slot <= maxClientSlots; slot++ {
			if s.isClientInGame(slot) && slot != s.disconnecting {
				recipients = append(recipients, slot)
			}
		}
	}
	if len(recipients) == 0 {
		return 0, nil
	}
	msg, err := s.program.readString(args[2])
	if err != nil {
		return 0, fmt.Errorf("client_print: %w", err)
	}
	if !utf8.ValidString(msg) || strings.Contains(msg, "%") {
		return 0, fmt.Errorf("client_print: expected valid UTF-8 literal text without format directives")
	}
	newlines := 1
	switch args[1] {
	case printConsole:
		newlines = 2
		if len(msg) > clientConsoleTextBytes {
			msg = msg[:clientConsoleTextBytes]
			for !utf8.ValidString(msg) {
				msg = msg[:len(msg)-1]
			}
		}
	case printCenter:
		// AMX Mod X translates LF to CR for Counter-Strike center text.
		msg = strings.ReplaceAll(msg, "\n", "\r")
	}
	if len(s.events)+len(recipients) > maxEvents {
		return 0, fmt.Errorf("simulation trace budget exhausted")
	}
	for _, recipient := range recipients {
		if err := s.record("client:print", msg, 0); err != nil {
			return 0, err
		}
		event := &s.events[len(s.events)-1]
		event.ClientID = recipient
		event.Destination = destination
		if s.clients != nil {
			event.UserID = s.userID(recipient)
		}
	}
	// The stock native returns the last delivered message's byte length,
	// including trailing newlines, not the number of recipients.
	return int32(len(msg) + newlines), nil
}

func (s *Session) native(name string, args []int32) (int32, error) {
	switch name {
	case "register_plugin":
		if len(args) != 5 {
			return 0, fmt.Errorf("register_plugin: expected five AMXX 1.10 ABI arguments")
		}
		fields := make([]string, 3)
		for i := range fields {
			value, err := s.program.readString(args[i])
			if err != nil {
				return 0, fmt.Errorf("register_plugin: %w", err)
			}
			fields[i] = value
		}
		s.plugin = Plugin{Name: fields[0], Version: fields[1], Author: fields[2]}
		return 0, s.record("plugin:register", fields[0], 0)
	case "server_print":
		if len(args) != 1 {
			return 0, fmt.Errorf("server_print: this simulator supports only a literal string")
		}
		msg, err := s.program.readString(args[0])
		if err != nil {
			return 0, fmt.Errorf("server_print: %w", err)
		}
		if strings.Contains(msg, "%") {
			return 0, fmt.Errorf("server_print: format strings are unsupported")
		}
		if err := s.record("console", msg, 0); err != nil {
			return 0, err
		}
		return int32(len(msg)), nil
	case "client_print":
		return s.clientPrint(args)
	case "is_user_connected", "get_user_userid":
		if len(args) != 1 {
			return 0, fmt.Errorf("%s: expected exactly one player slot", name)
		}
		if name == "get_user_userid" {
			return s.userID(args[0]), nil
		}
		if s.isClientInGame(args[0]) {
			return 1, nil
		}
		return 0, nil
	case "get_playersnum":
		if len(args) != 1 {
			return 0, fmt.Errorf("get_playersnum: expected the AMXX connection flag")
		}
		// The scenario's Join action makes a player ingame immediately.
		// Both values of the flag count the same roster.
		var count int32
		for slot := int32(1); slot <= maxClientSlots; slot++ {
			if s.isClientInGame(slot) {
				count++
			}
		}
		return count, nil
	case "set_task":
		if len(args) != 7 || args[4] != 0 {
			return 0, fmt.Errorf("set_task: expected seven AMXX arguments and no callback data")
		}
		flags, err := s.program.readString(args[5])
		if err != nil {
			return 0, fmt.Errorf("set_task flags: %w", err)
		}
		for _, flag := range flags {
			if flag != 'a' && flag != 'b' {
				return 0, fmt.Errorf("set_task: only timer flags a and b are supported")
			}
		}
		callback, err := s.program.readString(args[1])
		if err != nil {
			return 0, fmt.Errorf("set_task: %w", err)
		}
		if _, ok := s.program.publics[callback]; !ok {
			return 0, fmt.Errorf("set_task: unknown public %q", callback)
		}
		delay := float64(math.Float32frombits(uint32(args[0]))) * 1000
		if math.IsNaN(delay) || math.IsInf(delay, 0) || delay > maxTaskMS {
			return 0, fmt.Errorf("set_task: expected finite interval no longer than 60 seconds")
		}
		interval := int64(math.Round(max(delay, minTaskMS)))
		if s.now+interval > maxTimeMS {
			return 0, fmt.Errorf("set_task: deadline exceeds the simulation limit")
		}
		t := &task{due: s.now + interval, interval: interval, callback: callback, id: args[2], repeat: "once"}
		switch {
		case strings.Contains(flags, "b") || (strings.Contains(flags, "a") && args[6] == -1):
			t.repeat = "infinite"
		case strings.Contains(flags, "a"):
			t.repeat = "finite"
			t.remaining = args[6]
			if t.remaining < 0 {
				// Stock AMXX invokes once for values lower than the -1 sentinel.
				t.remaining = 1
			}
		}
		s.extended = s.extended || t.id != 0 || t.repeat != "once"
		return 1, s.schedule(t)
	case "change_task":
		if len(args) != 3 || args[2] != 0 {
			return 0, fmt.Errorf("change_task: expected three AMXX arguments and outside=0")
		}
		// Unlike set_task, the stock native does not clamp its interval to
		// 100 ms. This virtual clock requires a positive whole ms step.
		delay := float64(math.Float32frombits(uint32(args[1]))) * 1000
		if math.IsNaN(delay) || math.IsInf(delay, 0) || delay < 1 || delay > maxTaskMS {
			return 0, fmt.Errorf("change_task: expected finite interval from 1 ms to 60 seconds")
		}
		return s.changeTask(args[0], int64(math.Round(delay)))
	case "remove_task", "task_exists":
		if len(args) != 2 || args[1] != 0 {
			return 0, fmt.Errorf("%s: only the current plugin is supported (outside must be 0)", name)
		}
		s.extended = true
		var removed int32
		for _, t := range s.tasks {
			if t.free || t.id != args[0] {
				continue
			}
			if name == "task_exists" {
				return 1, nil
			}
			t.free = true
			if err := s.recordTask("task:cancel", t, t.due); err != nil {
				return 0, err
			}
			removed++
		}
		return removed, nil
	default:
		return 0, fmt.Errorf("unsupported AMXX native %q", name)
	}
}

// ServerState is an explicit in-browser scenario, not an HLDS server instance.
type SyntheticPlayer struct {
	Slot   int32 `json:"slot"`
	UserID int32 `json:"userId"`
}

type ServerState struct {
	Status    string  `json:"status"`
	Map       string  `json:"map"`
	MapTimeMS int64   `json:"mapTimeMs"`
	Clients   []int32 `json:"clients"`
}

type LifecycleAction struct {
	Kind string `json:"kind"`
	Map  string `json:"map,omitempty"`
	Slot int32  `json:"slot,omitempty"`
	MS   int64  `json:"ms,omitempty"`
}

type lifecycleSession struct {
	core       *Session
	program    *program // The VM only reads CODE and DATA in this subset.
	status     string
	mapName    string
	mapStarted int64
	emptyReason int32
	nextUserID  int32
}

func RunLifecycle(file []byte, actions []LifecycleAction) (Snapshot, error) {
	if len(actions) > maxSteps {
		return Snapshot{}, fmt.Errorf("too many lifecycle actions (maximum %d)", maxSteps)
	}
	p, err := loadAMXX(file)
	if err != nil {
		return Snapshot{}, err
	}
	// A voluntary leave uses the pinned AMXX empty reason and maxlen=0.
	// Add a real read-only NUL cell instead of pointing at arbitrary Pawn DATA.
	emptyReason := int32(len(p.data))
	p.data = append(p.data, 0, 0, 0, 0)
	l := lifecycleSession{
		core: &Session{program: p, extended: true, clients: new([maxClientSlots+1]int32), events: make([]Event, 0)},
		program: p,
		status:  "stopped",
		emptyReason: emptyReason,
		nextUserID:  firstSyntheticUserID,
	}
	for i, action := range actions {
		if err := l.apply(action); err != nil {
			return Snapshot{}, fmt.Errorf("lifecycle action %d (%s): %w", i+1, action.Kind, err)
		}
	}
	result := l.core.Snapshot()
	result.Server = &ServerState{Status: l.status, Map: l.mapName, Clients: make([]int32, 0)}
	if l.status != "stopped" {
		result.Server.MapTimeMS = l.core.now - l.mapStarted
	}
	players := make([]SyntheticPlayer, 0)
	for slot := int32(1); slot <= maxClientSlots; slot++ {
		if l.core.isClientInGame(slot) {
			result.Server.Clients = append(result.Server.Clients, slot)
			players = append(players, SyntheticPlayer{Slot: slot, UserID: l.core.userID(slot)})
		}
	}
	result.Players = &players
	return result, nil
}

func validMapName(name string) bool {
	if len(name) < 1 || len(name) > 31 {
		return false
	}
	for _, c := range name {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '-') {
			return false
		}
	}
	return true
}

func (l *lifecycleSession) record(kind, value string, slot int32) error {
	if err := l.core.record(kind, value, 0); err != nil {
		return err
	}
	event := &l.core.events[len(l.core.events)-1]
	event.ClientID = slot
	if slot != 0 {
		event.UserID = l.core.userID(slot)
	}
	return nil
}

func (l *lifecycleSession) runForward(name string, slot int32, args ...int32) error {
	_, exists := l.program.publics[name]
	if !exists {
		if name == "plugin_init" {
			return fmt.Errorf("plugin_init public is required")
		}
		return nil
	}
	if err := l.record("plugin:forward", name, slot); err != nil {
		return err
	}
	_, err := l.core.call(name, args...)
	return err
}

func (l *lifecycleSession) openMap(name, event string) error {
	old := l.core
	l.core = &Session{
		program: l.program, now: old.now, events: old.events, extended: true,
		clients: new([maxClientSlots+1]int32),
	}
	l.mapName, l.mapStarted, l.status = name, old.now, "running"
	if err := l.record(event, name, 0); err != nil {
		return err
	}
	if err := l.core.readPluginMetadata(); err != nil {
		return err
	}
	return l.runForward("plugin_init", 0)
}

func (l *lifecycleSession) leave(slot int32) error {
	if err := l.record("player:leave", "synthetic player", slot); err != nil {
		return err
	}
	// In the pinned engine both forwards run before the entity is released,
	// but messages no longer reach the departing player.
	l.core.disconnecting = slot
	if err := l.runForward("client_disconnect", slot, slot); err != nil {
		return err
	}
	if err := l.runForward("client_disconnected", slot, slot, 0, l.emptyReason, 0); err != nil {
		return err
	}
	l.core.disconnecting = 0
	l.core.clients[slot] = 0
	return nil
}

func (l *lifecycleSession) closeMap() error {
	for slot := int32(1); slot <= maxClientSlots; slot++ {
		if l.core.isClientInGame(slot) {
			if err := l.leave(slot); err != nil {
				return err
			}
		}
	}
	if err := l.runForward("plugin_end", 0); err != nil {
		return err
	}
	l.core.tasks = nil
	return nil
}

func (l *lifecycleSession) apply(action LifecycleAction) error {
	if action.Kind != "advance" && action.MS != 0 ||
		action.Kind != "join" && action.Kind != "leave" && action.Slot != 0 ||
		action.Kind != "start" && action.Kind != "map" && action.Map != "" {
		return fmt.Errorf("unexpected fields for action")
	}
	switch action.Kind {
	case "start":
		if l.status != "stopped" || !validMapName(action.Map) {
			return fmt.Errorf("start requires a stopped server and a simple map name")
		}
		return l.openMap(action.Map, "server:start")
	case "pause":
		if l.status != "running" {
			return fmt.Errorf("pause requires a running server")
		}
		l.status = "paused"
		return l.record("server:pause", l.mapName, 0)
	case "resume":
		if l.status != "paused" {
			return fmt.Errorf("resume requires a paused server")
		}
		l.status = "running"
		return l.record("server:resume", l.mapName, 0)
	case "advance":
		if l.status == "stopped" || action.MS < 0 || action.MS > maxTimeMS-l.core.now {
			return fmt.Errorf("invalid virtual clock advance")
		}
		if l.status == "paused" {
			return nil // No timer callbacks or time movement during a pause.
		}
		return l.core.Advance(action.MS)
	case "join", "leave":
		if l.status != "running" || action.Slot < 1 || action.Slot > maxClientSlots {
			return fmt.Errorf("player action requires a running server and a slot from 1 to 32")
		}
		occupied := l.core.isClientInGame(action.Slot)
		if action.Kind == "leave" {
			if !occupied {
				return fmt.Errorf("player slot %d is already empty", action.Slot)
			}
			return l.leave(action.Slot)
		}
		if occupied {
			return fmt.Errorf("player slot %d is already occupied", action.Slot)
		}
		l.core.clients[action.Slot] = l.nextUserID
		l.nextUserID++
		if err := l.record("player:join", "synthetic player", action.Slot); err != nil {
			return err
		}
		return l.runForward("client_putinserver", action.Slot, action.Slot)
	case "map":
		if l.status != "running" || !validMapName(action.Map) {
			return fmt.Errorf("map change requires a running server and a simple map name")
		}
		if err := l.closeMap(); err != nil {
			return err
		}
		return l.openMap(action.Map, "server:map")
	case "stop":
		if l.status == "stopped" {
			return fmt.Errorf("server is already stopped")
		}
		if err := l.closeMap(); err != nil {
			return err
		}
		oldMap := l.mapName
		l.status, l.mapName = "stopped", ""
		return l.record("server:stop", oldMap, 0)
	default:
		return fmt.Errorf("unknown lifecycle action")
	}
}

// Snapshot of cmd/wasm/main.go.

type result struct {
	Trace *Snapshot `json:"trace,omitempty"`
	Error string    `json:"error,omitempty"`
}

func invoke(_ js.Value, args []js.Value) any {
	r := func() result {
		if len(args) != 2 || !args[0].InstanceOf(js.Global().Get("Uint8Array")) || args[1].Type() != js.TypeString {
			return result{Error: "expected a Uint8Array and JSON time steps"}
		}
		size := args[0].Get("byteLength").Float()
		if size > MaxInputBytes {
			return result{Error: fmt.Sprintf("AMXX input exceeds %d bytes", MaxInputBytes)}
		}
		stepsJSON := strings.TrimSpace(args[1].String())
		if len(stepsJSON) > 2048 {
			return result{Error: "time-step input too large"}
		}
		var steps []int64
		if !strings.HasPrefix(stepsJSON, "[") || json.Unmarshal([]byte(stepsJSON), &steps) != nil {
			return result{Error: "expected an array of integer time steps"}
		}
		file := make([]byte, int(size))
		js.CopyBytesToGo(file, args[0])
		snapshot, err := Run(file, steps)
		if err != nil {
			return result{Error: err.Error()}
		}
		return result{Trace: &snapshot}
	}()
	encoded, err := json.Marshal(r)
	if err != nil {
		return `{"error":"serializing simulation result failed"}`
	}
	return string(encoded)
}

func invokeLifecycle(_ js.Value, args []js.Value) any {
	r := func() result {
		if len(args) != 2 || !args[0].InstanceOf(js.Global().Get("Uint8Array")) || args[1].Type() != js.TypeString {
			return result{Error: "expected a Uint8Array and JSON lifecycle actions"}
		}
		size := args[0].Get("byteLength").Float()
		if size > MaxInputBytes {
			return result{Error: fmt.Sprintf("AMXX input exceeds %d bytes", MaxInputBytes)}
		}
		commands := strings.TrimSpace(args[1].String())
		if len(commands) > 8192 || !strings.HasPrefix(commands, "[") {
			return result{Error: "expected a lifecycle action array no larger than 8192 bytes"}
		}
		var actions []LifecycleAction
		decoder := json.NewDecoder(strings.NewReader(commands))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&actions) != nil || decoder.Decode(new(any)) != io.EOF {
			return result{Error: "invalid lifecycle action array"}
		}
		file := make([]byte, int(size))
		js.CopyBytesToGo(file, args[0])
		snapshot, err := RunLifecycle(file, actions)
		if err != nil {
			return result{Error: err.Error()}
		}
		return result{Trace: &snapshot}
	}()
	encoded, err := json.Marshal(r)
	if err != nil {
		return `{"error":"serializing lifecycle result failed"}`
	}
	return string(encoded)
}

func main() {
	handler := js.FuncOf(invoke)
	lifecycle := js.FuncOf(invokeLifecycle)
	js.Global().Set("hldsSimRun", handler)
	js.Global().Set("hldsSimRunLifecycle", lifecycle)
	select {}
}
