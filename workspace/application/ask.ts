// A step that stands still until the owner acts, as main says it (desktop/handover.cjs, desktop/step-needs.cjs).
// Why accepted work isn't in the project: `on` is the file or branch it is about, `to` the branch it goes to, `of` what
// lies under it that wasn't accepted, `bring` what a press to try again is about, `leave` one to leave it out, and `command` what
// the owner can run to merge it, and `discuss` what they can ask First mate where no press would do.
export type Apart = { why?: string; on?: string; to?: string; of?: string[]; bring?: string; leave?: string; there?: string; command?: string; discuss?: string; branch?: string }
// Why a step stands still until the owner does something.
// `bare` is one marked done with no result.
export type Stands = 'stopped' | 'not-sent' | 'no-start' | 'unsure' | 'cannot' | 'no-mate' | 'nobody' | 'unheard' | 'still' | 'halted' | 'apart' | 'clash'

// The other kinds are of a step that stands still until the owner does something, `of` is who has it, and `role` whose conversation says so.
// `press` and `on` are the button that moves it on, where that is one press.
export type Ask = { role: string; kind: 'question' | 'permission' | 'ready' | Stands; voyage?: string; step?: string; of?: string; title?: string; name?: string; entry?: string; at?: number; failed?: true; bare?: true; press?: 'start' | 'retry' | 'bring' | 'there'; on?: string; apart?: Apart; why?: string }
