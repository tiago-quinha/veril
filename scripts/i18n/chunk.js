// Prints untranslated sentences as "index<TAB>sentence", from a given index.
const fs = require("fs")
const keys = JSON.parse(fs.readFileSync("scripts/i18n/keys.json", "utf8"))
const done = JSON.parse(fs.readFileSync("src/locales/pt-PT.json", "utf8"))
const [from = 0, to = keys.length] = process.argv.slice(2).map(Number)
keys.slice(from, to).forEach((k, i) => { if (!(k in done)) console.log(from + i + "\t" + k.replace(/\n/g, "\\n")) })
