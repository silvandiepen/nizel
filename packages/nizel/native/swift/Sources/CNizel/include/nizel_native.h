#ifndef NIZEL_NATIVE_H
#define NIZEL_NATIVE_H
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

enum { NIZEL_RUST = 0, NIZEL_BLOOD_EXPERIMENTAL = 1 };
enum { NIZEL_HTML = 0, NIZEL_AST = 1, NIZEL_MARKDOWN = 2 };
enum { NIZEL_ANCHORS = 1, NIZEL_AUTOLINKS = 2, NIZEL_SAFE = 4,
       NIZEL_CLASSIC = 8, NIZEL_DROP_UNSUPPORTED = 16, NIZEL_DEFAULT = 7 };
enum { NIZEL_OK = 0, NIZEL_INVALID = -1, NIZEL_UTF8 = -2, NIZEL_HOST_REQUIRED = -3,
       NIZEL_ENTITY_RANGE = -4, NIZEL_UNAVAILABLE = -5, NIZEL_LIMIT = -6, NIZEL_FAILURE = -7,
       NIZEL_TOO_DEEP = -8 };

typedef struct {
    int32_t status;
    const uint8_t *data;
    size_t len;
} NizelResult;

/* UTF-8 input, at most 1 MiB. A null pointer is allowed only for empty input.
 * Use NIZEL_DEFAULT for HTML/AST, 0 for reverse. AST is private versioned
 * binary data for the matching Node adapter. Outputs are not NUL terminated.
 * Content nested more than 4096 levels deep returns NIZEL_TOO_DEEP.
 * Release each successful result once. No automatic fallback or callback. */
NizelResult nizel_convert_v1(uint32_t engine, uint32_t operation, uint32_t flags,
                            const uint8_t *source, size_t length);
void nizel_release_v1(NizelResult result);
int32_t nizel_available_v1(uint32_t engine);

#ifdef __cplusplus
}
#endif
#endif
