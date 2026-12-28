//! How deeply one conversion may nest. Blocks, inline content and the HTML
//! tree are walked recursively, so hostile nesting would otherwise end in a
//! stack overflow, which a native host cannot catch.
//!
//! Unlimited unless the host sets a limit: WebAssembly traps on overflow and
//! its host then lets JavaScript convert the document.

use crate::status;
use std::cell::Cell;

thread_local! {
    static LIMIT: Cell<usize> = const { Cell::new(usize::MAX) };
    static LEVEL: Cell<usize> = const { Cell::new(0) };
}

/// Runs `convert` with at most `limit` nested levels on this thread. Nesting
/// beyond it makes the conversion return `status::TOO_DEEP`.
pub fn with_limit<T>(limit: usize, convert: impl FnOnce() -> T) -> T {
    struct Restore(usize, usize);
    impl Drop for Restore {
        fn drop(&mut self) {
            LIMIT.set(self.0);
            LEVEL.set(self.1);
        }
    }
    let _restore = Restore(LIMIT.replace(limit), LEVEL.replace(0));
    convert()
}

/// One nested level, left when dropped.
pub(crate) struct Level(());

impl Drop for Level {
    fn drop(&mut self) {
        LEVEL.set(LEVEL.get() - 1);
    }
}

pub(crate) fn enter() -> Result<Level, i32> {
    check(1)?;
    LEVEL.set(LEVEL.get() + 1);
    Ok(Level(()))
}

/// Whether a tree of `height` (at least 1) more levels fits below the current
/// one. The first failure is final for this conversion: every later check
/// fails too, so no caller spends time on a fallback that cannot succeed.
pub(crate) fn check(height: usize) -> Result<(), i32> {
    if height > LIMIT.get().saturating_sub(LEVEL.get()) {
        LIMIT.set(0);
        return Err(status::TOO_DEEP);
    }
    Ok(())
}
