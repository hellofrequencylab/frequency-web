// LIVE-4556. Check both ends of the console entry and the lifetime of the chat.
// Run the corresponding component test for actual interactions and redraws.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (file) => readFileSync(file, 'utf8')
const shell = read('components/frequency/admin/admin-shell.tsx')
const dock = read('components/vera/vera-launcher.tsx')
assert.match(shell, /withinMain && <AskVeraButton[\s\S]*?Ask Vera<\/span><\/AskVeraButton>/, 'The member console needs a working entry')
assert.match(read('components/frequency/members/messages/ask-vera-button.tsx'), /new Event\('open-vera'\)/)
assert.match(dock, /addEventListener\('open-vera', onOpenVera\)/)
assert.match(read('app/(main)/layout.tsx'), /<VeraLauncherSlot key=\{profile.id\}/, 'A new member must start with a fresh panel')
assert.match(dock, /<Activity\s+key=\{spaceSlugFromPath\(pathname\) \?\? ''\}\s+mode=\{!helpOpen && tab === 'vera' \? 'visible' : 'hidden'\}>\s*<div[^>]*>\s*<VeraChat\b/, 'A hidden Vera chat should survive only within the same Space')
console.log('The console reaches Vera and the chat is isolated by member and Space.')
