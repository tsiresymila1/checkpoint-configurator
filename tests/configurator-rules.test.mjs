import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate } from '../src/features/system-configurator/domain/evaluate.ts'
import { applyChanges, listParameters, reviewConfiguration } from '../src/features/system-configurator/agents/tools.ts'

const skus = [{ id: 'A', name: 'A', l: 48, w: 40, h: 60, wt: 1800 }]
const run = (config = {}) => evaluate({ rulesVer: 3, deckVer: 2, skuIds: ['A'], ...config }, skus)

test('RediRack beams sit on multiples of 3 in, teardrop on multiples of 2 in', () => {
  for (const [slot, pitch] of [['redirack', 3], ['teardrop', 2]]) {
    const { derived } = run({ slot, levels: 3, levelOpen: [64.2] })
    for (const level of derived.levels.slice(1)) assert.equal(level.top % pitch, 0, `${slot}: ${level.top}`)
  }
})

test('two 40 in pallets take a standard 96 in beam, not 91 or 92', () => {
  assert.equal(run().derived.beamLength, 96)
})

test('a structural frame takes its own connection, bracing and bolts; a roll-form beam on it is a hybrid', () => {
  const { config, derived, bom } = run({ postType: 'struct', braceSec: 'channel', braceConn: 'bolted', safety: 'drop', slot: 'redirack', profile: '3.25x3' })
  assert.deepEqual([config.slot, config.braceSec, config.braceConn, config.safety, config.connector, config.profile], ['bolted', 'angle', 'welded', 'bolts', 'bolted', 'C4'])
  assert.equal(derived.hybrid, true)
  assert.ok(bom.some((r) => r.item === 'Beam connection bolts + nuts'))
  assert.ok(!bom.some((r) => /safety pin/i.test(r.item)))
})

test('in-step bars need a step beam, a C beam takes bolted bars', () => {
  assert.equal(run({ beamType: 'box', barStyle: 'instep' }).config.barStyle, 'universal')
  assert.equal(run({ beamType: 'step', barStyle: 'instep' }).config.barStyle, 'instep')
  assert.equal(run({ beamType: 'cchan', barStyle: 'universal' }).config.barStyle, 'bolted')
})

test('a tall single row is tied over the load, a back-to-back rack never', () => {
  const tall = run({ levels: 3, frameD: 42 })
  assert.equal(tall.derived.tie, true)
  assert.ok(tall.derived.H >= tall.derived.topOfLoad + 6)
  assert.equal(run({ levels: 3, rowType: 'b2b' }).derived.tie, false)
  assert.equal(run({ levels: 1 }).derived.tie, false)
})

test('flush frames stop at the top beam, on an end bay too', () => {
  const { derived } = run({ levels: 1, topExt: 0, bayType: 'left' })
  assert.equal(derived.H, derived.levels[1].top)
  assert.equal(derived.Hend, derived.H)
})

test('the row-end frame goes up to the load even when the frame height is typed', () => {
  const { derived } = run({ levels: 3, rowType: 'b2b', topExt: 0, bayType: 'left', endFrame: 'load', frameH: 240 })
  assert.equal(derived.Hmid, 240)
  assert.ok(derived.Hend >= derived.topOfLoad && derived.Hend > 240, String(derived.Hend))
})

test('a chosen brace spacing is kept centre to centre', () => {
  assert.equal(run({ panel: 30, frameH: 240 }).derived.bl.ph, 30)
})

test('a load above the building clear height fails; without a known height nothing is said', () => {
  const config = { rulesVer: 3, deckVer: 2, skuIds: ['A'], levels: 3 }
  const roof = (clearHeightIn) => evaluate(config, skus, { clearHeightIn }).checks.filter((c) => /clear height/.test(c.t))
  const { topOfLoad } = run({ levels: 3 }).derived
  assert.deepEqual(roof(topOfLoad - 1).map((c) => c.s), ['bad'])
  assert.deepEqual(roof(topOfLoad + 60).map((c) => c.s), ['ok'])
  assert.deepEqual(roof(0), [])
  assert.equal(reviewConfiguration(config, skus, { clearHeightIn: topOfLoad - 1 }).verdict, 'fail')
})

