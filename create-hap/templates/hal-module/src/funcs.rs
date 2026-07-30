use std::os::raw::c_char;
use serde::Deserialize;
use serde_json::json;
use super::{parse_json, ok_response, err_response};
use std::panic;

#[derive(Deserialize)]
struct HelloParams {
    name: String,
}

#[no_mangle]
pub extern "C" fn hap_{{crate_name}}_hello(params_json: *const c_char) -> *const c_char {
    let result = panic::catch_unwind(panic::AssertUnwindSafe(|| {
        let val = parse_json(params_json).map_err(|e| format!("parse error: {e}"))?;
        let params: HelloParams = serde_json::from_value(val).map_err(|e| format!("invalid params: {e}"))?;
        Ok::<_, String>(json!(format!("Hello, {}!", params.name)))
    }));
    match result {
        Ok(Ok(v)) => ok_response(v),
        Ok(Err(e)) => err_response("INVALID_PARAM", &e),
        Err(_) => err_response("INTERNAL_ERROR", "function panicked"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::CStr;

    #[test]
    fn test_hello() {
        let input = super::super::to_c_str(r#"{"name":"World"}"#);
        let result = hap_{{crate_name}}_hello(input);
        let s = unsafe { CStr::from_ptr(result) }.to_str().unwrap();
        assert!(s.contains("Hello, World!"));
        unsafe { super::super::hap_free_string(input as *mut _); }
        unsafe { super::super::hap_free_string(result as *mut _); }
    }
}
