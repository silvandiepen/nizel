//! Native ABI for prepared Markdown. No WebAssembly runtime or JS imports.
use nizel_engine::{block, codec, depth, flags, reverse, status};
use std::{panic::catch_unwind, ptr, slice, str, thread};

const INVALID: i32 = -1;
const UNAVAILABLE: i32 = -5;
const LIMIT: i32 = -6;
const FAILURE: i32 = -7;
const MAX_INPUT: usize = 1 << 20;
/// Levels that fit the 512 KiB stack of an Apple background thread, and the
/// levels and stack for the rare document that nests deeper.
const SHALLOW: usize = 128;
const DEEP: usize = 4096;
const DEEP_STACK: usize = 64 << 20;
const DEFAULTS: u32 = flags::ANCHORS | flags::AUTOLINKS | flags::SAFE;

#[repr(C)]
pub struct NizelResult {
    status: i32,
    data: *const u8,
    len: usize,
}

/// Nesting costs stack. Ordinary documents convert on the caller's thread;
/// deeper ones get a thread with room for them instead of overflowing.
fn convert_nested(engine: u32, op: u32, bits: u32, src: &str) -> Result<Vec<u8>, i32> {
    match depth::with_limit(SHALLOW, || convert(engine, op, bits, src)) {
        Err(status::TOO_DEEP) => thread::scope(|scope| {
            thread::Builder::new()
                .stack_size(DEEP_STACK)
                .spawn_scoped(scope, || {
                    depth::with_limit(DEEP, || convert(engine, op, bits, src))
                })
                .map_err(|_| FAILURE)?
                .join()
                .unwrap_or(Err(FAILURE))
        }),
        result => result,
    }
}

fn convert(engine: u32, op: u32, bits: u32, src: &str) -> Result<Vec<u8>, i32> {
    if engine == 1 {
        if op != 0 || bits != DEFAULTS {
            return Err(UNAVAILABLE);
        }
        #[cfg(feature = "experimental-blood")]
        return blood::render(src);
        #[cfg(not(feature = "experimental-blood"))]
        return Err(UNAVAILABLE);
    }
    if engine != 0 {
        return Err(INVALID);
    }
    match op {
        0 | 1 if bits & !(DEFAULTS | flags::SLUG_CLASSIC) != 0 => Err(INVALID),
        0 => {
            let mut html = String::with_capacity(src.len());
            nizel_engine::render_markdown(src, bits, &mut html)?;
            Ok(html.into_bytes())
        }
        1 => {
            let opts = block::Options {
                anchors: bits & flags::ANCHORS != 0,
                autolinks: bits & flags::AUTOLINKS != 0,
                safe: bits & flags::SAFE != 0,
                slug_classic: bits & flags::SLUG_CLASSIC != 0,
            };
            Ok(codec::encode(&block::parse_markdown(src, &opts)?))
        }
        2 if bits & !flags::DROP_UNSUPPORTED == 0 => {
            let text = reverse::html_to_markdown(
                src,
                &reverse::ReverseOptions {
                    preserve: bits & flags::DROP_UNSUPPORTED == 0,
                    mapped_surrogates: false,
                    claim: None,
                },
            )?;
            // A UTF-8 result cannot represent a lone UTF-16 surrogate.
            if reverse::output_markers_are_surrogates() {
                return Err(status::NEEDS_JAVASCRIPT);
            }
            Ok(text.into_bytes())
        }
        _ => Err(INVALID),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn nizel_available_v1(engine: u32) -> i32 {
    i32::from(engine == 0 || (engine == 1 && cfg!(feature = "experimental-blood")))
}

/// # Safety
/// The input must point to len readable bytes for the duration of this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn nizel_convert_v1(
    engine: u32,
    op: u32,
    bits: u32,
    input: *const u8,
    len: usize,
) -> NizelResult {
    let result = catch_unwind(|| {
        if len > MAX_INPUT {
            return Err(LIMIT);
        }
        let bytes = if len == 0 {
            &[][..]
        } else if input.is_null() {
            return Err(INVALID);
        } else {
            unsafe { slice::from_raw_parts(input, len) }
        };
        let src = str::from_utf8(bytes).map_err(|_| status::INVALID_UTF8)?;
        convert_nested(engine, op, bits, src)
    })
    .unwrap_or(Err(FAILURE));
    match result {
        Ok(bytes) => {
            let len = bytes.len();
            let data = Box::into_raw(bytes.into_boxed_slice()) as *const u8;
            NizelResult {
                status: 0,
                data,
                len,
            }
        }
        Err(status) => NizelResult {
            status,
            data: ptr::null(),
            len: 0,
        },
    }
}

/// # Safety
/// Pass an unchanged, previously unreleased result of nizel_convert_v1.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn nizel_release_v1(result: NizelResult) {
    if !result.data.is_null() {
        let raw = ptr::slice_from_raw_parts_mut(result.data.cast_mut(), result.len);
        unsafe {
            drop(Box::from_raw(raw));
        }
    }
}

#[cfg(feature = "experimental-blood")]
mod blood;
#[cfg(test)]
mod tests;
