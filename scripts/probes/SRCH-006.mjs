import assert from 'node:assert/strict'
import { taskOrder, taskTerms, scoreTask } from '../../lib/apps/task-index.ts'

assert.equal(taskOrder.length,27)
const hits = q => taskOrder.filter(id=>{
  const {label,aliases} = taskTerms(id,true)
  return scoreTask(q,[label],aliases,[])>0
})
assert.deepEqual(hits('mind map maker'),['maps'])
assert.deepEqual(hits('scheduling'),['book','time'])
assert.deepEqual(hits('check-in'),['door'])
assert.deepEqual(hits('synastry'),['chart'])
assert.equal(scoreTask('Reviews',['Review payments'],[],[]),0)
assert.equal(taskTerms('chart',false).aliases.includes('synastry'),false)
