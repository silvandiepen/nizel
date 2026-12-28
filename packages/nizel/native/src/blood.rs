//! Experimental, compiled only when explicitly requested. Keep in sync with
//! the header emitted by the pinned Blood compiler for nizel.render.
use super::{FAILURE, LIMIT};

unsafe extern "C" {
    fn nizel_render(src: *const u8, n: usize, dst: *mut u8, capacity: usize) -> u32;
    fn blood_last_trap_code() -> i32;
}

pub fn render(src: &str) -> Result<Vec<u8>, i32> {
    let mut out = vec![0; src.len() * 3 + 256];
    for _ in 0..2 {
        // Source and output cannot alias. Blood reports the full size even
        // when capacity is insufficient and performs no partial write.
        let n =
            unsafe { nizel_render(src.as_ptr(), src.len(), out.as_mut_ptr(), out.len()) } as usize;
        if unsafe { blood_last_trap_code() } != 0 {
            return Err(FAILURE);
        }
        if n <= out.len() {
            out.truncate(n);
            return Ok(out);
        }
        if n > 64 * 1024 * 1024 {
            return Err(LIMIT);
        }
        out.resize(n, 0);
    }
    Err(FAILURE)
}
