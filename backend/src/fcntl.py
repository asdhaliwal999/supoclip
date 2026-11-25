"""Windows compatibility shim for fcntl."""
import sys

LOCK_SH = 1
LOCK_EX = 2
LOCK_NB = 4
LOCK_UN = 8
F_SETPIPE_SZ = 1031

if sys.platform == "win32":
    import msvcrt

    def flock(fd, operation):
        if hasattr(fd, "fileno"):
            handle = fd.fileno()
        else:
            handle = fd
        try:
            if operation & LOCK_UN:
                try:
                    msvcrt.locking(handle, msvcrt.LK_UNLCK, 1)
                except OSError:
                    pass
            elif operation & LOCK_NB:
                msvcrt.locking(handle, msvcrt.LK_NBLCK, 1)
            else:
                msvcrt.locking(handle, msvcrt.LK_LOCK, 1)
        except OSError:
            if operation & LOCK_NB:
                raise BlockingIOError(35, "Resource temporarily unavailable")
            pass

    def fcntl(fd, op, *args):
        return 0
else:
    import fcntl as _orig_fcntl
    flock = _orig_fcntl.flock
    fcntl = _orig_fcntl.fcntl
