package main

import (
	"archive/tar"
	"archive/zip"
	"bufio"
	"bytes"
	"compress/bzip2"
	"compress/gzip"
	"encoding/binary"
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"io/fs"
	"path"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/bodgit/sevenzip"
	"github.com/klauspost/compress/zstd"
	"github.com/nwaples/rardecode/v2"
	"github.com/ulikunitz/xz"
	"github.com/ulikunitz/xz/lzma"
)

const (
	maxArchive       = 128 << 20
	maxOutput        = 192 << 20
	maxScanned       = 512 << 20
	maxDemoArchive   = 256 << 20
	maxDemoFile      = 256 << 20
	maxDemoOutput    = 384 << 20
	maxDemoScanned   = 768 << 20
	maxDictionary    = 32 << 20
	maxEntries       = 8192
	maxOutputEntries = 3072
	maxSkipDetails   = 256
	maxSkipPathBytes = 64 << 10
)

var encrypted = errors.New("Encrypted archives are not supported. Use an unencrypted copy.")
var limitedCodec = errors.New("This 7z compression method is not supported. Repack with LZMA/LZMA2 or ZIP.")

type readCloser struct {
	io.Reader
	io.Closer
}

func init() {
	sevenzip.RegisterDecompressor([]byte{0x06, 0xf1, 0x07, 0x01}, func(_ []byte, _ uint64, _ []io.ReadCloser) (io.ReadCloser, error) { return nil, encrypted })
	for _, id := range [][]byte{{0x04, 0xf7, 0x11, 0x01}, {0x04, 0xf7, 0x11, 0x02}, {0x04, 0xf7, 0x11, 0x04}, {0x03, 0x04, 0x01}} {
		sevenzip.RegisterDecompressor(id, func(_ []byte, _ uint64, _ []io.ReadCloser) (io.ReadCloser, error) { return nil, limitedCodec })
	}
	// Header compression invokes the same registrations, before it can allocate a dictionary.
	sevenzip.RegisterDecompressor([]byte{3, 1, 1}, func(props []byte, n uint64, sources []io.ReadCloser) (io.ReadCloser, error) {
		if len(props) != 5 || len(sources) != 1 || n > maxDemoScanned {
			return nil, errors.New("Invalid 7z LZMA stream.")
		}
		dict := binary.LittleEndian.Uint32(props[1:])
		if dict > maxDictionary {
			return nil, errors.New("7z dictionary exceeds 32 MiB. Repack with a smaller dictionary.")
		}
		var header [13]byte
		copy(header[:5], props)
		binary.LittleEndian.PutUint64(header[5:], n)
		r, err := lzma.NewReader(io.MultiReader(bytes.NewReader(header[:]), sources[0]))
		if err != nil {
			return nil, err
		}
		return readCloser{r, sources[0]}, nil
	})
	sevenzip.RegisterDecompressor([]byte{0x21}, func(props []byte, n uint64, sources []io.ReadCloser) (io.ReadCloser, error) {
		if len(props) != 1 || len(sources) != 1 || n > maxDemoScanned || props[0] > 40 {
			return nil, errors.New("Invalid 7z LZMA2 stream.")
		}
		p := uint64(props[0])
		dict := (2 | (p & 1)) << (p/2 + 11)
		if dict > maxDictionary {
			return nil, errors.New("7z dictionary exceeds 32 MiB. Repack with a smaller dictionary.")
		}
		r, err := (lzma.Reader2Config{DictCap: int(dict)}).NewReader2(sources[0])
		if err != nil {
			return nil, err
		}
		return readCloser{r, sources[0]}, nil
	})
}

type member struct {
	name string
	size int64
}
type skippedEntry struct {
	path, reason string
}
type result struct {
	format         string
	skipped        int
	skippedEntries []skippedEntry
}
type progress struct {
	phase        string
	bytes, total int64
	members      int
}
type options struct {
	demo     bool
	filename string
	progress func(progress)
}
type scan struct {
	opts                                   options
	outputLimit, scannedLimit              int64
	readBytes, progressTotal, lastProgress int64
	result
	count, returned  int
	skippedPathBytes int
	skipDetailCapped bool
	scanned, output  int64
	seen             map[string]bool
	emit             func(string, []byte) error
}

