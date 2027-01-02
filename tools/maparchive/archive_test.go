package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"errors"
	"github.com/klauspost/compress/zstd"
	"github.com/ulikunitz/xz"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func zipBytes(t *testing.T, names ...string) []byte {
	t.Helper()
	var b bytes.Buffer
	writer := zip.NewWriter(&b)
	for _, name := range names {
		w, err := writer.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = w.Write([]byte("test game asset")); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}
func TestArchivePathsAndFiltering(t *testing.T) {
	for _, name := range []string{"../outside.bsp", "mod/../../outside.bsp", "../readme.txt", "C:/root.bsp", "/root.bsp", "//root.bsp", "mod/%2e%2e/a.bsp", "mod/a\u202ebsp"} {
		if _, err := unpack(zipBytes(t, name), func(string, []byte) error { return nil }); err == nil {
			t.Errorf("%q accepted", name)
		}
	}
	var got []string
	r, err := unpack(zipBytes(t, "Italy/cstrike/maps/Map.bsp", "Italy/docs/readme.txt", "__MACOSX/._fake.bsp"), func(name string, _ []byte) error { got = append(got, name); return nil })
	if err != nil || r.skipped != 2 || len(got) != 1 || got[0] != "Italy/cstrike/maps/Map.bsp" {
		t.Fatalf("%v %v %v", r, got, err)
	}
	if _, err = unpack(zipBytes(t, "mod/maps/Case.bsp", "mod/maps/case.bsp"), func(string, []byte) error { return nil }); err == nil {
		t.Fatal("Accepted repeated game path")
	}
}
func TestTarDoesNotFollowLinks(t *testing.T) {
	var b bytes.Buffer
	writer := tar.NewWriter(&b)
	if err := writer.WriteHeader(&tar.Header{Name: "./mod/maps/alias.bsp", Typeflag: tar.TypeSymlink, Linkname: "../../outside.bsp", Mode: 0644, Format: tar.FormatUSTAR}); err != nil {
		t.Fatal(err)
	}
	if err := writer.WriteHeader(&tar.Header{Name: "./mod/maps/test.bsp", Mode: 0644, Size: 3, Format: tar.FormatUSTAR}); err != nil {
		t.Fatal(err)
	}
	writer.Write([]byte("BSP"))
	writer.Close()
	r, err := unpack(b.Bytes(), func(name string, b []byte) error {
		if name != "mod/maps/test.bsp" || !bytes.Equal(b, []byte("BSP")) {
			return errors.New("unexpected TAR file")
		}
		return nil
	})
	if err != nil || r.skipped != 1 || !reflect.DeepEqual(r.skippedEntries, []skippedEntry{{"mod/maps/alias.bsp", "non-regular"}}) {
		t.Fatalf("%v %v", r, err)
	}
}
func TestKnownArchives(t *testing.T) {
	dir := os.Getenv("STUDIO_TEST_ARCHIVES")
	if dir == "" {
		t.Skip("Set STUDIO_TEST_ARCHIVES to pinned stock map fixtures")
	}
	for _, test := range []struct{ name, format string }{{"italy.zip", "ZIP"}, {"italy.rar", "RAR"}, {"italy-rar5.rar", "RAR"}, {"italy.7z", "7Z"}, {"italy.tar.gz", "TAR.GZ"}, {"italy.tar.bz2", "TAR.BZ2"}} {
		t.Run(test.name, func(t *testing.T) {
			source, err := os.ReadFile(filepath.Join(dir, test.name))
			if err != nil {
				t.Fatal(err)
			}
			files := map[string]bool{}
			r, err := unpack(source, func(n string, b []byte) error { files[strings.ToLower(n)] = len(b) > 0; return nil })
			if err != nil || r.format != test.format || len(files) < 10 {
				t.Fatalf("%v %v members=%d", r, err, len(files))
			}
			for _, ending := range []string{"/maps/cs_italy.bsp", "/models/scientistt.mdl", "/gfx/env/greenft.tga"} {
				ok := false
				for n := range files {
					if strings.HasSuffix(n, ending) {
						ok = true
					}
				}
				if !ok {
					t.Errorf("Missing %q", ending)
				}
			}
		})
	}
}

func TestArchiveSkipDetailsAreNormalizedAndClassified(t *testing.T) {
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	for _, entry := range []struct {
		name, data string
		mode       os.FileMode
	}{
		{"./maps/", "", os.ModeDir | 0755},
		{"./sound/", "", os.ModeDir | 0755},
		{"./sound/ambience/", "", os.ModeDir | 0755},
		{"./maps/tir_pigeon.bsp", "BSP", 0644},
		{"./buy this.txt", "ignored payload", 0644},
		{"./__MACOSX/._fake.bsp", "Finder", 0644},
		{"./.DS_Store", "Finder", 0644},
		{"./alias.bsp", "../../outside.bsp", os.ModeSymlink | 0777},
		{"./empty.bsp", "", 0644},
	} {
		h := &zip.FileHeader{Name: entry.name}
		h.SetMode(entry.mode)
		record, err := w.CreateHeader(h)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := record.Write([]byte(entry.data)); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	var extracted []string
	r, err := unpack(b.Bytes(), func(path string, data []byte) error {
		extracted = append(extracted, path+":"+string(data))
		return nil
	})
	want := []skippedEntry{
		{"maps", "directory"}, {"sound", "directory"}, {"sound/ambience", "directory"},
		{"buy this.txt", "unsupported-type"}, {"__MACOSX/._fake.bsp", "metadata"}, {".DS_Store", "metadata"},
		{"alias.bsp", "non-regular"}, {"empty.bsp", "empty"},
	}
	if err != nil || r.skipped != len(want) || !reflect.DeepEqual(r.skippedEntries, want) ||
		!reflect.DeepEqual(extracted, []string{"maps/tir_pigeon.bsp:BSP"}) {
		t.Fatalf("%#v %v %v", r, extracted, err)
	}
}

func TestArchiveSkipReportLimitsPreserveCount(t *testing.T) {
	for _, path := range []string{"notes.txt", strings.Repeat("x", maxSkipPathBytes/100)} {
		s := scan{}
		for range 600 {
			s.skip(path, "unsupported-type")
		}
		if s.skipped != 600 || len(s.skippedEntries) > maxSkipDetails || s.skippedPathBytes > maxSkipPathBytes ||
			!s.skipDetailCapped || len(s.skippedEntries) == 0 {
			t.Fatalf("unexpected limits: total %d rows %d bytes %d", s.skipped, len(s.skippedEntries), s.skippedPathBytes)
		}
	}
}

func TestDemoModeAndProgress(t *testing.T) {
	source := zipBytes(t, "match/a.dem", "match/b.dem", "match/maps/de_test.bsp")
	var names []string
	var events []progress
	r, err := unpackWithOptions(source, func(n string, b []byte) error { names = append(names, n); return nil }, options{demo: true, progress: func(p progress) { events = append(events, p) }})
	if err != nil || r.skipped != 0 || len(names) != 3 {
		t.Fatalf("%v %v %v", r, err, names)
	}
	if len(events) < 2 || events[len(events)-1].bytes != events[len(events)-1].total || events[len(events)-1].total != int64(3*len("test game asset")) {
		t.Fatalf("%+v", events)
	}
	names = nil
	r, err = unpack(source, func(n string, b []byte) error { names = append(names, n); return nil })
	if err != nil || r.skipped != 2 || len(names) != 1 || names[0] != "match/maps/de_test.bsp" {
		t.Fatalf("legacy asset mode changed: %v %v %v", r, err, names)
	}
}
func TestSingleCompressedDemo(t *testing.T) {
	src := append([]byte("HLDEMO\x00\x00"), make([]byte, 600)...)
	compress := []struct {
		name, format string
		write        func(*bytes.Buffer) (io.WriteCloser, error)
	}{
		{"recording.dem.gz", "GZIP", func(b *bytes.Buffer) (io.WriteCloser, error) { return gzip.NewWriter(b), nil }},
		{"recording.dem.xz", "XZ", func(b *bytes.Buffer) (io.WriteCloser, error) { return xz.NewWriter(b) }},
		{"recording.dem.zst", "ZSTD", func(b *bytes.Buffer) (io.WriteCloser, error) { return zstd.NewWriter(b) }},
	}
	for _, codec := range compress {
		t.Run(codec.format, func(t *testing.T) {
			var b bytes.Buffer
			w, e := codec.write(&b)
			if e != nil {
				t.Fatal(e)
			}
			if _, e = w.Write(src); e != nil {
				t.Fatal(e)
			}
			if e = w.Close(); e != nil {
				t.Fatal(e)
			}
			r, e := unpackWithOptions(b.Bytes(), func(n string, v []byte) error {
				if n != "recording.dem" || !bytes.Equal(src, v) {
					t.Fatalf("%s mismatch", n)
				}
				return nil
			}, options{demo: true, filename: codec.name})
			if e != nil || r.format != codec.format {
				t.Fatalf("%v %v", r, e)
			}
		})
	}
}
func TestLargeDemoLimit(t *testing.T) {
	s := scan{opts: options{demo: true}, seen: make(map[string]bool), outputLimit: maxDemoOutput, scannedLimit: maxDemoScanned}
	if _, e := s.admit("large.dem", 156<<20, false, true); e != nil {
		t.Fatal(e)
	}
	if _, e := s.admit("too-large.dem", 257<<20, false, true); e == nil {
		t.Fatal("oversized DEM accepted")
	}
}
