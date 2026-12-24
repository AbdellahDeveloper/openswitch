//! A fresh, session-local quit event belongs to each catalog owner. A stale
//! marker cannot signal a later owner, even if Windows recycles its PID.
use openswitch::store::{atomic, read_limited, Store};
use sha2::{Digest, Sha256};
use std::{
    os::windows::{
        ffi::OsStrExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    path::Path,
    ptr::null,
};
use uuid::Uuid;
use windows_sys::Win32::{
    Foundation::WAIT_OBJECT_0,
    System::Threading::{
        CreateEventW, OpenEventW, SetEvent, WaitForSingleObject, EVENT_MODIFY_STATE, INFINITE,
    },
};

fn name(root: &Path, id: Uuid) -> Option<Vec<u16>> {
    let path = root.canonicalize().ok()?;
    let bytes: Vec<_> = path
        .as_os_str()
        .encode_wide()
        .flat_map(u16::to_le_bytes)
        .collect();
    let scope = Sha256::digest(bytes);
    Some(
        format!(r"Local\OpenSwitch.quit.{scope:x}.{id}")
            .encode_utf16()
            .chain([0])
            .collect(),
    )
}

pub fn owner(root: &Path) -> Option<Uuid> {
    Uuid::from_slice(&read_limited(&root.join(".manager.id"), 16).ok()?).ok()
}

pub fn request_quit(root: &Path, id: Uuid) -> bool {
    if owner(root) != Some(id) {
        return false;
    }
    let Some(name) = name(root, id) else {
        return false;
    };
    unsafe {
        let handle = OpenEventW(EVENT_MODIFY_STATE, 0, name.as_ptr());
        if handle.is_null() {
            return false;
        }
        let event = OwnedHandle::from_raw_handle(handle);
        SetEvent(event.as_raw_handle()) != 0
    }
}

// If the event cannot be installed, regular use and manual tray quit still work.
pub fn listen(store: &Store, mut quit: impl FnMut() -> bool + Send + 'static) {
    let id = Uuid::new_v4();
    let Some(name) = name(&store.root, id) else {
        return;
    };
    let event = unsafe {
        let handle = CreateEventW(null(), 0, 0, name.as_ptr());
        if handle.is_null() {
            return;
        }
        OwnedHandle::from_raw_handle(handle)
    };
    if atomic(&store.root.join(".manager.id"), id.as_bytes()).is_err() {
        return;
    }
    std::thread::spawn(move || {
        while unsafe { WaitForSingleObject(event.as_raw_handle(), INFINITE) } == WAIT_OBJECT_0 {
            if quit() {
                break;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::mpsc, time::Duration};

    #[test]
    fn only_the_current_owner_of_this_catalog_receives_quit() {
        let dir = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let root = dir.path();
        let store = Store::open(root.to_owned()).unwrap();
        assert!(Store::try_open(root.to_owned()).unwrap().is_none());
        let (tx, rx) = mpsc::channel();
        listen(&store, move || {
            tx.send(()).unwrap();
            true
        });
        let id = owner(root).unwrap();
        assert!(!request_quit(root, Uuid::new_v4()));
        atomic(&other.path().join(".manager.id"), id.as_bytes()).unwrap();
        assert!(!request_quit(other.path(), id));
        assert!(request_quit(root, id));
        rx.recv_timeout(Duration::from_secs(3)).unwrap();
        drop(store);
        let next = Store::open(root.to_owned()).unwrap();
        listen(&next, || true);
        assert!(!request_quit(root, id));
        assert!(request_quit(root, owner(root).unwrap()));
    }
}
