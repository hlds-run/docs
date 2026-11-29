export const symbolKinds = {
  native: { letter: 'N', label: 'Native' },
  stock: { letter: 'S', label: 'Stock' },
  forward: { letter: 'F', label: 'Forward' },
  function: { letter: 'F', label: 'Function' },
  public: { letter: 'P', label: 'Public' },
  constant: { letter: 'C', label: 'Constant' },
  enum: { letter: 'E', label: 'Enum' },
  macro: { letter: 'M', label: 'Macro' },
};

// Index line labels without treating examples in comments or strings as declarations.
const pawnNonCode = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\^[^\r\n]|[^"^\r\n])*"|'(?:\^[^\r\n]|[^'^\r\n])*'/g;
const cppNonCode = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'/g;

export function sourceLineKinds(source, sdk) {
  const code = source.replace(sdk === 'amxx' ? pawnNonCode : cppNonCode, token => token.replace(/[^\r\n]/g, ' '));
  let inEnum = false;
  return code.split(/\r\n?|\n/).map(text => {
    const line = text.trim();
    if (/^#\s*define\s+[A-Za-z_]\w*/.test(line)) return 'macro';
    if (sdk === 'amxx') {
      const kind = /^(native|stock|forward|public)\s+(?:[A-Za-z_]\w*:)?[A-Za-z_]\w*\s*\(/.exec(line)?.[1];
      if (kind) return kind;
      if (/^(?:(?:new|static|stock)\s+)?const\s+(?:[A-Za-z_]\w*:)?[A-Za-z_]\w*\s*(?:\[|=|;)/.test(line)) return 'constant';
    }
    if (sdk === 'metamod' && /^C_DLLEXPORT\s+[^()]+\b[A-Za-z_]\w*\s*\(/.test(line)) return 'function';
    if (/^(?:typedef\s+)?enum(?:\s+[A-Za-z_]\w*:?)?\s*\{/.test(line)) {
      inEnum = !line.includes('}');
      return 'enum';
    }
    if (inEnum && line.includes('}')) inEnum = false;
    if (inEnum && /^[A-Za-z_]\w*\s*(?:[=,]|$)/.test(line)) return 'constant';
  });
}
