import { createHash } from 'node:crypto';
import Parser from 'tree-sitter';
import cpp from 'tree-sitter-cpp';

const parser = new Parser();
parser.setLanguage(cpp);

const containers = new Set(['namespace_definition', 'preproc_if', 'preproc_ifdef', 'preproc_else', 'preproc_elif']);
const types = new Set(['class_specifier', 'struct_specifier', 'enum_specifier']);
const declarations = new Set(['declaration', 'field_declaration', 'function_definition', 'type_definition', 'alias_declaration']);
const identifiers = new Set(['identifier', 'field_identifier', 'type_identifier', 'destructor_name', 'operator_name']);
const compact = text => text.replace(/\s+/g, ' ').trim();

function declaratorName(node) {
  while (node) {
    if (identifiers.has(node.type) || node.type === 'qualified_identifier') return node;
    node = node.childForFieldName('declarator') ?? (
      ['parenthesized_declarator', 'reference_declarator'].includes(node.type) ? node.namedChild(0) : null
    );
  }
  return null;
}

function parameterType(parameter) {
  const name = declaratorName(parameter.childForFieldName('declarator'));
  const defaultValue = parameter.childForFieldName('default_value');
  const end = defaultValue ? parameter.text.lastIndexOf('=', defaultValue.startIndex - parameter.startIndex) : parameter.text.length;
  if (!name) return compact(parameter.text.slice(0, end));
  const start = name.startIndex - parameter.startIndex;
  return compact(parameter.text.slice(0, start) + parameter.text.slice(start + name.text.length, end));
}

