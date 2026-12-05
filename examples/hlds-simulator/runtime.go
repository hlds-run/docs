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
		(natives-publics)/symbolSize > maxSymbols || (libraries-natives)/symbolSize > maxSymbols {
		return nil, fmt.Errorf("invalid AMX public/native symbol tables")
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
	return p, nil
}

// Snapshot of internal/sim/vm.go.

// Numeric opcodes match AMX Mod X 1.10.0.5490's amx.cpp. These are the
// instructions emitted by the original fixture; this is not a full Pawn VM.
const (
	opPushC   = 39
	opStack   = 44
	opProc    = 46
	opRetn    = 48
	opJump    = 51
	opZeroPri = 89
	opSysreqC = 123

	maxInstructions = 20000
	maxStackCells   = 128
	maxStringBytes  = 1024
)

func (s *Session) call(public string) (int32, error) {
	p := s.program
	pc, ok := p.publics[public]
	if !ok {
		return 0, fmt.Errorf("AMX public %q was not found", public)
	}
	var pri int32
	var frame bool
	// Model the stack as cells appended from high to low virtual addresses.
	// The zero cells represent argument bytes and the host return address.
	stack := []int32{0, 0}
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
		case opPushC:
			value, err := read()
			if err != nil {
				return 0, err
			}
			if len(stack) >= maxStackCells {
				return 0, fmt.Errorf("%s: stack limit", public)
			}
			stack = append(stack, value)
		case opStack:
			bytes, err := read()
			if err != nil {
				return 0, err
			}
			if bytes < 0 || bytes%4 != 0 || int(bytes/4) > len(stack)-3 {
				return 0, fmt.Errorf("%s: unsupported or invalid STACK adjustment", public)
			}
			stack = stack[:len(stack)-int(bytes/4)]
		case opZeroPri:
			pri = 0
		case opJump:
			target, err := read()
			if err != nil {
				return 0, err
			}
			pc = int(target)
		case opSysreqC:
			index, err := read()
			if err != nil {
				return 0, err
			}
			if index < 0 || int(index) >= len(p.natives) || len(stack) <= 3 {
				return 0, fmt.Errorf("%s: invalid native call at %d", public, at)
			}
			bytes := stack[len(stack)-1]
			if bytes < 0 || bytes%4 != 0 || int(bytes/4) > len(stack)-4 {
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
			if len(stack) != 3 {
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
)

type Plugin struct {
	Name    string `json:"name"`
	Version string `json:"version"`
	Author  string `json:"author"`
}

type Event struct {
	TimeMS int64  `json:"timeMs"`
	Kind   string `json:"kind"`
	Value  string `json:"value"`
	DueMS  int64  `json:"dueMs,omitempty"`
}

type Snapshot struct {
	TimeMS int64   `json:"timeMs"`
	Plugin Plugin  `json:"plugin"`
	Events []Event `json:"events"`
}

type task struct {
	due      int64
	callback string
}

type Session struct {
	program *program
	plugin  Plugin
	events  []Event
	tasks   []task
	now     int64
	failed  error
}

func New(file []byte) (*Session, error) {
	p, err := loadAMXX(file)
	if err != nil {
		return nil, err
	}
	s := &Session{program: p}
	if _, err := s.call("plugin_init"); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Session) Snapshot() Snapshot {
	return Snapshot{TimeMS: s.now, Plugin: s.plugin, Events: slices.Clone(s.events)}
}

// Advance moves virtual time, visiting each deadline rather than skipping to
// the target. For equal deadlines choose the first scheduled callback.
func (s *Session) Advance(deltaMS int64) error {
	if s.failed != nil {
		return s.failed
	}
	if deltaMS < 0 || deltaMS > maxTimeMS-s.now {
		return fmt.Errorf("advance duration must be between zero and the remaining simulation limit")
	}
	target := s.now + deltaMS
	for {
		next := -1
		for i, t := range s.tasks {
			if t.due <= target && (next < 0 || t.due < s.tasks[next].due) {
				next = i
			}
		}
		if next < 0 {
			s.now = target
			return nil
		}
		t := s.tasks[next]
		s.tasks = slices.Delete(s.tasks, next, next+1)
		s.now = t.due
		if err := s.record("task:run", t.callback, 0); err != nil {
			s.failed = err
			return err
		}
		if _, err := s.call(t.callback); err != nil {
			s.failed = err
			return err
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
	case "set_task":
		// This branch intentionally models only parameterless one-shot tasks.
		// No game-frame jitter, clock anchoring, task removal or repeat flags.
		if len(args) != 7 || args[2] != 0 || args[4] != 0 || args[6] != 0 {
			return 0, fmt.Errorf("set_task: expected one-shot task without ID or parameters")
		}
		flags, err := s.program.readString(args[5])
		if err != nil || flags != "" {
			return 0, fmt.Errorf("set_task: flags are unsupported")
		}
		callback, err := s.program.readString(args[1])
		if err != nil {
			return 0, fmt.Errorf("set_task: %w", err)
		}
		if _, ok := s.program.publics[callback]; !ok {
			return 0, fmt.Errorf("set_task: unknown public %q", callback)
		}
		delay := float64(math.Float32frombits(uint32(args[0]))) * 1000
		if math.IsNaN(delay) || delay < minTaskMS || delay > maxTaskMS {
			return 0, fmt.Errorf("set_task: supported interval is 0.1 to 60 seconds")
		}
		if len(s.tasks) >= maxTasks {
			return 0, fmt.Errorf("set_task: queue limit reached")
		}
		due := s.now + int64(math.Round(delay))
		if due > maxTimeMS {
			return 0, fmt.Errorf("set_task: deadline exceeds the simulation limit")
		}
		s.tasks = append(s.tasks, task{due: due, callback: callback})
		return 1, s.record("task:schedule", callback, due)
	default:
		return 0, fmt.Errorf("unsupported AMXX native %q", name)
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

func main() {
	handler := js.FuncOf(invoke)
	js.Global().Set("hldsSimRun", handler)
	select {}
}
