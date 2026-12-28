// Linux native ABI benchmark. Read prepared UTF-8 on stdin, emit the actual HTML
// on stdout and timing samples on stderr. Exclude startup, I/O and validation.
#define _POSIX_C_SOURCE 200809L
#include "nizel.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

extern uint8_t *input(size_t);
extern int32_t render(size_t, uint32_t);
extern const uint8_t *output(void);

static const size_t limit = 1024 * 1024;
static size_t len, cap;
static uint8_t *src, *dst;

static size_t run_blood(void) {
    size_t n = nizel_render(src, len, dst, cap);
    if (blood_last_trap_code() || n > cap) exit(2);
    return n;
}

static size_t run_rust(void) {
    memcpy(input(len), src, len);
    int32_t n = render(len, 7);
    if (n < 0) exit(3);
    return (size_t)n;
}

static double cpu_us(void) {
    struct timespec ts;
    if (clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &ts)) exit(4);
    return ts.tv_sec * 1e6 + ts.tv_nsec / 1000.0;
}

static double sample(size_t (*run)(void), size_t n, unsigned *loops) {
    for (;;) {
        double start = cpu_us();
        for (unsigned i = 0; i < *loops; i++) if (run() != n) exit(5);
        double elapsed = cpu_us() - start;
        if (elapsed >= 12000) return elapsed / *loops;
        *loops *= 2;
    }
}

int main(void) {
    src = malloc(limit + 1);
    if (!src) return 1;
    len = fread(src, 1, limit + 1, stdin);
    if (len > limit || ferror(stdin)) return 1;
    cap = len * 16 + 4096;
    dst = malloc(cap);
    if (!dst) return 1;
    size_t r = run_rust(), b = run_blood();
    for (unsigned i = 0; i < 20; i++) if (run_rust() != r || run_blood() != b) return 5;
    unsigned rc = 1, bc = 1;
    for (int i = 0; i < 9; i++) {
        double rust, blood;
        if (i % 2) {
            blood = sample(run_blood, b, &bc);
            rust = sample(run_rust, r, &rc);
        } else {
            rust = sample(run_rust, r, &rc);
            blood = sample(run_blood, b, &bc);
        }
        fprintf(stderr, "%.5f %.5f\n", rust, blood);
    }
    fprintf(stderr, "%zu %zu\n", r, b);
    if (fwrite(output(), 1, r, stdout) != r || fwrite(dst, 1, b, stdout) != b) return 6;
    free(dst);
    free(src);
    return 0;
}
