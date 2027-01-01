// Adds "index<TAB>translation" lines from the given files to the Portuguese dictionary.
const fs = require("fs")
const keys = JSON.parse(fs.readFileSync("scripts/i18n/keys.json", "utf8"))
const dict = JSON.parse(fs.readFileSync("src/locales/pt-PT.json", "utf8"))
for (const file of process.argv.slice(2)) {
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^(\d+)[\t|](.*)$/)
    if (m && m[2] && keys[m[1]] !== undefined) dict[keys[m[1]]] = m[2].replace(/\\n/g, "\n")
  }
}
fs.writeFileSync("src/locales/pt-PT.json", JSON.stringify(dict, null, 2) + "\n")
console.log("translated:", Object.keys(dict).length, "of", keys.length)
