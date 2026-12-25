'use strict'
// The permissions on a Codex command line, as `config/read` gives them back. Only the form launch.cjs writes is read.
module.exports = args => {
  const set = name => args.find(a => a.startsWith(name + '='))?.slice(name.length + 1)
  return { default_permissions: set('default_permissions') && JSON.parse(set('default_permissions')), permissions: Object.fromEntries(args.flatMap(a => {
    const m = /^permissions\.([\w-]+)=\{extends=(".*?"),filesystem=\{(.*)\}\}$/.exec(a)
    return m ? [[m[1], { description: null, extends: JSON.parse(m[2]), filesystem: { glob_scan_max_depth: null, ...JSON.parse('{' + m[3].replace(/"="(deny|read|write)"/g, '":"$1"') + '}') }, network: null }]] : []
  })) }
}
