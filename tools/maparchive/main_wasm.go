//go:build js && wasm

package main

import "syscall/js"

func main() {
	run := js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) != 2 || args[0].Length() < 4 || args[0].Length() > maxArchive {
			return map[string]any{"error": "Choose a valid archive up to 128 MiB."}
		}
		data := make([]byte, args[0].Length())
		js.CopyBytesToGo(data, args[0])
		report, err := unpack(data, func(name string, member []byte) error {
			bytes := js.Global().Get("Uint8Array").New(len(member))
			js.CopyBytesToJS(bytes, member)
			args[1].Invoke(name, bytes)
			return nil
		})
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
