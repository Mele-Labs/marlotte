'use strict'
// Marlotte's own tools, as Codex takes them. They are an MCP server that answers one message at a time (tools-main.cjs).
// Codex calls them over the pipe it already has, so nothing else is started and no other program can ask.
//
// A session keeps the tools it was started with. One that is gone since says so when it is called.
function toolbox(tools) {
  let n = 0
  async function ask(method, params) {
    const reply = await tools.answer({ jsonrpc: '2.0', id: ++n, method, params })
    if (reply?.error) throw Error(reply.error.message)
    return reply?.result
  }
  const part = c => c.type === 'image' ? { type: 'inputImage', imageUrl: `data:${c.mimeType};base64,${c.data}` } : { type: 'inputText', text: c.text ?? `[${c.type}]` }
  return {
    instructions: async () => tools ? (await ask('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'marlotte', version: '1' } })).instructions : undefined,
    offered: async () => tools ? [{ type: 'namespace', name: 'marlotte', description: 'Marlotte’s own tools, for the Ship you work in.',
      tools: (await ask('tools/list', {})).tools.map(({ name, description, inputSchema }) => ({ type: 'function', name, description, inputSchema })) }] : [],
    // Never fails: Codex waits for an answer to each.
    async call({ tool, arguments: input }) {
      if (!tools) return { success: false, errorMessage: 'Marlotte’s tools aren’t available in this conversation.' }
      try {
        const out = await ask('tools/call', { name: tool, arguments: input ?? {} })
        return { success: !out.isError, contentItems: (out.content ?? []).map(part) }
      } catch (error) { return { success: false, contentItems: [{ type: 'inputText', text: error.message }] } }
    },
  }
}

module.exports = { toolbox }
