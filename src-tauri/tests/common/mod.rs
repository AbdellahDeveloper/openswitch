use std::{
    io::Error,
    mem::size_of,
    os::windows::io::{FromRawHandle, OwnedHandle},
    ptr::null_mut,
};
use windows_sys::Win32::{
    Foundation::ERROR_NO_SUCH_LOGON_SESSION,
    Security::{
        GetTokenInformation, TokenElevation, TokenLinkedToken, TOKEN_ELEVATION, TOKEN_LINKED_TOKEN,
        TOKEN_QUERY,
    },
    System::Threading::{GetCurrentProcess, OpenProcessToken},
};

// Mirror codex_launch_token's prerequisite. Never suppress a fixture launch failure.
pub fn codex_fixture_available() -> bool {
    let mut raw = null_mut();
    let mut len = 0;
    let mut elevation = TOKEN_ELEVATION::default();
    let mut linked = TOKEN_LINKED_TOKEN::default();
    unsafe {
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut raw) == 0 {
            panic!("OpenProcessToken: {}", Error::last_os_error());
        }
        let _current = OwnedHandle::from_raw_handle(raw);
        if GetTokenInformation(
            raw,
            TokenElevation,
            (&mut elevation as *mut TOKEN_ELEVATION).cast(),
            size_of::<TOKEN_ELEVATION>() as u32,
            &mut len,
        ) == 0
        {
            panic!("TokenElevation: {}", Error::last_os_error());
        }
        if elevation.TokenIsElevated == 0 {
            return true;
        }
        if GetTokenInformation(
            raw,
            TokenLinkedToken,
            (&mut linked as *mut TOKEN_LINKED_TOKEN).cast(),
            size_of::<TOKEN_LINKED_TOKEN>() as u32,
            &mut len,
        ) == 0
        {
            let error = Error::last_os_error();
            if error.raw_os_error() == Some(ERROR_NO_SUCH_LOGON_SESSION as i32) {
                eprintln!("Skipping Codex fixture: TokenLinkedToken failed: {error}");
                return false;
            }
            panic!("TokenLinkedToken: {error}");
        }
        drop(OwnedHandle::from_raw_handle(linked.LinkedToken));
    }
    true
}