func normalize(raw string) (string, error) {
	if !utf8.ValidString(raw) || len(raw) > 768 || strings.ContainsRune(raw, utf8.RuneError) {
		return "", errors.New("An archive entry has an invalid or too long path.")
	}
	raw = strings.ReplaceAll(raw, "\\", "/")
	for strings.HasPrefix(raw, "./") {
		raw = raw[2:]
	}
	raw = strings.TrimSuffix(raw, "/")
	if raw == "" || raw == "." {
		return "", nil
	}
	parts := strings.Split(raw, "/")
	if len(parts) > 24 {
		return "", errors.New("An archive path has too many directory levels.")
	}
	for _, p := range parts {
		if p == "" || p == "." || p == ".." || strings.TrimSpace(p) != p || strings.HasSuffix(p, ".") || strings.ContainsAny(p, ":*?\"<>|%#") {
			return "", errors.New("The archive contains an unsafe path.")
		}
		for _, c := range p {
			if unicode.IsControl(c) || unicode.Is(unicode.Cf, c) || c == 0x7f {
				return "", errors.New("An archive path contains hidden control characters.")
			}
		}
	}
	return raw, nil
}

func fileCap(name string) int64 {
	switch strings.ToLower(path.Ext(name)) {
	case ".bsp", ".wad":
		return 64 << 20
	case ".mdl":
		return 32 << 20
	case ".spr", ".wav", ".ogg", ".mp3":
		return 16 << 20
	case ".tga", ".bmp":
		return 12 << 20
	case ".res":
		return 1 << 20
	}
	return 0
}

func isDesktopMetadata(name string) bool {
	switch strings.ToLower(name) {
	case ".ds_store", "thumbs.db", "desktop.ini":
		return true
	}
	return false
}

func (s *scan) skip(name, reason string) {
	s.skipped++
	if s.skipDetailCapped || len(s.skippedEntries) >= maxSkipDetails || s.skippedPathBytes+len(name) > maxSkipPathBytes {
		s.skipDetailCapped = true
		return
	}
	s.skippedEntries = append(s.skippedEntries, skippedEntry{name, reason})
	s.skippedPathBytes += len(name)
}

func (s *scan) admit(raw string, size int64, directory, regular bool) (member, error) {
	s.count++
	if s.count > maxEntries || size < 0 || size > s.scannedLimit-s.scanned {
		return member{}, errors.New("The archive exceeds its entry count or expanded scanning limit.")
	}
	s.scanned += size
	if s.opts.progress != nil && s.readBytes == 0 && (s.count == 1 || s.count%32 == 0) {
		s.opts.progress(progress{"scan", s.scanned, 0, s.count})
	}
	name, err := normalize(raw)
	if err != nil {
		return member{}, err
	}
	cap := fileCap(name)
	if s.opts.demo && strings.EqualFold(path.Ext(name), ".dem") {
		cap = maxDemoFile
	}
	var reason string
	switch {
	case directory:
		reason = "directory"
	// Finder ZIP resource forks are not player assets, even when they end in .bsp.
	case strings.HasPrefix(path.Base(name), "._") || strings.Contains("/"+name+"/", "/__MACOSX/") || isDesktopMetadata(path.Base(name)):
		reason = "metadata"
	case !regular:
		reason = "non-regular"
	case cap == 0:
		reason = "unsupported-type"
	case size == 0:
		reason = "empty"
	}
	if reason != "" {
		s.skip(name, reason)
		return member{}, nil
	}
	if size > cap || size > s.outputLimit-s.output || s.returned >= maxOutputEntries {
		return member{}, errors.New("The archive exceeds the supported game-file count or extraction size.")
	}
	key := strings.ToLower(name)
	if s.seen[key] {
		return member{}, errors.New("The archive contains duplicate game-file paths.")
	}
	s.seen[key] = true
	s.output += size
	s.returned++
	return member{name, size}, nil
}

func (s *scan) reportExtract(force bool) {
	if s.opts.progress != nil && (force || s.readBytes-s.lastProgress >= 1<<20) {
		s.lastProgress = s.readBytes
		s.opts.progress(progress{"extract", s.readBytes, s.progressTotal, s.returned})
	}
}
func (s *scan) read(m member, r io.Reader, expectedCRC ...uint32) error {
	data := make([]byte, m.size)
	for at := 0; at < len(data); {
		end := min(at+256*1024, len(data))
		n, err := io.ReadFull(r, data[at:end])
		s.readBytes += int64(n)
		s.reportExtract(false)
		at += n
		if err != nil {
			return fmt.Errorf("Archive entry is truncated: %w", err)
		}
	}
	s.reportExtract(true)
	var more [1]byte
	n, err := io.ReadFull(r, more[:])
	if n != 0 || !errors.Is(err, io.EOF) {
		if err != nil {
			return err
		}
		return errors.New("Archive member exceeds its declared size.")
	}
	if len(expectedCRC) == 1 && expectedCRC[0] != 0 && crc32.ChecksumIEEE(data) != expectedCRC[0] {
		return errors.New("Archive member checksum does not match.")
	}
	return s.emit(m.name, data)
}

