import time
from collections import defaultdict
from functools import wraps
from threading import Lock
from flask import request, jsonify, current_app

_REQUEST_LOG = defaultdict(list)
_LOCK = Lock()


def reset_rate_limits():
    with _LOCK:
        _REQUEST_LOG.clear()


def rate_limit(max_requests: int = 10, window_seconds: int = 60, key_prefix: str = "global"):
    """Thread-safe sliding-window IP rate limiter."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if current_app.config.get("DISABLE_RATE_LIMIT_IN_TESTS"):
                return fn(*args, **kwargs)

            client_ip = request.remote_addr or "unknown"
            bucket_key = f"{key_prefix}:{client_ip}"
            now = time.monotonic()

            with _LOCK:
                timestamps = [t for t in _REQUEST_LOG[bucket_key] if now - t < window_seconds]
                if len(timestamps) >= max_requests:
                    retry_after = max(1, int(window_seconds - (now - timestamps[0])))
                    resp = jsonify({
                        "error": "Too many requests. Please wait before trying again.",
                        "retry_after_seconds": retry_after,
                    })
                    resp.status_code = 429
                    resp.headers["Retry-After"] = str(retry_after)
                    return resp
                timestamps.append(now)
                _REQUEST_LOG[bucket_key] = timestamps

            return fn(*args, **kwargs)
        return wrapper
    return decorator
