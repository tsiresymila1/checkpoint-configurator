import assert from 'node:assert/strict'
import {test} from 'node:test'
import {feet,formatFeet,formatInches,formatSqFt,inches,lengthUnit,nice,toMeters} from '../src/features/catalog/units.ts'

test('feet for what is large, inches for what is small', () => {
  assert.equal(formatFeet(6.71), '22 ft'); assert.equal(formatFeet(10), '32.8 ft'); assert.equal(formatFeet(3.4), '11.2 ft')
  assert.equal(formatInches(1.5), '59 in'); assert.equal(formatInches(1.65), '65 in')
  assert.equal(formatSqFt(620), '6,674 sq ft')
  assert.ok(Math.abs(feet(0.3048) - 1) < 1e-4); assert.ok(Math.abs(inches(0.0254) - 1) < 1e-4)
})

test('a length is read in the unit it was written in', () => {
  assert.equal(lengthUnit('ft'), 'ft'); assert.equal(lengthUnit(' Feet '), 'ft'); assert.equal(lengthUnit('in.'), 'in')
  assert.equal(lengthUnit('inches'), 'in'); assert.equal(lengthUnit('m'), 'm'); assert.equal(lengthUnit('mm'), 'mm'); assert.equal(lengthUnit('kg'), null); assert.equal(lengthUnit(''), null)
  assert.ok(Math.abs(toMeters(36, 'in') - 0.9144) < 1e-9); assert.ok(Math.abs(toMeters(10, 'ft') - 3.048) < 1e-9); assert.equal(toMeters(2500, 'mm'), 2.5)
})

test('numbers keep one decimal at most', () => {
  assert.equal(nice(12.34), '12.3'); assert.equal(nice(12), '12'); assert.equal(nice(1250.4), '1,250')
})
