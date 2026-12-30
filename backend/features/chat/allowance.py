"""How many times one person may call an AI model. Kept in memory: the server runs as one process."""

import time
from collections import defaultdict, deque
from threading import Lock

from backend.core.errors import ServiceError

DAY = 86_400


class Allowance:
    def __init__(self, most: int, seconds: float, refusal: str):
        self.most, self.seconds, self.refusal = most, seconds, refusal
        self._calls: dict[str, deque] = defaultdict(deque)
        self._lock = Lock()

    def take(self, user_id: str) -> None:
        now = time.monotonic()
        with self._lock:
            calls = self._calls[user_id]
            while calls and now - calls[0] > self.seconds:
                calls.popleft()
            if len(calls) >= self.most:
                raise ServiceError(429, self.refusal)
            calls.append(now)