func unpack(src []byte, emit func(string, []byte) error) (result, error) {
	return unpackWithOptions(src, emit, options{})
}
func unpackWithOptions(src []byte, emit func(string, []byte) error, opts options) (result, error) {
	limit := maxArchive
	s := scan{seen: make(map[string]bool), emit: emit, opts: opts, outputLimit: maxOutput, scannedLimit: maxScanned}
	if opts.demo {
		limit = maxDemoArchive
		s.outputLimit = maxDemoOutput
		s.scannedLimit = maxDemoScanned
	}
	if len(src) < 4 || len(src) > limit {
		return result{}, fmt.Errorf("Choose an archive up to %d MiB.", limit>>20)
	}
	input := bytes.NewReader(src)
	switch {
	case bytes.HasPrefix(src, []byte("PK\x03\x04")) || bytes.HasPrefix(src, []byte("PK\x05\x06")):
		s.format = "ZIP"
		r, err := zip.NewReader(input, int64(len(src)))
		if err != nil {
			return s.result, err
		}
		selected := make([]struct {
			m member
			f *zip.File
		}, 0)
		for _, f := range r.File {
			if f.Flags&1 != 0 {
				return s.result, encrypted
			}
			if f.UncompressedSize64 > uint64(s.scannedLimit) || f.CompressedSize64 > uint64(len(src)) {
				return s.result, errors.New("Invalid or oversized ZIP member.")
			}
			m, err := s.admit(f.Name, int64(f.UncompressedSize64), f.Mode().IsDir(), f.Mode().IsRegular())
			if err != nil {
				return s.result, err
			}
			if m.name != "" {
				selected = append(selected, struct {
					m member
					f *zip.File
				}{m, f})
			}
		}
		s.progressTotal = s.output
		s.reportExtract(true)
		for _, asset := range selected {
			r, err := asset.f.Open()
			if err != nil {
				return s.result, err
			}
			err = s.read(asset.m, r)
			closeErr := r.Close()
			if err != nil {
				return s.result, err
			}
			if closeErr != nil {
				return s.result, closeErr
			}
		}
	case bytes.HasPrefix(src, []byte{'7', 'z', 0xbc, 0xaf, 0x27, 0x1c}):
		s.format = "7Z"
		r, err := sevenzip.NewReader(input, int64(len(src)))
		if err != nil {
			return s.result, err
		}
		selected := make([]struct {
			m member
			f *sevenzip.File
		}, 0)
		for _, f := range r.File {
			if f.UncompressedSize > uint64(s.scannedLimit) {
				return s.result, errors.New("Oversized 7z member.")
			}
			m, err := s.admit(f.Name, int64(f.UncompressedSize), f.Mode().IsDir(), f.Mode().IsRegular())
			if err != nil {
				return s.result, err
			}
			if m.name != "" {
				selected = append(selected, struct {
					m member
					f *sevenzip.File
				}{m, f})
			}
		}
		s.progressTotal = s.output
		s.reportExtract(true)
		for _, asset := range selected {
			r, err := asset.f.Open()
			if err != nil {
				return s.result, err
			}
			err = s.read(asset.m, r, asset.f.CRC32)
			closeErr := r.Close()
			if err != nil {
				return s.result, err
			}
			if closeErr != nil {
				return s.result, closeErr
			}
		}
	case bytes.HasPrefix(src, []byte("Rar!\x1a\x07\x00")), bytes.HasPrefix(src, []byte("Rar!\x1a\x07\x01\x00")):
		s.format = "RAR"
		r, err := rardecode.NewReader(input, rardecode.MaxDictionarySize(maxDictionary))
		if err != nil {
			return s.result, err
		}
		for {
			next, err := r.Next()
			if errors.Is(err, io.EOF) {
				break
			}
			if err != nil {
				return s.result, err
			}
			if next.Encrypted || next.HeaderEncrypted {
				return s.result, encrypted
			}
			if next.UnKnownSize {
				return s.result, errors.New("This RAR entry has no bounded unpacked size.")
			}
			m, err := s.admit(next.Name, next.UnPackedSize, next.Mode().IsDir(), next.Mode().IsRegular() && next.LinkType == 0)
			if err != nil {
				return s.result, err
			}
			if m.name != "" {
				if err := s.read(m, r); err != nil {
					return s.result, err
				}
			} else if next.LinkType == 0 && next.Mode().IsRegular() && next.UnPackedSize > 0 {
				// Limit solid members even when ignored; the next member may share decoder state.
				n, err := io.Copy(io.Discard, &io.LimitedReader{R: r, N: next.UnPackedSize + 1})
				if err != nil {
					return s.result, err
				}
				if n != next.UnPackedSize {
					return s.result, errors.New("RAR entry length differs from its declared size.")
				}
			}
		}
	case bytes.HasPrefix(src, []byte{0x1f, 0x8b}):
		s.format = "TAR.GZ"
		gz, err := gzip.NewReader(input)
		if err != nil {
			return s.result, err
		}
		defer gz.Close()
		if err := s.compressed(gz, "GZIP", gz.Name); err != nil {
			return s.result, err
		}
	case bytes.HasPrefix(src, []byte("BZh")):
		s.format = "TAR.BZ2"
		if err := s.compressed(bzip2.NewReader(input), "BZIP2", ""); err != nil {
			return s.result, err
		}
	case bytes.HasPrefix(src, []byte{0xfd, '7', 'z', 'X', 'Z', 0x00}):
		s.format = "TAR.XZ"
		reader, err := (xz.ReaderConfig{DictCap: maxDictionary}).NewReader(input)
		if err != nil {
			return s.result, err
		}
		if err := s.compressed(reader, "XZ", ""); err != nil {
			return s.result, err
		}
	case bytes.HasPrefix(src, []byte{0x28, 0xb5, 0x2f, 0xfd}):
		s.format = "TAR.ZST"
		reader, err := zstd.NewReader(input, zstd.WithDecoderConcurrency(1), zstd.WithDecoderMaxMemory(maxDemoScanned), zstd.WithDecoderMaxWindow(maxDictionary))
		if err != nil {
			return s.result, err
		}
		defer reader.Close()
		if err := s.compressed(reader, "ZSTD", ""); err != nil {
			return s.result, err
		}
	default:
		if len(src) < 512 || string(src[257:262]) != "ustar" {
			return s.result, errors.New("Unsupported archive. Choose ZIP, RAR, 7z, TAR, GZIP, BZIP2, XZ or Zstandard.")
		}
		s.format = "TAR"
		if err := s.tar(input); err != nil {
			return s.result, err
		}
	}
	if s.returned == 0 {
		if opts.demo {
			return s.result, errors.New("No supported GoldSrc recordings or assets were found in the archive.")
		}
		return s.result, errors.New("No supported GoldSrc map or asset files were found in the archive.")
	}
	return s.result, nil
}

