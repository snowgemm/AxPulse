use std::ffi::CString;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

#[derive(Debug)]
pub(crate) struct InotifyWatcher {
    fd: i32,
}

impl InotifyWatcher {
    pub(crate) fn new(dir: &str) -> Option<Self> {
        // SAFETY: `inotify_init1` with valid flags has no memory safety preconditions.
        let fd = unsafe { libc::inotify_init1(libc::IN_NONBLOCK | libc::IN_CLOEXEC) };
        if fd < 0 {
            return None;
        }
        let Ok(cdir) = CString::new(dir) else {
            // SAFETY: `fd` is a valid open file descriptor.
            unsafe {
                libc::close(fd);
            }
            return None;
        };
        let mask = libc::IN_CLOSE_WRITE | libc::IN_MOVED_TO | libc::IN_CREATE | libc::IN_DELETE;
        // SAFETY: `fd` is a valid inotify fd and `cdir` is NUL-terminated.
        let wd = unsafe { libc::inotify_add_watch(fd, cdir.as_ptr(), mask) };
        if wd < 0 {
            // SAFETY: `fd` is a valid open file descriptor.
            unsafe {
                libc::close(fd);
            }
            return None;
        }
        Some(Self { fd })
    }

    pub(crate) fn wait_ms(&self, ms: i32, running: &AtomicBool) {
        if ms <= 0 {
            return;
        }
        let deadline = Instant::now() + Duration::from_millis(ms as u64);
        let mut pfd = libc::pollfd {
            fd: self.fd,
            events: libc::POLLIN,
            revents: 0,
        };

        loop {
            if !running.load(Ordering::Relaxed) {
                return;
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return;
            }
            let timeout_ms =
                i32::try_from(remaining.as_millis().min(i32::MAX as u128)).unwrap_or(i32::MAX);
            // SAFETY: `pfd` points to a single valid `pollfd` struct.
            let rc = unsafe { libc::poll(&mut pfd, 1, timeout_ms) };
            if rc > 0 {
                self.drain_events();
                return;
            }
            if rc == 0 {
                return;
            }
            // Interrupted by signal (EINTR) -> re-check `running` and remaining time.
            // Any other poll error -> bail out to avoid busy-spinning.
            if last_errno() != libc::EINTR {
                return;
            }
        }
    }

    fn drain_events(&self) {
        let mut buf = [0u8; 512];
        loop {
            // SAFETY: `self.fd` is a valid non-blocking inotify fd and `buf` is valid writable memory.
            let n = unsafe { libc::read(self.fd, buf.as_mut_ptr().cast(), buf.len()) };
            if n <= 0 {
                break;
            }
        }
    }
}

impl Drop for InotifyWatcher {
    fn drop(&mut self) {
        if self.fd >= 0 {
            // SAFETY: `self.fd` is owned by `self` and closed once on drop.
            unsafe {
                libc::close(self.fd);
            }
        }
    }
}

pub(crate) fn sleep_interruptible(ms: i32, running: &AtomicBool) {
    let mut left = ms.max(0);
    while left > 0 && running.load(Ordering::Relaxed) {
        let step = left.min(250);
        thread::sleep(Duration::from_millis(step as u64));
        left -= step;
    }
}

#[cfg(target_os = "linux")]
fn last_errno() -> i32 {
    // SAFETY: `__errno_location` returns a valid thread-local pointer on Linux/musl/glibc.
    unsafe { *libc::__errno_location() }
}

#[cfg(not(target_os = "linux"))]
fn last_errno() -> i32 {
    std::io::Error::last_os_error().raw_os_error().unwrap_or(0)
}
