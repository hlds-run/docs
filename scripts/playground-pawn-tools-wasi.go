// Built inside the exact upstream Go module so this adapter can call its
// internal formatter and linter. Source travels only through WASI stdio.
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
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

type stockEvidence struct {
	NoLocalShadows    bool              `json:"noLocalShadows"`
	NoExternalSymbols bool              `json:"noExternalSymbols"`
	SDK               string            `json:"sdk"`
	Entry             string            `json:"entry"`
	WorkspacePaths    []string          `json:"workspacePaths"`
	Digests           map[string]string `json:"digests"`
	Includes          map[string]string `json:"includes"`
}

func (s *stockEvidence) isSelected(path string) bool {
	return s != nil && s.SDK == pawnlint.StockAMXX1105490 && s.Entry == path
}

func (s *stockEvidence) lint(path string) *pawnlint.StockIncludes {
	if !s.isSelected(path) || (len(s.Includes) < 26 || len(s.Includes) > 48) {
		return nil
	}
	total := 0
	for name, text := range s.Includes {
		if len(name) > 80 || strings.ContainsAny(name, "/\\:\x00") || !strings.HasSuffix(name, ".inc") ||
			len(text) > 512<<10 || strings.ContainsRune(text, 0) {
			return nil
		}
		total += len(text)
		if total > 1<<20 {
			return nil
		}
	}
	return &pawnlint.StockIncludes{
		SDK:               pawnlint.StockAMXX1105490,
		NoImplicitPrefix:  true,
		NoExternalSymbols: s.NoExternalSymbols,
		NoLocalShadows:    s.NoLocalShadows,
		ReadResolved: func(name string) ([]byte, bool) {
			text, ok := s.Includes[name]
			return []byte(text), ok
		},
	}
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
	Rules      map[pawnlint.RuleID]pawnlint.Severity `json:"rules"`
	Complexity pawnlint.ComplexityOptions            `json:"complexity"`
	Stock      *stockEvidence                        `json:"stock"`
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
		var formatted pawnfmt.Result
		if in.Stock.isSelected(file.Path) {
			formatted, err = pawnfmt.FormatResolved(file.Path, []byte(file.Source), opts, pawnfmt.IncludeSnapshot{
				SDKDigests: in.Stock.Digests, WorkspacePaths: in.Stock.WorkspacePaths,
			})
		} else {
			formatted, err = pawnfmt.Format(file.Path, []byte(file.Source), opts)
		}
		if err != nil {
			return fail("invalid-input", err.Error())
		}
		if formatted.Withheld {
			return fail("unsafe-formatting", "No changes applied: formatting would change the parsed Pawn source.")
		}
		out = formatResponse{string(formatted.Source), len(formatted.Edits) != 0}
	case "preview-safe-fixes":
		if len(in.Files) != 1 || in.Stock != nil {
			return fail("invalid-input", "Safe fixes require one standalone file.")
		}
		e, err := pawnlint.New(pawnlint.Config{Rules: in.Rules, Complexity: in.Complexity})
		if err != nil {
			return fail("invalid-input", err.Error())
		}
		file := pawnlint.File{Path: in.Files[0].Path, Source: []byte(in.Files[0].Source)}
		preview, err := e.PreviewSafeEdits(file)
		if err != nil {
			return fail("invalid-input", err.Error())
		}
		if len(preview.Edits) > findingsLimit {
			return fail("output-limit", "Too many fixes to preview.")
		}
		fixed, err := preview.ApplyTo(file)
		if err != nil {
			return fail("runtime-failed", "Safe fix preview could not be applied to its original snapshot.")
		}
		out = struct {
			Source string `json:"source"`
			Count  int    `json:"count"`
		}{string(fixed), len(preview.Edits)}
	case "lint":
		e, err := pawnlint.New(pawnlint.Config{Rules: in.Rules, Complexity: in.Complexity})
		if err != nil {
			return fail("invalid-input", err.Error())
		}
		// Analyze one bounded snapshot so local quoted includes remain visible.
		seen := make(map[string]bool, len(in.Files))
		files := make([]pawnlint.File, 0, len(in.Files))
		for _, file := range in.Files {
			if seen[file.Path] {
				return fail("invalid-input", "Duplicate lint input path.")
			}
			seen[file.Path] = true
			files = append(files, pawnlint.File{Path: file.Path, Source: []byte(file.Source), StockIncludes: in.Stock.lint(file.Path)})
		}
		findings, err := e.AnalyzeWithLimit(findingsLimit, files...)
		if errors.Is(err, pawnlint.ErrFindingLimit) {
			return fail("output-limit", fmt.Sprintf("More than %d findings. Lint one file or disable a rule.", findingsLimit))
		}
		if err != nil {
			return fail("invalid-input", err.Error())
		}
		if findings == nil {
			findings = []pawnlint.Finding{}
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