func (s *scan) tar(input io.Reader) error {
	limited := &io.LimitedReader{R: input, N: s.scannedLimit + (10 << 20)}
	r := tar.NewReader(limited)
	for {
		head, err := r.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return err
		}
		m, err := s.admit(head.Name, head.Size, head.Typeflag == tar.TypeDir, head.FileInfo().Mode()&fs.ModeType == 0 && (head.Typeflag == tar.TypeReg || head.Typeflag == tar.TypeRegA))
		if err != nil {
			return err
		}
		if m.name != "" {
			if err := s.read(m, r); err != nil {
				return err
			}
		}
	}
	if limited.N <= 0 {
		return errors.New("The tar stream exceeds its expanded scanning limit.")
	}
	return nil
}

// gzip and bzip2 are compressors, not archives. Accept a lone recording as
// well as TAR inside them, without trusting a header filename or stream size.
func (s *scan) compressed(input io.Reader, format, headerName string) error {
	r := bufio.NewReader(input)
	prefix, _ := r.Peek(8)
	if !s.opts.demo || !bytes.HasPrefix(prefix, []byte("HLDEMO")) {
		return s.tar(r)
	}
	name := path.Base(strings.ReplaceAll(s.opts.filename, "\\", "/"))
	name = strings.TrimSuffix(name, path.Ext(name))
	if strings.EqualFold(path.Ext(headerName), ".dem") {
		name = headerName
	}
	if !strings.EqualFold(path.Ext(name), ".dem") {
		name += ".dem"
	}
	if _, err := normalize(name); err != nil {
		return err
	}
	var b bytes.Buffer
	chunk := make([]byte, 256*1024)
	for {
		n, err := r.Read(chunk)
		if n > 0 {
			if b.Len()+n > maxDemoFile {
				return errors.New("The recording exceeds 256 MiB.")
			}
			b.Write(chunk[:n])
			s.readBytes += int64(n)
			s.reportExtract(false)
		}
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return err
		}
	}
	m, err := s.admit(name, int64(b.Len()), false, true)
	if err != nil {
		return err
	}
	if m.name == "" {
		return errors.New("No GoldSrc recording found.")
	}
	s.format = format
	s.progressTotal = s.readBytes
	s.reportExtract(true)
	return s.emit(m.name, b.Bytes())
}
