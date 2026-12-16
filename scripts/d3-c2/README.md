# Offline Marlotte development qualification

Run only under an assignment grant, in a clean managed engineering worktree. The parent
checkout supplies scripts/heavy and trusted logic. Trusted-user regression fixture only.
The process shares local OS access. Never pass arbitrary source, patches or executable
choices to these scripts. No live flags, daily profile, user Git configuration, remote,
provider, installation or adoption.

## Enroll one revision

Every run qualifies exactly one enrolled revision. Write the record once per assignment.

    python3 -B scripts/d3-c2/enroll.py "$REPOSITORY" "$REVISION" "$ASSIGNMENT" "$D3_ENROLLMENT"

REPOSITORY is the canonical absolute path of a local repository holding REVISION, a full
commit ID. The record holds the revision, its tree, the AGENTS.md blob and the assignment
name. Each run rechecks it before any effect and fetches only that commit into its own
private root, on branch candidate. An abbreviated ID, a ref, a tree, a missing commit or an
edited record stops the run. Enrollment names what may be qualified and grants no authority.

The first qualification, at 96ab511d, enrolled ec1b41f54a38176673ab06744ee2e05e3cd37469,
which is not in every clone. A successor needs its own record and a new run.

## Portable controls

On Linux or macOS. Needs Python 3.11+, Git, ps and lsof. No Node, packaging or signing.

    scripts/heavy python3 -B scripts/d3-c2/test_enrollment.py
    scripts/heavy python3 -B scripts/d3-c2/portable.py "$E"

portable.py prepares the enrolled source, runs the sampler controls and the revision's
scripts/check-guidance, then works like ordinary development: it edits, stages, deletes
and adds files across the tree, including binary, executable and linked ones. A check
fails, is corrected and passes as a new attempt. A supervisor is killed after durable
intent and a partial edit. The source is checkpointed, displaced and rebuilt, then
committed and bundled. With D3_CARGO_HOME set (see below) it also runs
scripts/check-engine-deps and the marlotte-engine-api tests offline.

## macOS qualification

Apple silicon only. Set D3_INPUTS to a private absolute directory. To seed a vacant
location once from an already available stock ZIP and a local npm content cache:

    scripts/heavy python3 -B scripts/d3-c2/inputs.py "$D3_INPUTS" "$STOCK_ZIP" "$CACHE"

The committed tools lock, desktop lock and stock digest identify the inputs. Keep the seed
immutable while leased. Each run verifies archives, expands its own PACK_TOOLS and passes
STOCK_ZIP. Requires local Node, tsc, Python 3.11+, Git, Rust with offline Cargo cache and
macOS signing tools. Set E to a fresh absolute evidence path under a private directory.

    unset CI
    CARGO_BUILD_JOBS=2 RUST_TEST_THREADS=1 scripts/heavy nice -n 10 python3 -B scripts/d3-c2/qualify.py "$E"

The scenario edits desktop.rs, words.ts and main.cjs at fixed anchors. It checks that
every anchor occurs once in the enrolled tree before any effect, and stops there if not.
These name the synthetic edits, not what development may touch.

## Custody

One writer per fresh evidence directory. No auto-resume. Inspect owner, enrollment,
inputs, checkpoint, result, per-command records and hidden capture. Build and packaging
ceiling 300 seconds each, others at most 60. The macOS run starts with 13 GiB free and
samples an 8 GiB use ceiling and 5 GiB floor; portable runs use 3, 2 and 1 GiB. These are
sampled, not filesystem quotas. The supervisor polls its group and records intent before
execution. The guard checks the source's identity, the path of its Git directory and its
descent from the enrolled revision, and inventories every committed, staged, unstaged and
untracked change. It does not limit which paths change, and accepts files, links and
directories, a file replaced by a directory included. It does not detect a Git directory
swapped in place for another clone of the same history.

Each step is an attempt. Repeating a step is refused. A new attempt after a recorded
outcome must be requested explicitly, and its records are named step.retryN. An unknown
outcome blocks all dispatch while pending, and its step stays closed once reconciled,
by its record name (step or step.retryN). Attempt numbering reads the evidence directory,
so removing a record from it defeats the duplicate check: keep evidence append-only.
Stop and reconcile ownership and partial output externally on any failure. The death
control covers the editing supervisor after mutation, not a surviving compiler following
loss of every observer. Descendants escaping the group are outside this fixture.

## External continuation

