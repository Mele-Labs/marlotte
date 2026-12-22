'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { checkAddon } = require('../crew-startup.cjs')

const { fixture } = require('./fixture-addon.cjs')
const refused = a => assert.throws(() => checkAddon(a), /Crew package unavailable/)

test('inspection consumes no service, getter or session', () => checkAddon(fixture()))
test('all session and thread operations are required before enrollment', () => {
  for (const [name,type] of Object.entries(fixture())) {
    if (name === 'takeDesktop') continue
    for (const key of Object.getOwnPropertyNames(type.prototype).filter(k => k !== 'constructor')) {
      const a = fixture()
      delete a[name].prototype[key]
      refused(a)
    }
  }
})
test('an unrelated export, inherited method or accessor cannot fill a slot', () => {
  const a = fixture()
  refused({ ...a, extra() {} })
  const launch = a.Launch.prototype
  Object.setPrototypeOf(launch, { threads() {} })
  delete launch.threads
  refused(a)
  Object.defineProperty(launch, 'threads', { get() { throw Error('read') } })
  refused(a)
})
test('chart and dismissal must be complete when present', () => {
  const a = fixture(), n = a.NativeCrew.prototype
  n.readStructure = () => {}
  refused(a)
  n.saveStructure = () => {}
  checkAddon(a)
  n.reviewHolder = () => {}
  refused(a)
  n.releaseHolder = () => {}
  checkAddon(a)
  delete n.readStructure
  delete n.saveStructure
  refused(a)
})

test('the optional connection check must be an own method, never a getter', () => {
  const a = fixture(), n = a.NativeCrew.prototype
  Object.setPrototypeOf(n,{ messagingConnections() {} })
  refused(a)
  n.messagingConnections = () => {}
  checkAddon(a)
  Object.defineProperty(n,'messagingConnections',{get(){ throw Error('read') }})
  refused(a)
})

test('comparison requires two own methods without invoking getters', () => {
  const a = fixture(), n = a.NativeCrew.prototype
  n.reviewMessaging = () => {}
  refused(a)
  n.answerMessaging = () => {}
  checkAddon(a)
  Object.defineProperty(n,'reviewMessaging',{get() { throw Error('read') }})
  refused(a)
})

test('the disposable restrictions interface is a complete pair of own methods', () => {
  const a = fixture(), n = a.NativeCrew.prototype
  n.reviewLimits = () => {}
  refused(a)
  n.answerLimits = () => {}
  checkAddon(a)
  Object.defineProperty(n,'answerLimits',{get() { throw Error('read') }})
  refused(a)
})