test('an older save keeps working: Ready Rack and "no tie" come to the current rules', () => {
  const { config } = evaluate({ slot: 'readyrack', tie: 'none', connector: 'bracket', postType: 'struct', profile: '4x4' }, skus)
  assert.deepEqual([config.slot, config.tie, config.profile], ['bolted', 'auto', 'C4'])
})

test('the agents only change what they decide, and never an incompatible choice', () => {
  assert.equal(listParameters({}, skus).find((f) => f.key === 'postType').owner, 'engineering')
  const design = applyChanges('design', {}, skus, [{ key: 'levels', value: 3, reason: '' }, { key: 'postType', value: 'struct', reason: '' }])
  assert.equal(design.config.levels, 3)
  assert.equal(design.config.postType, 'roll')
  assert.equal(design.rejected.length, 1)
  const engineering = applyChanges('engineering', {}, skus, [{ key: 'safety', value: 'bolts', reason: '' }])
  assert.equal(engineering.rejected[0].why, 'structural posts only')
  assert.ok(['pass', 'fail', 'needs_review'].includes(reviewConfiguration({}, skus).verdict))
})

test('an end bay with a taller row-end frame lists two frame types', () => {
  const { derived, bom } = run({ levels: 1, bayType: 'left', endFrame: 'load' })
  assert.ok(derived.frameHeights[0] > derived.frameHeights[1])
  assert.equal(bom.filter((r) => r.item === 'Posts').length, 2)
  assert.equal(bom.filter((r) => r.item === 'Posts').reduce((n, r) => n + r.qty, 0), 4)
})

test("the maker's beam capacity replaces the assumed one", () => {
  assert.ok(run({ beamCapacity: 3000 }).checks.some((c) => c.s === 'bad' && c.t.includes("maker's capacity 3,000 lb")))
})

test('the DXF holds the parts in inches, Z up, without what is only on screen', async () => {
  const THREE = await import('three')
  const { toDXF } = await import('../src/features/system-configurator/cad-export.ts')
  const scene = new THREE.Group()
  const post = new THREE.Mesh(new THREE.BoxGeometry(3, 100, 3))
  post.position.y = 50
  post.userData.part = { type: 'frame' }
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
  ghost.userData.noPick = true
  scene.add(post, ghost)
  const lines = toDXF(scene).split('\n')
  assert.equal(lines.filter((l) => l === '3DFACE').length, 12)
  assert.ok(lines.includes('RACK-FRAMES'))
  assert.equal(Math.max(...lines.filter((_, i) => lines[i - 1] === '30').map(Number)), 100)
  assert.equal(lines.at(-2), 'EOF')
})

test('each system has its own connector: hooks, rivets or bolts', () => {
  const of = (patch) => run(patch).derived.bracket
  const count = (b, type) => b.marks.filter((m) => m.type === type).length
  const redi = of({ postType: 'roll', slot: 'redirack' })
  assert.equal(count(redi, 'tab'), 3)
  assert.deepEqual(redi.marks.filter((m) => m.type === 'tab').map((m) => +m.y.toFixed(1)), [1.9, 4.9, 7.9])
  assert.equal(count(of({ postType: 'roll', slot: 'teardrop' }), 'rivet'), 3)
  const struct = of({ postType: 'struct' })
  assert.equal(count(struct, 'bolt'), 2)
  assert.ok(struct.marks.every((m, i) => i === 0 || m.y - struct.marks[i - 1].y === 1))
  assert.equal(count(struct, 'pin') + count(struct, 'lock'), 0)
})

test('the two bolts of a structural beam always face holes punched every 3" in the post', async () => {
  const { connectorSpec, POST_HOLES } = await import('../src/features/system-configurator/domain/connector.ts')
  for (const top of [60, 61, 62, 63]) {
    const c = connectorSpec('bolted', 4, 'none', top)
    const heights = c.marks.filter((m) => m.type === 'bolt').map((m) => top + c.over - m.y)
    assert.equal(heights.length, 2)
    for (const h of heights) assert.equal((h - 0.25) % POST_HOLES.bolted, 0)
  }
})

