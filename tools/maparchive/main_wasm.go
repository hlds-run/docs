//go:build js && wasm

package main

import "syscall/js"

func main() {
	run := js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) < 2 || len(args) > 3 || args[0].Type() != js.TypeObject || args[1].Type() != js.TypeFunction {
			return map[string]any{"error": "Choose a valid archive."}
		}
		opts := options{}
		if len(args) == 3 && args[2].Type() == js.TypeObject {
			mode := args[2].Get("mode")
			opts.demo = mode.Type() == js.TypeString && mode.String() == "demo"
			name := args[2].Get("filename")
			if name.Type() == js.TypeString {
				opts.filename = name.String()
			}
			onProgress := args[2].Get("onProgress")
			if onProgress.Type() == js.TypeFunction {
				opts.progress = func(p progress) {
					onProgress.Invoke(map[string]any{"phase": p.phase, "bytes": float64(p.bytes), "total": float64(p.total), "members": p.members})
				}
			}
		}
		cap := maxArchive
		if opts.demo {
			cap = maxDemoArchive
		}
		if args[0].Length() < 4 || args[0].Length() > cap {
			return map[string]any{"error": "Archive input exceeds its size limit."}
		}
		data := make([]byte, args[0].Length())
		js.CopyBytesToGo(data, args[0])
		report, err := unpackWithOptions(data, func(name string, member []byte) error {
			bytes := js.Global().Get("Uint8Array").New(len(member))
			js.CopyBytesToJS(bytes, member)
			args[1].Invoke(name, bytes)
			return nil
		}, opts)
		if err != nil {
			return map[string]any{"error": err.Error()}
		}
		details := make([]any, len(report.skippedEntries))
		for i, entry := range report.skippedEntries {
			details[i] = map[string]any{"path": entry.path, "reason": entry.reason}
		}
		return map[string]any{"format": report.format, "skipped": report.skipped, "skippedEntries": details}
	})
	js.Global().Set("studioUnpackMapArchive", run)
	select {}
}
