export const symbolKinds = {
  native: { letter: 'N', label: 'Native', heading: 'Natives' },
  stock: { letter: 'S', label: 'Stock', heading: 'Stocks' },
  forward: { letter: 'F', label: 'Forward', heading: 'Forwards' },
  function: { letter: 'F', label: 'Function', heading: 'Functions' },
  public: { letter: 'P', label: 'Public', heading: 'Public functions' },
  constant: { letter: 'C', label: 'Constant', heading: 'Constants' },
  enum: { letter: 'E', label: 'Enum', heading: 'Enums' },
  macro: { letter: 'M', label: 'Macro', heading: 'Macros' },
  operator: { letter: 'O', label: 'Operator', heading: 'Operators' },
  type: { letter: 'T', label: 'Type', heading: 'Types and aliases' },
  member: { letter: 'M', label: 'Member', heading: 'Data members' },
  variable: { letter: 'V', label: 'Variable', heading: 'Variables' },
};

// Index line labels without treating examples in comments or strings as declarations.
const pawnNonCode = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\^[^\r\n]|[^"^\r\n])*"|'(?:\^[^\r\n]|[^'^\r\n])*'/g;
const cppNonCode = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'/g;

export function sourceLineKinds(source, language, parser) {
  const code = source.replace(language === 'pawn' ? pawnNonCode : cppNonCode, token => token.replace(/[^\r\n]/g, ' '));
  let inEnum = false;
  return code.split(/\r\n?|\n/).map(text => {
    const line = text.trim();
    if (/^#\s*define\s+[A-Za-z_]\w*/.test(line)) return 'macro';
    if (language === 'pawn') {
      const kind = /^(native|stock|forward|public)\s+(?:[A-Za-z_]\w*:)?[A-Za-z_]\w*\s*\(/.exec(line)?.[1];
      if (kind) return kind;
      if (/^(?:(?:new|static|stock)\s+)?const\s+(?:[A-Za-z_]\w*:)?[A-Za-z_]\w*\s*(?:\[|=|;)/.test(line)) return 'constant';
    }
    if (parser === 'metamod' && /^C_DLLEXPORT\s+[^()]+\b[A-Za-z_]\w*\s*\(/.test(line)) return 'function';
    if (/^(?:typedef\s+)?enum(?:\s+[A-Za-z_]\w*:?)?\s*\{/.test(line)) {
      inEnum = !line.includes('}');
      return 'enum';
    }
    if (inEnum && line.includes('}')) inEnum = false;
    if (inEnum && /^[A-Za-z_]\w*\s*(?:[=,]|$)/.test(line)) return 'constant';
  });
}
