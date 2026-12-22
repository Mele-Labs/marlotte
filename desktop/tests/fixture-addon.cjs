'use strict'
// No enrollment. Even a getter or constructor call during inspection is a bug.
function fixture() {
  const addon = { takeDesktop() { throw Error('consumed') } }
  for (const [name, methods] of Object.entries({
    NativeCrew: 'matches checkDesktop prepare interrupted reserveOpenings pendingDecisions firstMate engineer register cancel',
    Launch: 'identity recordProcess activate invalidate present finish threads revokeThreads',
    Sheet: 'display answer', Decision: 'display acknowledge', ExitProbe: 'cancel confirmExit',
    SessionThreads: 'holder conversation openThread',
    ThreadEndpoint: 'identity listing readPage pendingPosts acknowledgePost lookup post begin',
    Opening: 'cancel open', Feed: 'identity close next',
  })) {
    addon[name] = class { constructor() { throw Error('constructed') } }
    for (const method of methods.split(' ')) addon[name].prototype[method] = () => { throw Error('called') }
  }
  Object.defineProperty(addon.ExitProbe.prototype,'group',{ configurable:true, get() { throw Error('read') } })
  return addon
}
module.exports = { fixture }
