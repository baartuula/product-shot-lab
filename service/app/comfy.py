"""Small Comfy Cloud client (API v2), ported from the batch series script. The key stays in memory and is stripped from every error."""
import time
from urllib.parse import urlparse

import httpx


class ApiError(Exception):
    """The request failed and we know it: nothing was accepted."""

    def __init__(self, msg, code="", status=0):
        super().__init__(msg)
        self.code, self.status = code, status

    @property
    def passing(self):
        """No connection, a busy server or a server fault: worth asking again."""
        return self.status in (0, 429) or self.status >= 500


class Unknown(Exception):
    """We cannot tell whether the job was accepted. Never submit it again under a new key."""


class DuplicateKey(Exception):
    """The server has already seen this Idempotency-Key, so an earlier attempt got through."""


class Client:
    def __init__(self, base_url, key, sleep=time.sleep, attempts=5, timeout=60, transport=None):
        if urlparse(base_url).scheme != "https":
            raise ValueError("the Comfy address must use https")
        self.base, self._key, self.sleep, self.attempts = base_url.rstrip("/"), key, sleep, attempts
        # trust_env=False: no .netrc surprises. Two clients, because the storage host must never see the key.
        self.http = httpx.Client(timeout=timeout, transport=transport, trust_env=False, follow_redirects=False)
        self.storage = httpx.Client(timeout=timeout, transport=transport, trust_env=False)

    def clean(self, text):
        return str(text).replace(self._key, "[key removed]")[:400]

    def _once(self, method, path, v1=False, headers=None, **kw):
        auth = {"X-API-Key": self._key} if v1 else {"Authorization": f"Bearer {self._key}"}
        return self.http.request(method, self.base + path, headers={**(headers or {}), **auth}, **kw)

    def _error(self, r):
        try:
            e = r.json().get("error") or {}
            e = e if isinstance(e, dict) else {"message": e}
        except (ValueError, AttributeError):
            e = {}
        code = str(e.get("code", ""))
        return ApiError(self.clean(f"HTTP {r.status_code} {code} {e.get('message', '')}".strip()), code, r.status_code)

    def _wait(self, i, r=None):
        try:
            after = float(r.headers.get("Retry-After", "")) if r is not None else 0
        except ValueError:
            after = 0
        self.sleep(min(60, max(after, 2 ** i)))

    def _safe(self, method, path, attempts=None, **kw):
        """For calls that cost nothing and may be repeated: reads, uploads, cancel."""
        last, attempts = None, attempts or self.attempts
        for i in range(attempts):
            r = None
            try:
                r = self._once(method, path, **kw)
                if r.status_code < 400:
                    return r
                last = self._error(r)
                if not last.passing:
                    raise last
            except httpx.HTTPError as e:
                last = ApiError(self.clean(f"network error: {type(e).__name__}"))
            if i + 1 < attempts:
                self._wait(i, r)
        raise last from None

    def upload(self, data: bytes, name, content_type) -> str:
        # a list keeps the order: the file part must be last
        files = [("content_type", (None, content_type)), ("file_path", (None, name)), ("file", (name, data, content_type))]
        return self._safe("POST", "/api/v2/assets", files=files).json()["id"]

    def submit(self, graph, idem, unclear=False) -> str:
        """Every retry reuses the same Idempotency-Key, so it cannot create a second paid job.
        unclear=True: an earlier run may already have sent this request, so no answer here can prove that nothing was accepted."""
        for i in range(self.attempts):
            r = None
            try:
                r = self._once("POST", "/api/v2/jobs", json={"workflow": graph}, headers={"Idempotency-Key": idem})
            except httpx.HTTPError:
                unclear = True
            if r is not None:
                if r.status_code < 300:
                    try:
                        return r.json()["id"]
                    except (ValueError, KeyError):
                        unclear = True
                else:
                    e = self._error(r)
                    if e.code == "idempotency_key_reuse":
                        raise DuplicateKey()
                    if r.status_code >= 500:
                        unclear = True
                    elif r.status_code != 429:
                        if unclear:
                            raise Unknown(f"earlier attempt unclear, then: {e}")
                        raise e
            if i + 1 < self.attempts:
                self._wait(i, r)
        if unclear:
            raise Unknown("no clear answer from the server after all attempts")
        raise ApiError("queue is full, nothing was submitted", "queue_full", 429)

    def find_by_tag(self, tag, looks=4) -> str | None:
        """Find a job whose graph carries our unique file name tag. Read-only (API v1)."""
        for i in range(looks):
            listing = self._safe("GET", "/api/jobs", params={"limit": 50, "sort_by": "create_time", "sort_order": "desc"}, v1=True)
            for j in listing.json()["jobs"]:
                if tag in self._safe("GET", f"/api/jobs/{j['id']}", v1=True).text:
                    return j["id"]
            if i + 1 < looks:
                self._wait(i + 1)
        return None

    def job(self, job_id) -> dict:
        return self._safe("GET", f"/api/v2/jobs/{job_id}", attempts=2).json()  # the caller keeps asking

    def cancel(self, job_id):
        self._safe("POST", f"/api/v2/jobs/{job_id}/cancel", attempts=2)  # the caller tries again

    def download(self, asset_id) -> bytes:
        """The content endpoint redirects to a signed storage address."""
        last = None
        for i in range(self.attempts):
            r = self._safe("GET", f"/api/v2/assets/{asset_id}/content")
            if not r.is_redirect:
                return r.content
            try:
                f = self.storage.get(r.headers["Location"])
                if f.status_code == 200:
                    return f.content
                last = ApiError(f"download failed: HTTP {f.status_code}")
            except httpx.HTTPError as e:
                last = ApiError(f"download failed: {type(e).__name__}")
            if i + 1 < self.attempts:
                self._wait(i)
        raise last
