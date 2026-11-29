"""In-process WebSocket fan-out for group chat.

Holds the open sockets of this process, keyed by employee. Fine while the
backend runs as a single uvicorn process (hrms-backend.service). With more
workers or servers, replace publish() with Redis pub/sub or Postgres
LISTEN/NOTIFY so an event reaches sockets held by the other processes.

REST routes are sync and run in FastAPI's threadpool, so publish() hands the
send over to the event loop with run_coroutine_threadsafe.
"""

import asyncio
import logging
from collections import defaultdict
from uuid import UUID

from fastapi import WebSocket
from fastapi.encoders import jsonable_encoder

log = logging.getLogger(__name__)


class ChatHub:
    def __init__(self) -> None:
        self._sockets: dict[UUID, set[WebSocket]] = defaultdict(set)
        # company_id -> {employee_id: open socket count} for org moderators,
        # who get every group's events without being members.
        self._moderators: dict[UUID, dict[UUID, int]] = defaultdict(dict)
        self._loop: asyncio.AbstractEventLoop | None = None

    def register(self, employee_id: UUID, ws: WebSocket,
                 company_id: UUID | None = None, is_moderator: bool = False) -> None:
        """Call from the event loop once the socket is authenticated."""
        self._loop = asyncio.get_running_loop()
        self._sockets[employee_id].add(ws)
        if is_moderator and company_id is not None:
            mods = self._moderators[company_id]
            mods[employee_id] = mods.get(employee_id, 0) + 1

    def unregister(self, employee_id: UUID, ws: WebSocket,
                   company_id: UUID | None = None, is_moderator: bool = False) -> None:
        conns = self._sockets.get(employee_id)
        if conns is not None and ws in conns:
            conns.discard(ws)
            if not conns:
                self._sockets.pop(employee_id, None)
            if is_moderator and company_id is not None:
                mods = self._moderators.get(company_id, {})
                left = mods.get(employee_id, 0) - 1
                if left > 0:
                    mods[employee_id] = left
                else:
                    mods.pop(employee_id, None)

    def moderators(self, company_id: UUID) -> list[UUID]:
        """Moderators of this company with an open socket in this process."""
        return list(self._moderators.get(company_id, {}))

    async def _send(self, employee_ids: list[UUID], payload: dict) -> None:
        for emp_id in employee_ids:
            for ws in list(self._sockets.get(emp_id, ())):
                try:
                    await ws.send_json(payload)
                except Exception:
                    pass  # closed mid-send; the socket's own loop unregisters it

    def publish(self, employee_ids, event: str, data: dict) -> None:
        """Push an event to every open socket of these employees. Safe to call
        from sync code (threadpool) after the DB commit."""
        loop = self._loop
        ids = [i for i in set(employee_ids) if i in self._sockets]
        if loop is None or not ids or loop.is_closed():
            return
        payload = jsonable_encoder({"type": event, **data})
        try:
            asyncio.run_coroutine_threadsafe(self._send(ids, payload), loop)
        except RuntimeError:
            log.warning("chat hub: event loop unavailable, dropped %s", event)


hub = ChatHub()
