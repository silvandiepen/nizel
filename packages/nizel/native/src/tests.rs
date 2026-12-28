use super::*;

fn run(engine: u32, op: u32, flags: u32, data: &[u8]) -> Result<Vec<u8>, i32> {
    let r = unsafe { nizel_convert_v1(engine, op, flags, data.as_ptr(), data.len()) };
    if r.status != 0 {
        assert!(r.data.is_null());
        return Err(r.status);
    }
    let copy = unsafe { slice::from_raw_parts(r.data, r.len) }.to_vec();
    unsafe { nizel_release_v1(r) };
    Ok(copy)
}

#[test]
fn render_parse_reverse() {
    assert_eq!(
        run(0, 0, DEFAULTS, b"# Hi").unwrap(),
        b"<h1 id=\"hi\">Hi</h1>"
    );
    assert_eq!(run(0, 2, 0, b"<strong>Hi</strong>").unwrap(), b"**Hi**");
    assert!(!run(0, 1, DEFAULTS, b"Hi").unwrap().is_empty());
    assert_eq!(run(0, 2, 0, b"&#99999999;"), Err(status::THROWS));
    assert_eq!(run(0, 0, DEFAULTS, b"").unwrap(), b"");
}

#[test]
fn checked_inputs() {
    assert_eq!(run(0, 0, DEFAULTS, &[255]), Err(status::INVALID_UTF8));
    assert_eq!(run(0, 0, 32, b"hi"), Err(INVALID));
    assert_eq!(run(0, 0, DEFAULTS, &vec![32; MAX_INPUT + 1]), Err(LIMIT));
    assert_eq!(run(3, 0, DEFAULTS, b""), Err(INVALID));
    assert_eq!(
        unsafe { nizel_convert_v1(0, 0, DEFAULTS, ptr::null(), 1) }.status,
        INVALID
    );
}

#[test]
fn independent_results() {
    let a = unsafe { nizel_convert_v1(0, 0, DEFAULTS, b"one".as_ptr(), 3) };
    assert_eq!(a.status, 0);
    assert_eq!(run(0, 0, DEFAULTS, b"two").unwrap(), b"<p>two</p>");
    unsafe {
        assert_eq!(slice::from_raw_parts(a.data, a.len), b"<p>one</p>");
        nizel_release_v1(a);
    }
}

#[test]
fn no_implicit_engine_switch() {
    assert_eq!(nizel_available_v1(0), 1);
    assert_eq!(
        nizel_available_v1(1),
        i32::from(cfg!(feature = "experimental-blood"))
    );
    assert_eq!(run(1, 2, 0, b"Hi"), Err(UNAVAILABLE));
    assert_eq!(run(1, 0, 0, b"Hi"), Err(UNAVAILABLE));
    if cfg!(feature = "experimental-blood") {
        for src in ["", "Niżel", &("> ".repeat(256) + "text"), "# Small"] {
            assert_eq!(
                run(1, 0, DEFAULTS, src.as_bytes()).unwrap(),
                run(0, 0, DEFAULTS, src.as_bytes()).unwrap()
            );
        }
    } else {
        assert_eq!(run(1, 0, DEFAULTS, b"Hi"), Err(UNAVAILABLE));
    }
}

/// Runs on the stack of an Apple background thread. Unoptimized frames are
/// several times larger, so debug builds get proportionally more.
fn on_small_stack(test: impl FnOnce() + Send + 'static) {
    let size = if cfg!(debug_assertions) { 4 } else { 1 } * 512 * 1024;
    thread::Builder::new()
        .stack_size(size)
        .spawn(test)
        .unwrap()
        .join()
        .unwrap();
}

#[test]
fn deep_nesting_converts_both_ways() {
    on_small_stack(|| {
        // Around the switch to the large stack, and well past the old crash.
        for n in [
            1,
            SHALLOW - 2,
            SHALLOW - 1,
            SHALLOW,
            SHALLOW + 1,
            1000,
            3000,
        ] {
            let quote = "> ".repeat(n) + "x";
            let html = "<blockquote>\n".repeat(n) + "<p>x</p>" + &"\n</blockquote>".repeat(n);
            assert_eq!(
                run(0, 0, DEFAULTS, quote.as_bytes()).unwrap(),
                html.as_bytes()
            );
            assert!(!run(0, 1, DEFAULTS, quote.as_bytes()).unwrap().is_empty());
            assert_eq!(run(0, 2, 0, html.as_bytes()).unwrap(), quote.as_bytes());

            let emphasis = "*a ".repeat(n) + "b" + &"*".repeat(n);
            let html = "<p>".to_owned() + &"<em>a ".repeat(n) + "b" + &"</em>".repeat(n) + "</p>";
            assert_eq!(
                run(0, 0, DEFAULTS, emphasis.as_bytes()).unwrap(),
                html.as_bytes()
            );
            assert_eq!(run(0, 2, 0, html.as_bytes()).unwrap(), emphasis.as_bytes());
        }
    });
}

#[test]
fn excessive_nesting_is_an_error_and_leaves_no_state() {
    on_small_stack(|| {
        let n = DEEP * 5;
        for (op, bits, src) in [
            (0, DEFAULTS, "> ".repeat(n) + "x"),
            (0, DEFAULTS, "- ".repeat(n) + "x"),
            (0, DEFAULTS, "*a ".repeat(n) + "b" + &"*".repeat(n)),
            (1, DEFAULTS, "- ".repeat(n) + "x"),
            (2, 0, "<div>".repeat(n)),
            (2, 0, "<div>".repeat(n) + "x" + &"</div>".repeat(n)),
        ] {
            assert_eq!(run(0, op, bits, src.as_bytes()), Err(status::TOO_DEEP));
            assert_eq!(
                run(0, 0, DEFAULTS, b"> *ok*").unwrap(),
                b"<blockquote>\n<p><em>ok</em></p>\n</blockquote>"
            );
            assert_eq!(run(0, 2, 0, b"<em>ok</em>").unwrap(), b"*ok*");
        }
    });
}