test('a flush frame and a too short typed height raise no false alarm', () => {
  const bad = (patch) => run(patch).checks.filter((c) => c.s === 'bad' && /frame height|Beam level/i.test(c.t))
  assert.equal(bad({ topExt: 0 }).length, 0)
  const short = bad({ frameH: 96 })
  assert.equal(short.length, 1)
  assert.ok(short[0].t.includes('raised'))
})

test('the last choice made applies and the settings it contradicts follow it', async () => {
  const { chosen } = await import('../src/features/system-configurator/domain/compatibility.ts')
  const { migrate } = await import('../src/features/system-configurator/domain/config.ts')
  const S = migrate({ skuIds: ['A'], frameH: 228 })
  chosen(S, 'topExt', 12)
  assert.equal(S.frameH, 'auto', 'an extension asked for replaces a typed height')
  chosen(S, 'bayType', 'left')
  assert.equal(S.endFrame, 'load', 'a row-end frame goes up to the load unless told otherwise')
  chosen(S, 'bayType', 'middle')
  assert.equal(S.endFrame, 'same')
})

test('the row-end frame can have a height of its own, without moving the other frames', () => {
  const base = run({ levels: 2, bayType: 'left', endFrame: 'load', frameH: 168 }).derived
  const fixed = run({ levels: 2, bayType: 'left', endFrame: 'fixed', endFrameH: 300, frameH: 168 }).derived
  assert.equal(fixed.frameHeights[0], 300)
  assert.equal(fixed.frameHeights[1], base.frameHeights[1], 'the other frame keeps its height')
  assert.ok(base.frameHeights[0] >= base.topOfLoad)
  // below the top beam, a frame is raised to hold it
  assert.ok(run({ levels: 2, bayType: 'right', endFrame: 'fixed', endFrameH: 72 }).derived.frameHeights[1] >= 100)
  assert.ok(run({ levels: 2, bayType: 'left', endFrame: 'fixed', endFrameH: 150, frameH: 'auto' }).checks.some((c) => c.s === 'warn' && /row-end frame/.test(c.t)))
})

test('a typed frame height is checked against the frames it is for, not against the row end', () => {
  const need = run({ levels: 2, bayType: 'left', endFrame: 'load', frameH: 'auto' }).derived
  const typed = Math.ceil((need.frameHeights[1]) / 12) * 12
  const { checks, derived } = run({ levels: 2, bayType: 'left', endFrame: 'load', frameH: typed })
  assert.ok(derived.frameHeights[0] > typed || derived.frameHeights[0] >= need.topOfLoad)
  assert.ok(!checks.some((c) => c.s === 'bad' && /Frame height/.test(c.t)), JSON.stringify(checks.filter((c) => c.s === 'bad')))
})

test('an agent that changes the bay type gets the row-end frame that goes with it', () => {
  const { config } = applyChanges('design', { skuIds: ['A'] }, skus, [{ key: 'bayType', value: 'right' }])
  assert.equal(config.endFrame, 'load')
})

test('a too short typed height raises each frame to its own need, not to the row end', () => {
  const auto = run({ levels: 2, bayType: 'left', endFrame: 'load', frameH: 'auto' }).derived
  const short = run({ levels: 2, bayType: 'left', endFrame: 'load', frameH: 72 }).derived
  assert.deepEqual(short.frameHeights, auto.frameHeights)
})

test('the automatic frame depth is a standard one the pallet allows, and raises no alarm', () => {
  const shallow = [{ ...skus[0], l: 39.4, w: 39.4 }]
  const { derived, checks } = evaluate({ skuIds: ['A'], frameD: 'auto' }, shallow, {})
  assert.equal(derived.palletDepthMin, 39.4)
  assert.equal(derived.Dp, 36)
  assert.equal(derived.frameDAdjusted, false)
  assert.ok(!checks.some((c) => /Frame depth/.test(c.t)))
  // a depth too great (42 in is the saved default) is brought back to a standard one, and said
  assert.equal(evaluate({ skuIds: ['A'], frameD: 42 }, shallow, {}).derived.Dp, 36)
})
