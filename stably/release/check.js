// Run by the release workflow with the Electron it has just built: electron check.js 45.8.2
const { electron, compositorAnimationOffload } = process.versions
const ok = electron === process.argv.at(-1) && compositorAnimationOffload === '1'
console.log(`Electron ${electron}, compositorAnimationOffload: ${compositorAnimationOffload}`)
process.exit(ok ? 0 : 1)
