"""Process-local supervision and a drain gate for the single-worker local lab."""
import asyncio
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass


@dataclass
class WorkerRuntime:
    enabled: bool
    task: asyncio.Task | None = None
    heartbeat_at: float | None = None
    heartbeat_clock: float | None = None
    last_success_at: float | None = None
    last_error: str | None = None
    last_error_at: float | None = None
    consecutive_errors: int = 0
    error_count: int = 0
    recovered_events: int = 0

    def beat(self):
        self.heartbeat_at = time.time()
        self.heartbeat_clock = time.monotonic()

    def failed(self, exc: Exception):
        # Exception text can contain credentials or URLs; report the type only.
        self.last_error = f"{type(exc).__name__}: delivery worker will retry safely"
        self.last_error_at = time.time()
        self.consecutive_errors += 1
        self.error_count += 1

    def succeeded(self):
        self.last_success_at = time.time()
        self.consecutive_errors = 0

    def report(self):
        alive = self.task is not None and not self.task.done()
        age = None if self.heartbeat_clock is None else time.monotonic() - self.heartbeat_clock
        if not self.enabled:
            status = "disabled"
        elif not alive:
            status = "stopped"
        elif age is None or age > 20:
            status = "stalled"
        elif self.consecutive_errors:
            status = "recovering"
        else:
            status = "healthy"
        return {"status": status, "enabled": self.enabled, "alive": alive,
                "heartbeat_at": self.heartbeat_at, "heartbeat_age_seconds": age,
                "last_success_at": self.last_success_at, "last_error": self.last_error,
                "last_error_at": self.last_error_at, "error_count": self.error_count,
                "consecutive_errors": self.consecutive_errors, "recovered_events": self.recovered_events}


class MutationGate:
    """Block new writes and drain existing HTTP handlers before a demo reset.

    Nested loopback requests are rejected during draining, rather than queued;
    queuing them would deadlock their already-active parent requests.
    """

    def __init__(self):
        self.condition = asyncio.Condition()
        self.active = 0
        self.resetting = False

    async def enter(self):
        async with self.condition:
            if self.resetting:
                return False
            self.active += 1
            return True

    async def leave(self):
        async with self.condition:
            self.active -= 1
            self.condition.notify_all()

    @asynccontextmanager
    async def reset(self, timeout=15):
        async with self.condition:
            if self.resetting:
                raise RuntimeError("A demo reset is already in progress")
            self.resetting = True
        try:
            async with self.condition:
                await asyncio.wait_for(self.condition.wait_for(lambda: self.active == 0), timeout)
            yield
        finally:
            async with self.condition:
                self.resetting = False
                self.condition.notify_all()
