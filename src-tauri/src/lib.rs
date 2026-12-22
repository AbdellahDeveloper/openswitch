use std::{
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};
pub type Result<T> = std::result::Result<T, String>;

pub fn store_root() -> Result<PathBuf> {
    if cfg!(debug_assertions) {
        if let Some(dir) = std::env::var_os("OPENSWITCH_HOME") {
            let p = PathBuf::from(dir);
            if p.is_absolute() {
                return Ok(p);
            }
            return Err("Development storage must be absolute".into());
        }
    }
    std::env::var_os("LOCALAPPDATA")
        .map(|dir| PathBuf::from(dir).join("OpenSwitch").join("Windows"))
        .ok_or_else(|| "Missing local application data directory".into())
}

pub trait Clock: Send + Sync {
    fn now(&self) -> u64;
}
pub struct SystemClock;
impl Clock for SystemClock {
    fn now(&self) -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    struct Frozen(u64);
    impl Clock for Frozen {
        fn now(&self) -> u64 {
            self.0
        }
    }
    #[test]
    fn time_source() {
        assert_eq!(Frozen(10).now(), 10);
        assert!(SystemClock.now() > 1000000000)
    }
    #[test]
    fn absolute_store() {
        assert!(store_root().unwrap().is_absolute())
    }
}
pub mod browser;
pub mod discovery;
pub mod network;
pub mod recipe;
pub mod runtime;
pub mod store;
#[cfg(test)]
mod store_tests;
pub mod usage;
