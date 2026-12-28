#include <node_api.h>
#include "nizel_native.h"

static napi_value fail(napi_env env, const char *message) {
    napi_throw_error(env, "NIZEL_NATIVE", message);
    return NULL;
}

static napi_value convert(napi_env env, napi_callback_info info) {
    napi_value args[4], value;
    size_t argc = 4, length = 0;
    uint32_t engine, operation, flags;
    void *source;
    if (napi_get_cb_info(env, info, &argc, args, NULL, NULL) != napi_ok || argc != 4 ||
        napi_get_value_uint32(env, args[0], &engine) != napi_ok ||
        napi_get_value_uint32(env, args[1], &operation) != napi_ok ||
        napi_get_value_uint32(env, args[2], &flags) != napi_ok ||
        napi_get_buffer_info(env, args[3], &source, &length) != napi_ok)
        return fail(env, "Expected engine, operation, flags and a UTF-8 buffer");

    NizelResult result = nizel_convert_v1(engine, operation, flags, source, length);
    napi_status status;
    if (result.status != NIZEL_OK)
        status = napi_create_int32(env, result.status, &value);
    else if (operation == NIZEL_AST)
        status = napi_create_buffer_copy(env, result.len, result.data, NULL, &value);
    else
        status = napi_create_string_utf8(env, (const char *)result.data, result.len, &value);
    nizel_release_v1(result);
    if (status != napi_ok) return fail(env, "Cannot copy native result");
    return value;
}

NAPI_MODULE_INIT() {
    napi_value fn, blood;
    if (napi_create_function(env, "convert", NAPI_AUTO_LENGTH, convert, NULL, &fn) != napi_ok ||
        napi_set_named_property(env, exports, "convert", fn) != napi_ok ||
        napi_get_boolean(env, nizel_available_v1(NIZEL_BLOOD_EXPERIMENTAL) != 0, &blood) != napi_ok ||
        napi_set_named_property(env, exports, "blood", blood) != napi_ok)
        return fail(env, "Cannot initialize native Nizel");
    return exports;
}
