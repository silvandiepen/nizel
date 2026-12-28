import XCTest
import NizelKit

final class NizelTests: XCTestCase {
    func testDefaultAndRoundTrip() throws {
        let n = Nizel()
        XCTAssertEqual(n.engine, .rust)
        XCTAssertTrue(n.isAvailable)
        XCTAssertEqual(try n.html(""), "")
        XCTAssertEqual(try n.html("# Niżel"), "<h1 id=\"nizel\">Niżel</h1>")
        let markdown = "Hello **Հայերեն**"
        XCTAssertEqual(try n.markdown(n.html(markdown)), markdown)
        XCTAssertEqual(try n.html("<script>x</script>"), "<p>&lt;script&gt;x&lt;/script&gt;</p>")
    }

    func testBoundsAndErrors() {
        XCTAssertThrowsError(try Nizel().html(String(repeating: "é", count: 524289))) {
            XCTAssertEqual($0 as? Nizel.ConversionError, .inputTooLarge)
        }
        XCTAssertThrowsError(try Nizel().markdown("&#99999999;")) {
            XCTAssertEqual($0 as? Nizel.ConversionError, .invalidEntity)
        }
    }

    /// Background threads have 512 KiB of stack, where deep nesting used to
    /// end the process.
    func testDeepNestingOnBackgroundThread() {
        let done = expectation(description: "converted")
        let thread = Thread {
            Self.convertDeepNesting()
            done.fulfill()
        }
        thread.stackSize = 512 * 1024
        thread.start()
        wait(for: [done], timeout: 60)
    }

    private static func convertDeepNesting() {
        let n = Nizel()
        let markdown = String(repeating: "> ", count: 3000) + "x"
        XCTAssertEqual(try n.markdown(n.html(markdown)), markdown)
        XCTAssertThrowsError(try n.html(String(repeating: "> ", count: 20000) + "x")) {
            XCTAssertEqual($0 as? Nizel.ConversionError, .tooDeeplyNested)
        }
        XCTAssertThrowsError(try n.markdown(String(repeating: "<div>", count: 20000))) {
            XCTAssertEqual($0 as? Nizel.ConversionError, .tooDeeplyNested)
        }
    }

    func testExplicitBlood() throws {
        let n = Nizel(engine: .experimentalBlood)
        if n.isAvailable {
            XCTAssertEqual(try n.html("Hello **world**"), try Nizel().html("Hello **world**"))
        } else {
            XCTAssertThrowsError(try n.html("Hello"))
        }
        XCTAssertThrowsError(try n.markdown("<p>Hi</p>")) {
            XCTAssertEqual($0 as? Nizel.ConversionError, .unavailable)
        }
    }
}
