import { parseCpp } from './cpp.mjs';

export function parseHlsdk(source, path, release) {
  // The SDK wraps the typedef keyword and alias name of the save/restore
  // structure in separate Windows-only blocks. Parse its portable struct
  // form while retaining byte positions and the original source for display.
  const structuralSource = source.replace(
    /^#ifdef _WIN32[ \t]*\r?\n(?:typedef|SAVERESTOREDATA)[ \t]*\r?\n#endif[ \t]*$/gm,
    block => block.replace(/[^\r\n]/g, ' '),
  ).replace(/^(#endif[ \t]+)(EIFACE_H)[ \t]*$/gm,
    (_, directive, label) => directive + ' '.repeat(label.length));
  return parseCpp(source, path, { ...release, structuralSource });
}
