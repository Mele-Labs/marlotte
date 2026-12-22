//! Trusted native main registers a fixed opener at module initialization.
//! JS cannot install a factory, choose a path or request a second client.
use crate::NativeCrew;
use napi_derive::napi;
use std::sync::Mutex;

type Open = fn() -> napi::Result<NativeCrew>;

enum Grant<T> {
    Empty,
    Ready(T),
    Spent,
}

impl<T> Grant<T> {
    fn install(&mut self, value: T) -> bool {
        if !matches!(self, Self::Empty) {
            return false;
        }
        *self = Self::Ready(value);
        true
    }

    fn take(&mut self) -> Option<T> {
        match std::mem::replace(self, Self::Spent) {
            Self::Ready(value) => Some(value),
            _ => None,
        }
    }
}

static DESKTOP: Mutex<Grant<Open>> = Mutex::new(Grant::Empty);

/// Rust only. The final addon owns enrollment, signing and credential selection.
/// A failed or premature acquisition requires a new process.
pub fn install_desktop(open: Open) -> bool {
    DESKTOP.lock().is_ok_and(|mut slot| slot.install(open))
}

#[napi]
pub fn take_desktop() -> napi::Result<NativeCrew> {
    let open = DESKTOP.lock().ok().and_then(|mut slot| slot.take());
    open.and_then(|f| f().ok())
        .ok_or_else(|| napi::Error::from_reason("Crew service unavailable"))
}

#[cfg(test)]
mod tests {
    use super::Grant;

    #[test]
    fn installation_and_acquisition_are_single_use() {
        let mut slot = Grant::Empty;
        assert!(slot.install(1));
        assert!(!slot.install(2));
        assert_eq!(slot.take(), Some(1));
        assert_eq!(slot.take(), None);
        assert!(!slot.install(3));
    }

    #[test]
    fn early_acquisition_cannot_be_repaired_in_process() {
        let mut slot = Grant::Empty;
        assert_eq!(slot.take(), None);
        assert!(!slot.install(1));
    }
}
