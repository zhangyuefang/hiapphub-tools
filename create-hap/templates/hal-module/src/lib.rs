mod funcs;

use std::ffi::{CStr, CString};
use std::os::raw::c_char;

#[no_mangle]
pub extern "C" fn hap_module_init(_ctx: *const std::ffi::c_void) -> *const c_char {
    to_c_str(&format!("{{\"name\":\"{}\",\"status\":\"ok\"}}", "{{name}}"))
}

#[no_mangle]
pub extern "C" fn hap_module_describe() -> *const c_char {
    to_c_str(include_str!("../manifest.json"))
}

#[no_mangle]
pub unsafe extern "C" fn hap_free_string(ptr: *mut c_char) {
    if !ptr.is_null() {
        let _ = CString::from_raw(ptr);
    }
}

fn to_c_str(s: &str) -> *const c_char {
    CString::new(s).map(|cs| cs.into_raw() as *const c_char).unwrap_or(std::ptr::null())
}

fn parse_json(ptr: *const c_char) -> Result<serde_json::Value, String> {
    if ptr.is_null() {
        return Ok(serde_json::json!({}));
    }
    let s = unsafe { CStr::from_ptr(ptr) }.to_str().map_err(|e| e.to_string())?;
    serde_json::from_str(s).map_err(|e| e.to_string())
}

fn ok_response(val: serde_json::Value) -> *const c_char {
    to_c_str(&val.to_string())
}

fn err_response(code: &str, msg: &str) -> *const c_char {
    to_c_str(&serde_json::json!({"error":{"code":code,"message":msg}}).to_string())
}
