package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"errors"
	"os"
	"path/filepath"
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
	if err != nil || r.skipped != 1 {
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
