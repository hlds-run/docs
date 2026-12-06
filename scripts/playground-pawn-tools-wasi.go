// Built inside the exact upstream Go module so this adapter can call its
// internal formatter and linter. Source travels only through WASI stdio.
package main

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"slices"
	"strings"

	"github.com/wopox1337/go-amxx-compiler/internal/pawnfmt"
	"github.com/wopox1337/go-amxx-compiler/internal/pawnlint"
)

const (
	inputLimit     = 12 << 20
	fileLimit      = 1 << 20
	workspaceLimit = 8 << 20
	findingsLimit  = 5000
)

type sourceFile struct {
	Path   string `json:"path"`
	Source string `json:"source"`
}

type input struct {
	Action  string       `json:"action"`
	Files   []sourceFile `json:"files"`
	Options struct {
		Style  string              `json:"style"`
		Indent pawnfmt.IndentStyle `json:"indent"`
		Width  *int                `json:"width"`
		Braces pawnfmt.BraceStyle  `json:"braces"`
	} `json:"options"`
	Rules map[pawnlint.RuleID]pawnlint.Severity `json:"rules"`
}

type formatResponse struct {
	Source  string `json:"source"`
	Changed bool   `json:"changed"`
}

type lintResponse struct {
	Findings []pawnlint.Finding `json:"findings"`
}

type toolFailure struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func main() {
	os.Exit(run(os.Stdin, os.Stdout))
}

func run(stdin io.Reader, stdout io.Writer) int {
	enc := json.NewEncoder(stdout)
	enc.SetEscapeHTML(false)
	fail := func(code, message string) int {
		_ = enc.Encode(struct {
			Error toolFailure `json:"error"`
		}{toolFailure{code, message}})
		return 2
	}
	raw, err := io.ReadAll(io.LimitReader(stdin, inputLimit+1))
	if err != nil || len(raw) > inputLimit {
		return fail("invalid-input", "Pawn tools request exceeds the size limit or could not be read.")
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var in input
	if err := dec.Decode(&in); err != nil || !errors.Is(dec.Decode(new(any)), io.EOF) {
		return fail("invalid-input", "Pawn tools received invalid JSON.")
	}
	if len(in.Files) == 0 || len(in.Files) > 1024 {
		return fail("invalid-input", "Invalid Pawn tools file count.")
	}
	total := 0
	for _, file := range in.Files {
		total += len(file.Source)
		if len(file.Path) == 0 || len(file.Path) > 240 || len(file.Source) > fileLimit ||
			total > workspaceLimit || strings.ContainsRune(file.Source, 0) {
			return fail("invalid-input", "Invalid path, text or workspace size.")
		}
	}

	var out any
	switch in.Action {
	case "format":
		if len(in.Files) != 1 {
			return fail("invalid-input", "Formatting requires exactly one file.")
		}
		style := in.Options.Style
		if style == "" {
			style = "default"
		}
		opts, err := pawnfmt.Preset(style)
		if err != nil {
			return fail("invalid-input", err.Error())
		}
		if in.Options.Indent != "" {
			opts.Indent = in.Options.Indent
		}
		if in.Options.Width != nil {
			opts.Width = *in.Options.Width
			if opts.Width < 1 || opts.Width > 16 {
				return fail("invalid-input", "Indent width must be from 1 to 16.")
			}
		}
		if in.Options.Braces != "" {
			opts.Braces = in.Options.Braces
		}
		file := in.Files[0]
		formatted, err := pawnfmt.Format(file.Path, []byte(file.Source), opts)
		if err != nil {
			return fail("invalid-input", err.Error())
		}
		if formatted.Withheld {
			return fail("unsafe-formatting", "No changes applied: formatting would change the parsed Pawn source.")
		}
		out = formatResponse{string(formatted.Source), len(formatted.Edits) != 0}
	case "lint":
		e, err := pawnlint.New(pawnlint.Config{Rules: in.Rules})
		if err != nil {
			return fail("invalid-input", err.Error())
		}
		// Analyze separately to cap accumulated findings while processing
		// the workspace, including on artificially dense sources.
		files := append([]sourceFile(nil), in.Files...)
		slices.SortFunc(files, func(a, b sourceFile) int { return cmp.Compare(a.Path, b.Path) })
		findings := make([]pawnlint.Finding, 0)
		for index, file := range files {
			if index > 0 && file.Path == files[index-1].Path {
				return fail("invalid-input", "Duplicate lint input path.")
			}
			result, err := e.Analyze(pawnlint.File{Path: file.Path, Source: []byte(file.Source)})
			if err != nil {
				return fail("invalid-input", err.Error())
			}
			if len(findings)+len(result) > findingsLimit {
				return fail("output-limit", fmt.Sprintf("More than %d findings. Lint one file or disable a rule.", findingsLimit))
			}
			findings = append(findings, result...)
		}
		out = lintResponse{findings}
	default:
		return fail("invalid-input", "Unknown Pawn tools operation.")
	}
	if err := enc.Encode(out); err != nil {
		return 2
	}
	return 0
}
