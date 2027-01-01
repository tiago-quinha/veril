// Wraps the text people read in tr(...) and lists the sentences to translate.
// Usage: node scripts/i18n/wrap.js [--write]
const ts = require("typescript")
const fs = require("fs")
const path = require("path")

const write = process.argv.includes("--write")
const ATTRS = new Set(["placeholder", "title", "aria-label", "alt", "label", "description", "subtitle", "eyebrow", "featureName", "heading", "text", "message", "hint"])
const PROPS = new Set(["label", "title", "description", "subtitle", "eyebrow", "heading", "hint", "desc", "sub", "text", "message"])
const SKIP_TAGS = new Set(["code", "pre", "style", "script"])
const keys = new Set()

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
const files = walk("src")
  .map((f) => f.replace(/\\/g, "/"))
  .filter((f) => f.endsWith(".tsx") && !f.includes("/api/") && !f.includes(".test."))

const readable = (s) => /\p{L}{2,}/u.test(s) && !/^(https?:|\/|#|\.)/.test(s.trim()) && !/^[a-z0-9_\-:.\/\[\]()%]+$/.test(s.trim())
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", middot: "·", bull: "•", mdash: "—", ndash: "–", rarr: "→", larr: "←", hellip: "…", times: "×", copy: "©", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", euro: "€" }
const decode = (s) => s.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (all, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e] ?? all))

// The text React would render for a piece of JSX text
function jsxString(raw) {
  const lines = raw.split(/\r\n|\n|\r/)
  let last = 0
  lines.forEach((l, i) => { if (/[^ \t]/.test(l)) last = i })
  let out = ""
  lines.forEach((line, i) => {
    let l = line.replace(/\t/g, " ")
    if (i !== 0) l = l.replace(/^ +/, "")
    if (i !== lines.length - 1) l = l.replace(/ +$/, "")
    if (l) out += l + (i !== last ? " " : "")
  })
  return decode(out)
}

const q = (s) => JSON.stringify(s)
const addKey = (s) => keys.add(s.trim())

for (const file of files) {
  const code = fs.readFileSync(file, "utf8")
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const edits = []
  let clash = false
  const done = new Set()

  const put = (node, text, start = node.getStart(sf), end = node.end) => {
    if (done.has(node)) return
    done.add(node)
    edits.push({ start, end, text })
  }

  const templateCall = (node) => {
    let key = node.head.text
    const vars = []
    const used = new Set()
    node.templateSpans.forEach((span, i) => {
      const src = span.expression.getText(sf)
      let name = (src.match(/[A-Za-z]+(?=\W*$)/) || [])[0] || "v" + i
      while (used.has(name)) name += i
      used.add(name)
      key += `{${name}}` + span.literal.text
      vars.push(`${name}: ${src}`)
    })
    if (!readable(key.replace(/\{\w+\}/g, ""))) return null
    addKey(key)
    return `tr(${q(key)}, { ${vars.join(", ")} })`
  }

  // Strings that are shown as they are: literals, and either side of ?: || ?? &&
  const shown = (node) => {
    if (!node) return
    if (ts.isParenthesizedExpression(node)) return shown(node.expression)
    if (ts.isConditionalExpression(node)) { shown(node.whenTrue); shown(node.whenFalse); return }
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) shown(node.right)
      if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) { shown(node.left); shown(node.right) }
      return
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (readable(node.text)) { addKey(node.text); put(node, `tr(${q(node.text)})`) }
    } else if (ts.isTemplateExpression(node)) {
      const call = templateCall(node)
      if (call) put(node, call)
    } else if (ts.isPropertyAccessExpression(node) && PROPS.has(node.name.text)) {
      put(node, `tr(${node.getText(sf)})`)
    }
  }

  const visit = (node, inFunction) => {
    if (ts.isFunctionLike(node)) inFunction = true
    if (ts.isIdentifier(node) && node.text === "tr") {
      const p = node.parent
      if ((ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p) || ts.isFunctionDeclaration(p)) && p.name === node) clash = true
    }

    // Lists declared once for the whole file are translated where they are drawn
    if (ts.isPropertyAssignment(node) && PROPS.has(node.name.getText(sf)) && ts.isStringLiteral(node.initializer) && readable(node.initializer.text)) {
      addKey(node.initializer.text)
    }

    if (inFunction) {
      if (ts.isJsxText(node)) {
        const parentTag = ts.isJsxElement(node.parent) ? node.parent.openingElement.tagName.getText(sf) : ""
        const text = jsxString(node.text)
        if (!SKIP_TAGS.has(parentTag) && readable(text.trim())) {
          addKey(text)
          put(node, `{tr(${q(text)})}`, node.pos, node.end)
        }
      } else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) {
        shown(node.expression)
      } else if (ts.isJsxAttribute(node) && ATTRS.has(node.name.getText(sf)) && node.initializer) {
        const init = node.initializer
        if (ts.isStringLiteral(init)) {
          const text = decode(init.text)
          if (readable(text)) { addKey(text); put(init, `{tr(${q(text)})}`) }
        } else if (ts.isJsxExpression(init)) shown(init.expression)
      } else if (ts.isCallExpression(node) && /^toast(\.\w+)?$/.test(node.expression.getText(sf))) {
        shown(node.arguments[0])
        const options = node.arguments[1]
        if (options && ts.isObjectLiteralExpression(options)) {
          for (const prop of options.properties) if (ts.isPropertyAssignment(prop) && prop.name.getText(sf) === "description") shown(prop.initializer)
        }
      } else if (ts.isCallExpression(node) && /\.toLocale(Date|Time)?String$/.test(node.expression.getText(sf))) {
        const locale = node.arguments[0]
        if (locale && ts.isStringLiteral(locale) && /^en-(US|GB)$/.test(locale.text)) put(locale, "getLocale()")
      }
    }
    ts.forEachChild(node, (child) => visit(child, inFunction))
  }
  visit(sf, false)

  if (clash) { console.log("skipped, already uses tr:", file); continue }
  if (!write || edits.length === 0) continue

  // An edit inside a rewritten template would be lost, so keep only the outermost
  edits.sort((a, b) => a.start - b.start || b.end - a.end)
  const kept = edits.filter((e, i) => !edits.some((o, j) => j < i && o.start <= e.start && o.end >= e.end))
  let out = code
  for (const e of kept.reverse()) out = out.slice(0, e.start) + e.text + out.slice(e.end)

  const names = [kept.some((e) => e.text.includes("tr(")) && "t as tr", kept.some((e) => e.text.includes("getLocale()")) && "getLocale"].filter(Boolean)
  const line = `import { ${names.join(", ")} } from "@/lib/i18n"` + (code.includes("\r\n") ? "\r\n" : "\n")
  // After the last import, so "use client" stays first
  const parsed = ts.createSourceFile(file, out, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const imports = parsed.statements.filter(ts.isImportDeclaration)
  let at = imports.length ? imports[imports.length - 1].end : 0
  at = out.indexOf("\n", at) + 1
  out = out.slice(0, at) + line + out.slice(at)
  fs.writeFileSync(file, out)
}

fs.writeFileSync("scripts/i18n/keys.json", JSON.stringify([...keys].sort(), null, 0))
console.log("sentences:", keys.size, "chars:", [...keys].join("").length)