Keep the exact baseline reachable. The checkpoint records the head, the index tree, the
working tree (untracked files included), the change inventory and each working file's
type, executable bit and SHA-256 or link target. Restore proves the trees and files again
against both the record and the displaced source, and the inventory against the record.
Ignored files are not covered; inspect required ignored material separately. Restore
refuses, leaving the displaced source as the recovery point, when the patches cannot
reproduce the source: eol, text or filter attributes that convert bytes, and intent-to-add
entries. A checkpoint refuses skip-worktree and assume-unchanged entries. A restored
source is always on branch candidate.

A checkpoint is taken once per evidence directory: a second one refuses before it writes
anything, so the first stays recoverable. Restore first verifies, reading only, that the
checkpoint's base, bundle and patch hashes hold and that the source still matches the
checkpoint. Any failure there, including failing to write the restoring record, leaves the
original attached and in place, and restore can be retried. The restoring record, once
linked, is the commit point: the slot detaches, and afterwards restore, prepare and every
supervisor attached from earlier state refuse. It then moves the source aside, rebuilds,
proves the integrity evidence again, compares the result with both the record and the
displaced source, and attaches it only after the reattached record is durably in place.
After a failure past the commit point the slot stays detached and no step can begin; the
displaced source, if the move happened, keeps its bytes for external recovery.

Records are written under a unique .partial- name and linked into place, so a partial
file means that record was never linked; partials are kept as evidence and block nothing.
After a crash, Slot.reattach() on a fresh attachment adopts the rebuilt source only when
the reattached record exists and the source, the displaced source and the inventory all
still prove it; otherwise it refuses and recovery is external. A Slot that fails while
being created removes its root only when it is the empty directory it made; anything else
is left in place.

In a separate vacant private checkout of the base,
fetch HEAD from commits.bundle if the checkpoint names one, verify the SHA-256 values in
checkpoint, then apply index.patch with git apply --index and work.patch with git apply,
skipping an empty patch. Compare both trees and every entry of files with the checkpoint
before a build; equal trees alone do not prove equal bytes. Or fetch candidate.bundle
branch candidate against the base, verify the result pin and tree, and inspect the
changes. These are distinct recovery points. The synthetic commits use fixed dates to
permit identical independent candidate IDs. Do not replay journal entries. Reattach only
after explicit path ownership, identity, source, evidence and inactivity checks. A changed
checkout can invalidate local Cargo outputs even at the same path.

For a successful run only, after owner release and no external use, compare ROOT with the
recorded private root and choose retain-preview or release exactly once. Evidence written
before C-A4.0, or by its first candidate e4a7132, is refused here before any deletion.
While verifying, release writes Git objects and a temporary index into displaced/.git. It
does not compare the inventory. Ignored files in source make it refuse; ignored files
elsewhere in the root, such as displaced and target, are removed without verification.
Retire pre-C-A4.0 evidence with release.py from 5e86889.

    scripts/heavy python3 -B scripts/d3-c2/release.py "$E" "$ROOT" retain-preview

The former holds source, candidate and disposable profile for inspection. The hidden probe
is single-use. Review the screenshot and manifest externally. Requalification uses a new
root. No adopted app or data is replaced. Keep the private bundle, patches, logs and inputs
outside disposable storage. Stop for review on partial cleanup.

## Monitoring and recovery

Live samples count allocated blocks once per device and inode. Each active_samples entry
reports a root_bytes_estimate and the count of vanished descendants. Even a zero count
cannot establish an atomic snapshot. Missing roots, identity changes and other filesystem
errors still fail the command. Settled measurements require successful du on the root,
evidence and seed. Keep these separate from the live estimate. Check both trees before
retiring displaced source.

Run python3 -B scripts/d3-c2/test_sampler.py for the forced concurrent replacement, link,
capacity and error controls. Qualification also requires a live Cargo sample.

## Offline Cargo home

Give each machine one Cargo home for these runs, outside every worktree and every
assignment root, and never the personal ~/.cargo. Provision it once from the committed
Cargo.lock, with network, then use it offline:

    export D3_CARGO_HOME=/absolute/private/cargo-home
    CARGO_HOME="$D3_CARGO_HOME" scripts/heavy cargo fetch --locked

It holds verified downloads only, so runs share it read-mostly. Refetch after Cargo.lock
changes. Delete it only under its own authority. The toolchain stays where it is installed;
a rustup proxy keeps its RUSTUP_HOME despite each run's private HOME.