export function parseCpp(source, path, { internalDefines = [], structuralSource = source, publicSymbols } = {}) {
  const selected = publicSymbols?.[path];
  const root = parser.parse(structuralSource, null, { bufferSize: source.length * 2 + 1024 }).rootNode;
  const records = [];
  const diagnostics = [];
  const lineOf = node => node.startPosition.row + 1;
  const report = (node, reason) => diagnostics.push(`${path}:${lineOf(node)}: ${reason}`);
  const occurrences = new Set();
  const slug = value => value.replace(/(^|::)~/g, '$1destructor-').replace(/::/g, '--').replace(/[^\w-]/g, '-');

  function add(node, title, kind, scopes, { end = node.endIndex, identity, names = [], aggregate = false } = {}) {
    if (selected && !selected.includes(scopes[0] ?? title)) return;
    const qualified = [...scopes, title].join('::');
    const suffix = identity === undefined ? '' : '-' + createHash('sha256').update(identity).digest('hex').slice(0, 12);
    const id = slug(qualified) + suffix;
    // A symbol can be declared before its inline definition or repeated in a conditional branch.
    const signature = source.slice(node.startIndex, end).trimEnd();
    const key = id + '\0' + signature;
    if (occurrences.has(key)) return;
    occurrences.add(key);
    const endLine = lineOf(node) + signature.split('\n').length - 1;
    const previous = node.previousNamedSibling;
    const documentation = previous?.type === 'comment' && (previous.text.startsWith('///') || (aggregate && previous.text.startsWith('//'))) &&
      previous.endPosition.row === node.startPosition.row - 1 ? previous.text.replace(/^\/\/[!/]*\s*/, '').trim() : null;
    records.push({
      id, identity, name: qualified, kind, signature, ...(aggregate ? { aggregate } : {}), location: { path, line: lineOf(node), endLine },
      documentation, params: names.map(name => ({ name, description: null })),
      returns: null, deprecation: null,
    });
  }

  function walk(nodes, scopes = [], access = 'public') {
    for (const node of nodes) {
      if (node.type === 'access_specifier') {
        access = node.text;
        continue;
      }
      if (node.type === 'namespace_definition') {
        const name = node.childForFieldName('name')?.text;
        if (name) walk(node.childForFieldName('body').namedChildren, [...scopes, name]);
        continue;
      }
      if (containers.has(node.type)) {
        const condition = node.childForFieldName('condition') ?? node.childForFieldName('name');
        // These build flags expose internal declarations only when compiling the SDK itself.
        const directive = node.firstChild.text;
        if (condition && internalDefines.includes(condition.text)) {
          const alternative = node.childForFieldName('alternative');
          if (directive === '#ifndef') walk(node.namedChildren.filter(child => child.id !== condition?.id && child.id !== alternative?.id), scopes, access);
          else if (alternative) walk(alternative.namedChildren, scopes, access);
        } else {
          walk(node.namedChildren.filter(child => child.id !== condition?.id), scopes, access);
        }
        continue;
      }
      if (access !== 'public') continue;

      const item = node.type === 'template_declaration' ? node.namedChildren.at(-1) : node;
      if (item.hasError) {
        report(item, 'unsupported C++ syntax');
        continue;
      }
      if (types.has(item.type)) {
        const body = item.childForFieldName('body');
        const name = item.childForFieldName('name')?.text;
        if (!body || !name) continue;
        if (item.type === 'enum_specifier') {
          add(node, name, 'enum', scopes, { aggregate: true });
        } else {
          const struct = item.type === 'struct_specifier';
          const semicolon = item.nextSibling?.type === ';' ? item.nextSibling : null;
          add(node, name, 'type', scopes, struct ? { aggregate: true, end: semicolon?.endIndex ?? node.endIndex } : { end: body.startIndex });
          walk(body.namedChildren, [...scopes, name], item.type === 'struct_specifier' ? 'public' : 'private');
        }
      } else if (item.type === 'preproc_def' || item.type === 'preproc_function_def') {
        const name = item.childForFieldName('name')?.text;
        if (name) add(node, name, 'macro', scopes);
      } else if (declarations.has(item.type)) {
        if (item.childForFieldName('type')?.type === 'qualified_identifier' && !item.childForFieldName('declarator')) continue;
        const declarators = item.childrenForFieldName('declarator');
        if (item.type === 'type_definition' || item.type === 'alias_declaration') {
          const name = item.childForFieldName('name')?.text ?? declaratorName(declarators[0])?.text;
          if (name && declarators.length <= 1) {
            if (selected && !selected.includes(scopes[0] ?? name)) continue;
            const type = item.childForFieldName('type');
            const body = type?.childForFieldName('body');
            add(node, name, type?.type === 'enum_specifier' ? 'enum' : 'type', scopes, {
              aggregate: Boolean(body && ['enum_specifier', 'struct_specifier'].includes(type.type)),
            });
            if (body && type.type === 'struct_specifier') walk(body.namedChildren, [...scopes, name]);
          }
          else report(node, 'unsupported C++ type alias');
          continue;
        }
        if (!declarators.length) continue;
        if (declarators.length > 1) {
          report(node, 'multiple C++ declarators in one declaration');
          continue;
        }
        const declarator = declarators[0];
        const identifier = declaratorName(declarator);
        // Out-of-class definitions repeat declarations that are already cataloged under their class.
        if (identifier?.type === 'qualified_identifier') continue;
        const name = identifier?.text;
        if (!name) {
          report(node, 'unsupported C++ declarator');
          continue;
        }
        const call = declarator.type === 'function_declarator' ? declarator : declarator.descendantsOfType('function_declarator')[0];
        const parameters = call?.childForFieldName('parameters');
        const pointer = call?.childForFieldName('declarator')?.type === 'parenthesized_declarator';
        const kind = parameters && !pointer ? 'function' : scopes.length ? 'member' : 'variable';
        const end = item.namedChildren.find(child => ['compound_statement', 'field_initializer_list'].includes(child.type))?.startIndex;
        const args = parameters?.namedChildren.filter(child => child.type !== 'comment') ?? [];
        const qualifiers = call?.namedChildren.filter(child => ['type_qualifier', 'ref_qualifier'].includes(child.type)).map(child => child.text) ?? [];
        const identity = kind === 'function'
          ? (args.map(parameterType).join(',') + ' ' + qualifiers.join(' ')).match(/[A-Za-z_0-9]+|[^\s]/g)?.join(' ') ?? ''
          : undefined;
        add(node, name, kind, scopes, { end, identity,
          names: args.map(arg => declaratorName(arg.childForFieldName('declarator'))?.text).filter(Boolean) });
      } else if (item.type === 'ERROR') {
        report(item, 'unrecognized C++ declaration');
      }
    }
  }

  walk(root.namedChildren);
  return { records, diagnostics };
}
