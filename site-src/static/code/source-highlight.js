const LANGUAGE_BY_EXTENSION = { go: "go", py: "python", sh: "bash", mod: "gomod" };

const GO_KEYWORDS = new Set([
  "break", "case", "chan", "const", "continue", "default", "defer", "else", "fallthrough", "for", "func", "go",
  "goto", "if", "import", "interface", "map", "package", "range", "return", "select", "struct", "switch", "type", "var",
]);
const GO_BUILTINS = new Set([
  "any", "bool", "byte", "complex128", "complex64", "error", "float32", "float64", "int", "int16", "int32", "int64",
  "int8", "rune", "string", "uint", "uint16", "uint32", "uint64", "uint8", "uintptr", "true", "false", "nil", "iota",
  "append", "cap", "clear", "close", "copy", "delete", "len", "make", "max", "min", "new", "panic", "print", "println",
  "recover",
]);
const PYTHON_KEYWORDS = new Set([
  "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except",
  "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise",
  "return", "try", "while", "with", "yield",
]);
const PYTHON_BUILTINS = new Set([
  "True", "False", "None", "self", "dict", "enumerate", "int", "len", "list", "next", "open", "print", "range", "set",
  "sorted", "str", "tuple", "zip",
]);
const BASH_KEYWORDS = new Set([
  "case", "do", "done", "elif", "else", "esac", "exit", "export", "fi", "for", "function", "if", "in", "local",
  "return", "set", "shift", "then", "until", "while",
]);
const BASH_BUILTINS = new Set(["cd", "echo", "printf", "read", "source", "test", "trap"]);
const GOMOD_KEYWORDS = new Set(["module", "go", "require", "replace", "exclude", "retract", "toolchain", "indirect"]);

const TOKEN_PATTERNS = {
  go: /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<string>"(?:[^"\\\n]|\\.)*"|`[^`]*`|'(?:[^'\\\n]|\\.)*')|(?<number>\b0[xX][\da-fA-F_]+\b|\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(?<word>[A-Za-z_]\w*)/g,
  python: /(?<comment>#[^\n]*)|(?<string>[rbf]{0,2}(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'))|(?<decorator>@[A-Za-z_][\w.]*)|(?<number>\b\d[\d_]*(?:\.\d+)?\b)|(?<word>[A-Za-z_]\w*)/g,
  bash: /(?<comment>(?<=^|\s)#[^\n]*)|(?<string>"(?:[^"\\]|\\.)*"|'[^']*')|(?<variable>\$\{[^}\n]*\}|\$[\w@#?*!-])|(?<flag>(?<=\s)--?[A-Za-z][\w-]*)|(?<number>\b\d+\b)|(?<word>[A-Za-z_][\w-]*)/g,
  gomod: /(?<comment>\/\/[^\n]*)|(?<string>"(?:[^"\\\n]|\\.)*")|(?<version>\bv\d[\w.+-]*)|(?<word>[A-Za-z_][\w./-]*)/g,
};

const WORD_CLASSIFIERS = {
  go: (word, nextCharacter) => classifyWord(word, nextCharacter, GO_KEYWORDS, GO_BUILTINS),
  python: (word, nextCharacter) => classifyWord(word, nextCharacter, PYTHON_KEYWORDS, PYTHON_BUILTINS),
  bash: (word) => (BASH_KEYWORDS.has(word) ? "keyword" : BASH_BUILTINS.has(word) ? "builtin" : null),
  gomod: (word) => (GOMOD_KEYWORDS.has(word) ? "keyword" : null),
};

export function languageOfPath(path) {
  const extension = path.split(".").pop().toLowerCase();
  return LANGUAGE_BY_EXTENSION[extension] ?? null;
}

export function linesOf(content) {
  return content.replace(/\r?\n$/, "").split(/\r?\n/);
}

export function highlightLines(source, language) {
  const tokens = TOKEN_PATTERNS[language] ? tokenize(source, language) : [{ kind: null, text: source }];
  return splitTokensIntoLines(tokens);
}

function tokenize(source, language) {
  const pattern = new RegExp(TOKEN_PATTERNS[language].source, TOKEN_PATTERNS[language].flags);
  const tokens = [];
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index > cursor) tokens.push({ kind: null, text: source.slice(cursor, match.index) });
    const nextCharacter = source[match.index + match[0].length];
    tokens.push({ kind: kindOfMatch(match, language, nextCharacter), text: match[0] });
    cursor = match.index + match[0].length;
  }
  if (cursor < source.length) tokens.push({ kind: null, text: source.slice(cursor) });
  return tokens;
}

function kindOfMatch(match, language, nextCharacter) {
  const [groupName] = Object.entries(match.groups).find(([, value]) => value !== undefined);
  if (groupName !== "word") return groupName;
  return WORD_CLASSIFIERS[language](match[0], nextCharacter);
}

function classifyWord(word, nextCharacter, keywords, builtins) {
  if (keywords.has(word)) return "keyword";
  if (builtins.has(word)) return "builtin";
  if (nextCharacter === "(") return "function";
  return null;
}

function splitTokensIntoLines(tokens) {
  const lines = [[]];
  for (const token of tokens) {
    const pieces = token.text.split(/\r?\n/);
    pieces.forEach((piece, index) => {
      if (index > 0) lines.push([]);
      if (piece) lines.at(-1).push({ kind: token.kind, text: piece });
    });
  }
  if (lines.length > 1 && lines.at(-1).length === 0) lines.pop();
  return lines;
}
