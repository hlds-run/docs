// ham_const.inc predates the usual @param/@return syntax. Keep fields separate
// without guessing a callback signature from ExecuteHam's different ABI.
const fieldKeys = {
  description: 'description',
  'forward param': 'forward',
  'forward params': 'forward',
  'return type': 'returns',
  'execute param': 'execute',
  'execute params': 'execute',
};

function callParts(value) {
  const match = /^(\w+)\s*\(([\s\S]*)\)\s*;?$/.exec(value ?? '');
  if (!match) return null;
  let quote = null;
  let escaped = false;
  const stack = [];
  const closes = { '(': ')', '[': ']', '{': '}' };
  const args = [];
  let start = 0;
  const text = match[2];
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '^' || char === '\\') escaped = true;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (Object.hasOwn(closes, char)) stack.push(closes[char]);
    else if (')]}'.includes(char)) {
      if (stack.pop() !== char) return null;
    } else if (char === ',' && stack.length === 0) {
      args.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (quote || stack.length) return null;
  if (start || text.trim()) args.push(text.slice(start).trim());
  return args.some(arg => !arg) ? null : { name: match[1], args };
}

const bareParam = param => param.replace(/^(?:const\s+)?(?:\w+:\s*)?&?/, '')
  .replace(/\s*(?:[\[=].*)$/, '').toLowerCase();

export function parseHamDocs(documentation, hook) {
  const text = documentation ?? '';
  const markers = [...text.matchAll(/(?:^|\s)(Description|Forward\s+params?|Return\s+type|Execute\s+params?)\s*:\s*/gi)];
  if (!markers.length) return null;
  const fields = {};
  const preamble = text.slice(0, markers[0].index).trim();
  markers.forEach((marker, index) => {
    const key = fieldKeys[marker[1].toLowerCase().replace(/\s+/g, ' ')];
    const value = text.slice(marker.index + marker[0].length, markers[index + 1]?.index ?? text.length)
      .replace(/\s+/g, ' ').trim();
    if (value && value !== '-') fields[key] = value;
  });

  // One upstream signature has a redundant closing parenthesis. Normalize that
  // only when the underlying call is otherwise well-formed.
  let forward = fields.forward?.replace(/(?<=\))\.$/, '');
  let callback = callParts(forward);
  if (!callback && /\)\)\s*;?$/.test(forward ?? '')) {
    const fixed = forward.replace(/\)\)(\s*;?)$/, ')$1');
    callback = callParts(fixed);
    if (callback) forward = fixed;
  }
  const parameters = callback?.name === 'function' ? callback.args : null;
  const execute = callParts(fields.execute);
  // Drop duplicates. Also don't repeat upstream copy/paste mistakes: certain
  // examples reference the wrong hook or omit the required entity argument.
  const usableExample = execute?.name === 'ExecuteHam' && execute.args[0] === hook
    && bareParam(execute.args[1] ?? '') === 'this';
  const executesDifferently = !parameters || execute?.args.length !== parameters.length + 1
    || parameters.some((param, index) => {
      const arg = execute.args[index + 1];
      if (bareParam(param) !== bareParam(arg)) return true;
      // Execute examples sometimes omit tags and array sizes. Keep any
      // explicit difference in a tag or shape given by upstream.
      const shape = value => value.replace(/^const\s+/, '').split('=')[0].replace(/\s+/g, '').toLowerCase();
      return /[:[\]&]/.test(arg) && shape(param) !== shape(arg);
    });
  return {
    description: [preamble, fields.description].filter(Boolean).join(' ') || null,
    parameters,
    forward: parameters ? null : forward ?? null,
    returns: fields.returns?.replace(/(?:;\.?|(?<!\.)\.)$/, '') ?? null,
    execute: usableExample && executesDifferently ? fields.execute : null,
  };
}
