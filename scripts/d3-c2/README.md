# Offline Marlotte development qualification

Run only under an assignment grant in a clean managed engineering worktree on Apple silicon.
The parent checkout supplies scripts/heavy and trusted logic. The enrolled offline desktop
is ec1b41f54a38176673ab06744ee2e05e3cd37469, with AGENTS.md and the whole tracked tree.
No live flags, daily profile, user Git configuration, remote, provider, installation or adoption.
Trusted-user regression fixture only. The process shares local OS access. Never pass arbitrary
source, patches or executable choices to these scripts.

Set D3_INPUTS to a private absolute directory. To seed a vacant location once from an
already available stock ZIP and a local npm content cache, use the following command.

    scripts/heavy python3 -B scripts/d3-c2/inputs.py "$D3_INPUTS" "$STOCK_ZIP" "$CACHE"

The committed tools lock, desktop lock and stock digest identify the inputs. Keep the seed
immutable while leased. Each run verifies archives, expands its own PACK_TOOLS and passes
STOCK_ZIP. Requires local Node, tsc, Python 3.11+, Git, Rust with offline Cargo cache and
macOS signing tools. Set E to a fresh absolute evidence path under a private directory.

    unset CI
    CARGO_BUILD_JOBS=2 RUST_TEST_THREADS=1 scripts/heavy nice -n 10 python3 -B scripts/d3-c2/qualify.py "$E"

One writer per fresh directory. No auto-resume. Inspect owner, inputs, checkpoint, result,
per-command records and hidden capture. Build and packaging ceiling 300 seconds each,
others at most 60. The 8 GiB check and 5 GiB floor are sampled, not filesystem quotas.
The supervisor polls its group and records intent before execution. An unknown action
blocks dispatch. Stop and reconcile ownership and partial output externally on any failure.
The death control covers the editing supervisor after mutation, not a surviving compiler
following loss of every observer. Descendants escaping the group are outside this fixture.

## External continuation

Keep the exact baseline reachable. In a separate vacant private checkout of that base,
verify both SHA-256 values in checkpoint, then apply index.patch with git apply --index
and work.patch with git apply. Inspect both diffs and repair partial work before a build.
Alternatively fetch candidate.bundle branch candidate against that base, verify the
result pin and tree and inspect the three changes. These are distinct recovery points.
The synthetic commits use fixed dates to permit identical independent candidate IDs.
Do not replay journal entries. Reattach only after explicit path ownership, identity,
source, evidence and inactivity checks. A changed checkout can invalidate local Cargo
outputs even at the same path.

For a successful run only, after owner release and no external use, compare ROOT
with the recorded private root and choose retain-preview or release exactly once.

    scripts/heavy python3 -B scripts/d3-c2/release.py "$E" "$ROOT" retain-preview

The former holds source, candidate and disposable profile for inspection. The hidden
probe is single-use. Review the screenshot and manifest externally. Requalification
uses a new root. No adopted app or data is replaced. Keep the private bundle, patches,
logs and inputs outside disposable storage. Stop for review on partial cleanup.

## Monitoring and recovery

Live samples count allocated blocks once per device and inode. Each active_samples
entry reports a root_bytes_estimate and the count of vanished descendants. Even
a zero count cannot establish an atomic snapshot. Missing roots, identity changes
and other filesystem errors still fail the command. Settled measurements require
successful du on the root, evidence and seed. Keep these separate from the live
estimate. Check both Git diffs byte for byte before retiring displaced source.

Run python3 -B scripts/d3-c2/test_sampler.py for the forced concurrent replacement,
link, capacity and error controls. Qualification also requires a live Cargo sample.
