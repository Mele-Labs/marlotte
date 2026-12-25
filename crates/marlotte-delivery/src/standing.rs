//! Every state that replacing the app can leave the folders in, and what the next start does in each.
//!
//! Two locks, both let go by a kill. A helper holds `Updates/updating.lock` for its whole run, so a second one stops before
//! it touches anything. Whoever replaces, confirms or puts back a build also holds `Updates/settling.lock` from its first
//! look to its last write, and a launch waits for it.
//!
//! A kill can come between any two writes. So everything a later program needs is in the marker,
//! `Updates/launch-pending.json`, which is written before the builds change places and removed as the last thing. The
//! builds change places in one exchange, so one whole Marlotte is installed at every moment. Whether that step was taken
//! is read from the app itself: the marker has the inode of both bundles, and an inode moves with its folder.
//!
//! **Builds.** R is the build that was running, N the one it switched to, which on the way back is the older one.
//!
//! | State | Marker | Installed | How it comes about | The next start, or the watchdog |
//! |---|---|---|---|---|
//! | none | no | any | nothing is under way | opens |
//! | replaced | any | not the bundle that is opening | another program replaced it meanwhile | changes nothing, and quits |
//! | [`Waiting`](Standing::Waiting) | yes | R | killed before the exchange | R drops the marker and what was unpacked. All is as before the update: the build kept to go back to, and the copy it can open |
//! | [`Placed`](Standing::Placed) | yes, 0 launches | N | the exchange was made | puts R in the previous slot if a kill left it where N was unpacked. N counts a launch and opens. A copy of R that is still running quits. The watchdog waits for N, and puts R back if it stops |
//! | [`Opened`](Standing::Opened) | yes, 1 launch | N | N opened and has not confirmed | N started twice without confirming, so R is put back. The watchdog does the same once N has stopped |
//! | [`Undoing`](Standing::Undoing) | yes, `undoing` | N | killed before R was put back | puts R back |
//! | [`Undone`](Standing::Undone) | yes, `undoing` | R | killed after R was put back | R finishes it: N is skipped, the notice is written, the data N was given to go back is set down to be returned, and the marker goes |
//! | [`Another`](Standing::Another) | yes | neither | the person put another Marlotte there | drops the marker. Data that was set aside stays named |
//!
//! Confirming ends `Opened`: what it settles is written first, and removing the marker is the last step, so a kill before
//! that leaves `Opened`, and one after it leaves nothing to do but remove a build nobody goes back to.
//!
//! The previous slot can be empty when R is to be put back, as when somebody emptied that folder. Then the start drops the
//! marker, installs nothing and says that there is no earlier build. N stays, and the start after that opens it.
//!
//! **Data.** The stores change places in one exchange of their own, after the builds. `Updates/exchange.json` is written
//! before it and has the inode of the copy that goes in.
//!
//! | State | Record | `incoming.sqlite` | The next start |
//! |---|---|---|---|
//! | none | no | none | nothing |
//! | copying | no | part of a copy | removes it |
//! | ready | yes | the copy | takes the step if the person agreed to it for the build that is now installed, nothing was written since and no Engine runs. If not, removes the copy, and that build says it cannot open the data |
//! | exchanged | yes | the store that was live | puts it in `Updates/kept/` under the name on record |
//! | kept | yes | none | removes the record |
//!
//! The Engine's own `rollback`, run by hand on this home, gives the store a second name just before it puts another in its
//! place. If it was stopped there, the start changes nothing, opens no data and says to run that rollback again.
//!
//! `Updates/older/` is a scratch home in which the newer build's Engine makes the copy that goes in. Nothing reads it
//! after a kill, and the next start removes it.
//!
//! **Data set aside by a way back that failed.** [`State::aside`](crate::install::State) names it from `Undone` on. When R
//! opens and the data in its place is just as it was put there, R takes its own back. If anything was written meanwhile,
//! nothing moves: the name stays, whatever the person dismisses, until they bring that data back.
//!
//! No start stops because the data in its place is damaged or gone, as the app's keeper is what puts that right, from its
//! own copies. The keeper has none of data that was only just put there, so then R takes its own back here:
//!
//! | The data in its place | R's own | The start of R |
//! |---|---|---|
//! | as it was put there | whole | takes its own back |
//! | damaged or gone, and no Engine was started since it was put there | whole | nothing was written: takes its own back, and what is damaged goes to `Set aside/` |
//! | damaged or gone, and an Engine was | whole | moves nothing and names its own. The keeper puts its last copy in |
//! | any | damaged or gone | moves nothing |
//! | cannot be read, as without permission | any | moves nothing, and the app says why it cannot open it |
//!
//! **An Engine still running at that start.** N may have started its Engine and never a window, and that Engine has the data.
//!
//! | Engine | The start of R |
//! |---|---|
//! | none | takes the data back |
//! | the one that a build of this app wrote down as it started it | stops it as an Engine is always stopped, waits for it, looks again whether anything was written, and takes the data back |
//! | that one, and it does not stop | opens nothing, changes nothing, and names it. The next start tries again |
//! | any other | the same, and does not touch it |
//!
//! R never opens beside it. What was written next would be in data that is about to be set aside.

use crate::install::{inode, Pending};
use crate::paths::Layout;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Standing {
    Waiting,
    Placed,
    Opened,
    Undoing,
    Undone,
    Another,
}

impl Standing {
    /// `running` is the tag of the build that asks, which is the installed one.
    pub fn of(pending: &Pending, layout: &Layout, running: &str) -> Self {
        let installed = inode(&layout.app);
        let begun = pending.undoing || pending.launches > 0;
        // A marker from a build that wrote no inodes. The tags say which one it is.
        if pending.bundle.is_none() {
            return match (running == pending.build, running == pending.previous) {
                (true, _) if pending.launches == 0 => Self::Placed,
                (true, _) => Self::Opened,
                (_, true) if begun => Self::Undone,
                (_, true) => Self::Waiting,
                _ => Self::Another,
            };
        }
        if installed.is_some() && installed == pending.bundle {
            match (pending.undoing, pending.launches) {
                (true, _) => Self::Undoing,
                (_, 0) => Self::Placed,
                _ => Self::Opened,
            }
        } else if installed.is_some() && installed == pending.left {
            // Data goes back only after the builds have, so with that done they were once exchanged.
            let data_went = pending.aside.as_ref().is_some_and(|aside| layout.kept().join(&aside.kept).is_dir());
            if begun || data_went { Self::Undone } else { Self::Waiting }
        } else {
            Self::Another
        }
    }
}
