# Repeatable crew checks

First mate includes the behavior to prove and the expected observation in each assignment. Start with an existing check. When an important claim can be tested repeatedly, turn it into a reusable command and give it a failure case. Run it against the revision being handed back. Prefer a small focused check over a replay of an entire project.

| Responsibility | What to demonstrate |
|---|---|
| Engineering | Reproduce the failure when safe, then show the fix. Include an edge case that would catch regression. |
| Architecture | Test authority, interruption, recovery and identity boundaries. Record what remained unchanged after refusal. |
| UX | Pair the interaction and state checks with inspectable captures. Use [UX Lab](../../workspace/tools/ux-lab/README.md) for repeatable comparisons, then assess the result independently. |
| First mate | Match the original assignment and revision to the returned evidence. Rerun a consequential check or identify who independently observed it. State any remaining uncertainty. |

## Evidence to return

Keep the short result next to the assignment and link to the original artifacts. Record the exact command, relevant tool versions, source revision and local changes, controlled inputs, expected behavior, observed behavior, exit status and remaining limits. Include a stable receipt or manifest when available. Replace sensitive arguments with named placeholders. Keep private originals under authorized local custody.

A command should exit unsuccessfully on an unmet expectation and retain enough context to diagnose it. Compare stable properties such as IDs, transitions and bytes. Capture timing, random paths and process IDs as observations. Avoid exact comparisons of incidental values. Preserve skipped, held and failed cases separately. Rerun on a fresh fixture when the original is held.

Evidence can be an interactive review, original file, trace, recording, screenshot, structured report or another useful format. Automated checks complement design review and human judgment. When a property needs observation, state the procedure and who reviewed it.

See the [shared Voyage check](offline-work.md#repeatable-desktop-check) for an example that compares the desktop with Engine receipts, validates the evidence and reopens without modifying the original store.
