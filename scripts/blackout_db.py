#!/usr/bin/env python3
"""
Blackout v3 — Persistent SQLite + FTS5 Storage Engine (pure Python 3 stdlib).
Stores durable memories, multi-chat history, agent clusters, and LAN comms/locations
in a single portable SQLite file (data/memory.db).
"""

from __future__ import annotations

import json
import re
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def new_id(prefix: str = "") -> str:
    raw = uuid.uuid4().hex[:12]
    return f"{prefix}_{raw}" if prefix else raw


BUILTIN_CLUSTERS: list[dict[str, Any]] = [
    {
        "id": "build-and-ship",
        "name": "Build & Ship",
        "icon": "⚡",
        "description": "Code architecture, product copy & technical analysis working in sequence.",
        "agent_ids": ["coder", "writer", "analyst"],
        "mode": "sequential",
        "builtin": 1,
    },
    {
        "id": "field-ops",
        "name": "Field Ops",
        "icon": "🛰",
        "description": "Route planning, off-grid readiness & rapid tactical coordination.",
        "agent_ids": ["navigator", "survival", "general"],
        "mode": "sequential",
        "builtin": 1,
    },
    {
        "id": "strategy-room",
        "name": "Strategy Room",
        "icon": "◈",
        "description": "Deep analysis, crisp messaging & unified executive synthesis.",
        "agent_ids": ["analyst", "writer", "general"],
        "mode": "synthesis",
        "builtin": 1,
    },
]

# Pure-Python deterministic memory extraction patterns (zero extra LLM round-trips)
_EXTRACT_PATTERNS: list[tuple[re.Pattern[str], str, str]] = [
    (re.compile(r"\bmy name is\s+([A-Z][A-Za-z0-9'\- ]{1,40}?)(?:[.,;!?\n]|\band\b|\bi\b|$)", re.I), "identity", "User's name is {0}"),
    (re.compile(r"\bcall me\s+([A-Za-z0-9'\- ]{2,32}?)(?:[.,;!?\n]|\bplease\b|$)", re.I), "identity", "User prefers to be called {0}"),
    (re.compile(r"\bmy callsign is\s+([A-Za-z0-9\-_]{2,24})", re.I), "comms", "User's callsign is {0}"),
    (re.compile(r"\b(?:i live in|i'm based in|i am based in|my home is in|my city is)\s+([A-Za-z][A-Za-z0-9,'\- ]{2,50}?)(?:[.;!?\n]|$)", re.I), "location", "User lives in {0}"),
    (re.compile(r"\b(?:remember that|remember:|don't forget that|dont forget that)\s+(.{4,180}?)(?:[\n]|$)", re.I), "note", "{0}"),
    (re.compile(r"\b(?:i prefer|always use|my preference is)\s+(.{4,140}?)(?:[.;!?\n]|$)", re.I), "preference", "User prefers {0}"),
    (re.compile(r"\b(?:i work as|my job is|my role is)\s+(.{3,80}?)(?:[.,;!?\n]|$)", re.I), "profile", "User works as {0}"),
]


def _fts_query(raw: str) -> str:
    tokens = re.findall(r"[A-Za-z0-9_]+", raw or "")
    if not tokens:
        return ""
    return " OR ".join(f'"{t}"*' for t in tokens[:12])


class BlackoutDB:
    """Thread-safe SQLite + FTS5 store for Blackout v3."""

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path).resolve()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA foreign_keys=ON;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")
            self._init_schema()
            self._seed_clusters()

    def close(self) -> None:
        with self._lock:
            try:
                self._conn.close()
            except Exception:
                pass

    def _init_schema(self) -> None:
        cur = self._conn.cursor()
        cur.executescript(
            """
            CREATE TABLE IF NOT EXISTS memories (
                id TEXT PRIMARY KEY,
                content TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'general',
                source TEXT NOT NULL DEFAULT 'user',
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
                mem_id UNINDEXED,
                content,
                category
            );

            CREATE TABLE IF NOT EXISTS chats (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                agent_id TEXT NOT NULL DEFAULT 'general',
                cluster_id TEXT,
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
                role TEXT NOT NULL,
                agent_name TEXT,
                content TEXT NOT NULL,
                meta_json TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, created_at);

            CREATE TABLE IF NOT EXISTS clusters (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                icon TEXT NOT NULL DEFAULT '✦',
                description TEXT NOT NULL DEFAULT '',
                agent_ids_json TEXT NOT NULL,
                mode TEXT NOT NULL DEFAULT 'sequential',
                builtin INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS comms_messages (
                id TEXT PRIMARY KEY,
                sender TEXT NOT NULL,
                channel TEXT NOT NULL DEFAULT 'general',
                text TEXT NOT NULL,
                lat REAL,
                lon REAL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_comms_channel ON comms_messages(channel, created_at);

            CREATE TABLE IF NOT EXISTS comms_locations (
                callsign TEXT PRIMARY KEY,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                accuracy REAL,
                note TEXT NOT NULL DEFAULT '',
                ts TEXT NOT NULL
            );
            """
        )
        self._conn.commit()

    def _seed_clusters(self) -> None:
        now = utc_now_iso()
        cur = self._conn.cursor()
        for c in BUILTIN_CLUSTERS:
            cur.execute(
                """
                INSERT OR IGNORE INTO clusters (id, name, icon, description, agent_ids_json, mode, builtin, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    c["id"],
                    c["name"],
                    c["icon"],
                    c["description"],
                    json.dumps(c["agent_ids"]),
                    c["mode"],
                    c["builtin"],
                    now,
                ),
            )
        self._conn.commit()

    # ------------------------------------------------------------------
    # Memories (SQLite + FTS5)
    # ------------------------------------------------------------------
    @staticmethod
    def _row_to_memory(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "content": row["content"],
            "category": row["category"],
            "source": row["source"],
            "pinned": bool(row["pinned"]),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def list_memories(self, limit: int = 200) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM memories ORDER BY pinned DESC, updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [self._row_to_memory(r) for r in rows]

    def add_memory(
        self,
        content: str,
        category: str = "general",
        source: str = "user",
        pinned: bool = False,
    ) -> tuple[dict[str, Any], bool]:
        clean = " ".join(str(content or "").strip().split())
        if not clean:
            raise ValueError("Memory content cannot be empty.")
        cat = str(category or "general").strip().lower()[:32] or "general"
        src = str(source or "user").strip().lower()[:32] or "user"
        now = utc_now_iso()

        with self._lock:
            existing = self._conn.execute(
                "SELECT * FROM memories WHERE lower(trim(content)) = lower(?)",
                (clean,),
            ).fetchone()
            if existing:
                return self._row_to_memory(existing), True

            mem_id = new_id("mem")
            self._conn.execute(
                """
                INSERT INTO memories (id, content, category, source, pinned, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (mem_id, clean, cat, src, 1 if pinned else 0, now, now),
            )
            self._conn.execute(
                "INSERT INTO memories_fts (mem_id, content, category) VALUES (?, ?, ?)",
                (mem_id, clean, cat),
            )
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM memories WHERE id = ?", (mem_id,)).fetchone()
            return self._row_to_memory(row), False

    def update_memory(
        self,
        mem_id: str,
        content: str | None = None,
        category: str | None = None,
        pinned: bool | None = None,
    ) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM memories WHERE id = ?", (mem_id,)).fetchone()
            if not row:
                return None
            new_content = " ".join(str(content).strip().split()) if content is not None else row["content"]
            if not new_content:
                raise ValueError("Memory content cannot be empty.")
            new_cat = (str(category).strip().lower()[:32] or "general") if category is not None else row["category"]
            new_pinned = (1 if pinned else 0) if pinned is not None else row["pinned"]
            now = utc_now_iso()

            self._conn.execute(
                """
                UPDATE memories SET content = ?, category = ?, pinned = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_content, new_cat, new_pinned, now, mem_id),
            )
            self._conn.execute("DELETE FROM memories_fts WHERE mem_id = ?", (mem_id,))
            self._conn.execute(
                "INSERT INTO memories_fts (mem_id, content, category) VALUES (?, ?, ?)",
                (mem_id, new_content, new_cat),
            )
            self._conn.commit()
            updated = self._conn.execute("SELECT * FROM memories WHERE id = ?", (mem_id,)).fetchone()
            return self._row_to_memory(updated)

    def delete_memory(self, mem_id: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM memories WHERE id = ?", (mem_id,))
            self._conn.execute("DELETE FROM memories_fts WHERE mem_id = ?", (mem_id,))
            self._conn.commit()
            return cur.rowcount > 0

    def search_memories(self, query: str, limit: int = 20) -> list[dict[str, Any]]:
        q = (query or "").strip()
        if not q:
            return self.list_memories(limit=limit)
        fts = _fts_query(q)
        with self._lock:
            if fts:
                try:
                    rows = self._conn.execute(
                        """
                        SELECT m.*
                        FROM memories_fts f
                        JOIN memories m ON m.id = f.mem_id
                        WHERE memories_fts MATCH ?
                        ORDER BY m.pinned DESC, bm25(memories_fts), m.updated_at DESC
                        LIMIT ?
                        """,
                        (fts, limit),
                    ).fetchall()
                    if rows:
                        return [self._row_to_memory(r) for r in rows]
                except sqlite3.OperationalError:
                    pass
            like = f"%{q}%"
            rows = self._conn.execute(
                """
                SELECT * FROM memories
                WHERE content LIKE ? OR category LIKE ?
                ORDER BY pinned DESC, updated_at DESC
                LIMIT ?
                """,
                (like, like, limit),
            ).fetchall()
            return [self._row_to_memory(r) for r in rows]

    def auto_extract_memories(self, text: str, source: str = "auto") -> list[dict[str, Any]]:
        src_text = str(text or "").strip()
        if len(src_text) < 6:
            return []
        added: list[dict[str, Any]] = []
        seen_norms: set[str] = set()
        for pattern, category, template in _EXTRACT_PATTERNS:
            for match in pattern.finditer(src_text):
                val = " ".join(match.group(1).strip(' .,:;!?"\'').split())
                if len(val) < 2:
                    continue
                fact = template.format(val).strip()
                norm = fact.lower()
                if norm in seen_norms:
                    continue
                seen_norms.add(norm)
                mem, deduped = self.add_memory(fact, category=category, source=source, pinned=False)
                if not deduped:
                    added.append(mem)
        return added

    # ------------------------------------------------------------------
    # Multi-Chat History
    # ------------------------------------------------------------------
    @staticmethod
    def _row_to_chat(row: sqlite3.Row) -> dict[str, Any]:
        d = {
            "id": row["id"],
            "title": row["title"],
            "agent_id": row["agent_id"],
            "cluster_id": row["cluster_id"],
            "pinned": bool(row["pinned"]),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }
        keys = row.keys()
        if "message_count" in keys:
            d["message_count"] = int(row["message_count"] or 0)
        if "last_preview" in keys:
            d["last_preview"] = row["last_preview"] or ""
        return d

    @staticmethod
    def _row_to_message(row: sqlite3.Row) -> dict[str, Any]:
        meta: Any = None
        if row["meta_json"]:
            try:
                meta = json.loads(row["meta_json"])
            except Exception:
                meta = None
        return {
            "id": row["id"],
            "chat_id": row["chat_id"],
            "role": row["role"],
            "agent_name": row["agent_name"],
            "content": row["content"],
            "meta": meta,
            "created_at": row["created_at"],
        }

    def list_chats(self, query: str = "", limit: int = 200) -> list[dict[str, Any]]:
        q = (query or "").strip()
        with self._lock:
            if q:
                like = f"%{q}%"
                rows = self._conn.execute(
                    """
                    SELECT c.*,
                           (SELECT COUNT(*) FROM messages m WHERE m.chat_id = c.id) AS message_count,
                           (SELECT substr(m.content, 1, 120) FROM messages m WHERE m.chat_id = c.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_preview
                    FROM chats c
                    WHERE c.title LIKE ?
                       OR EXISTS (SELECT 1 FROM messages m WHERE m.chat_id = c.id AND m.content LIKE ?)
                    ORDER BY c.pinned DESC, c.updated_at DESC
                    LIMIT ?
                    """,
                    (like, like, limit),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    """
                    SELECT c.*,
                           (SELECT COUNT(*) FROM messages m WHERE m.chat_id = c.id) AS message_count,
                           (SELECT substr(m.content, 1, 120) FROM messages m WHERE m.chat_id = c.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_preview
                    FROM chats c
                    ORDER BY c.pinned DESC, c.updated_at DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            return [self._row_to_chat(r) for r in rows]

    def create_chat(
        self,
        title: str = "New Chat",
        agent_id: str = "general",
        cluster_id: str | None = None,
    ) -> dict[str, Any]:
        now = utc_now_iso()
        chat_id = new_id("chat")
        clean_title = (str(title or "New Chat").strip()[:120]) or "New Chat"
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO chats (id, title, agent_id, cluster_id, pinned, created_at, updated_at)
                VALUES (?, ?, ?, ?, 0, ?, ?)
                """,
                (chat_id, clean_title, str(agent_id or "general"), cluster_id, now, now),
            )
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM chats WHERE id = ?", (chat_id,)).fetchone()
            out = self._row_to_chat(row)
            out["message_count"] = 0
            out["last_preview"] = ""
            return out

    def get_chat(self, chat_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM chats WHERE id = ?", (chat_id,)).fetchone()
            if not row:
                return None
            msgs = self._conn.execute(
                "SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC, rowid ASC",
                (chat_id,),
            ).fetchall()
            chat = self._row_to_chat(row)
            chat["messages"] = [self._row_to_message(m) for m in msgs]
            chat["message_count"] = len(chat["messages"])
            return chat

    def update_chat(
        self,
        chat_id: str,
        title: str | None = None,
        pinned: bool | None = None,
        agent_id: str | None = None,
        cluster_id: str | None = "__KEEP__",
    ) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM chats WHERE id = ?", (chat_id,)).fetchone()
            if not row:
                return None
            new_title = (str(title).strip()[:120] or row["title"]) if title is not None else row["title"]
            new_pinned = (1 if pinned else 0) if pinned is not None else row["pinned"]
            new_agent = str(agent_id) if agent_id is not None else row["agent_id"]
            new_cluster = row["cluster_id"] if cluster_id == "__KEEP__" else cluster_id
            now = utc_now_iso()
            self._conn.execute(
                """
                UPDATE chats SET title = ?, pinned = ?, agent_id = ?, cluster_id = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_title, new_pinned, new_agent, new_cluster, now, chat_id),
            )
            self._conn.commit()
            updated = self._conn.execute("SELECT * FROM chats WHERE id = ?", (chat_id,)).fetchone()
            return self._row_to_chat(updated)

    def delete_chat(self, chat_id: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM chats WHERE id = ?", (chat_id,))
            self._conn.commit()
            return cur.rowcount > 0

    def add_message(
        self,
        chat_id: str,
        role: str,
        content: str,
        agent_name: str | None = None,
        meta: dict[str, Any] | None = None,
    ) -> dict[str, Any] | None:
        with self._lock:
            chat = self._conn.execute("SELECT * FROM chats WHERE id = ?", (chat_id,)).fetchone()
            if not chat:
                return None
            msg_id = new_id("msg")
            now = utc_now_iso()
            meta_json = json.dumps(meta) if meta is not None else None
            self._conn.execute(
                """
                INSERT INTO messages (id, chat_id, role, agent_name, content, meta_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (msg_id, chat_id, str(role), agent_name, str(content or ""), meta_json, now),
            )
            # Auto-title from first user message if still default
            new_title = chat["title"]
            if role == "user" and chat["title"] in ("New Chat", "Untitled", ""):
                first_line = " ".join(str(content or "").strip().splitlines()[:1]).strip()
                if first_line:
                    new_title = (first_line[:52] + "…") if len(first_line) > 52 else first_line
            self._conn.execute(
                "UPDATE chats SET title = ?, updated_at = ? WHERE id = ?",
                (new_title, now, chat_id),
            )
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM messages WHERE id = ?", (msg_id,)).fetchone()
            out = self._row_to_message(row)
            out["chat_title"] = new_title
            return out

    # ------------------------------------------------------------------
    # Agent Clusters
    # ------------------------------------------------------------------
    @staticmethod
    def _row_to_cluster(row: sqlite3.Row) -> dict[str, Any]:
        try:
            agent_ids = json.loads(row["agent_ids_json"])
        except Exception:
            agent_ids = []
        return {
            "id": row["id"],
            "name": row["name"],
            "icon": row["icon"],
            "description": row["description"],
            "agent_ids": agent_ids,
            "mode": row["mode"],
            "builtin": bool(row["builtin"]),
            "created_at": row["created_at"],
        }

    def list_clusters(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM clusters ORDER BY builtin DESC, created_at ASC"
            ).fetchall()
            return [self._row_to_cluster(r) for r in rows]

    def get_cluster(self, cluster_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM clusters WHERE id = ?", (cluster_id,)).fetchone()
            return self._row_to_cluster(row) if row else None

    def create_cluster(
        self,
        name: str,
        agent_ids: list[str],
        icon: str = "✦",
        description: str = "",
        mode: str = "sequential",
    ) -> dict[str, Any]:
        clean_name = str(name or "").strip()[:80]
        if not clean_name:
            raise ValueError("Cluster name is required.")
        clean_agents = [str(a).strip() for a in (agent_ids or []) if str(a).strip()]
        if len(clean_agents) < 2:
            raise ValueError("Select at least 2 agents for a cluster.")
        clean_mode = mode if mode in ("sequential", "synthesis") else "sequential"
        cid = new_id("clu")
        now = utc_now_iso()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO clusters (id, name, icon, description, agent_ids_json, mode, builtin, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    cid,
                    clean_name,
                    (str(icon or "✦").strip()[:4]) or "✦",
                    str(description or "").strip()[:240],
                    json.dumps(clean_agents),
                    clean_mode,
                    now,
                ),
            )
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM clusters WHERE id = ?", (cid,)).fetchone()
            return self._row_to_cluster(row)

    def update_cluster(
        self,
        cluster_id: str,
        name: str | None = None,
        agent_ids: list[str] | None = None,
        icon: str | None = None,
        description: str | None = None,
        mode: str | None = None,
    ) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM clusters WHERE id = ?", (cluster_id,)).fetchone()
            if not row:
                return None
            new_name = (str(name).strip()[:80] or row["name"]) if name is not None else row["name"]
            new_icon = (str(icon).strip()[:4] or row["icon"]) if icon is not None else row["icon"]
            new_desc = str(description).strip()[:240] if description is not None else row["description"]
            new_mode = mode if mode in ("sequential", "synthesis") else row["mode"]
            if agent_ids is not None:
                clean_agents = [str(a).strip() for a in agent_ids if str(a).strip()]
                if len(clean_agents) < 2:
                    raise ValueError("Select at least 2 agents for a cluster.")
                new_agents_json = json.dumps(clean_agents)
            else:
                new_agents_json = row["agent_ids_json"]
            self._conn.execute(
                """
                UPDATE clusters SET name = ?, icon = ?, description = ?, agent_ids_json = ?, mode = ?
                WHERE id = ?
                """,
                (new_name, new_icon, new_desc, new_agents_json, new_mode, cluster_id),
            )
            self._conn.commit()
            updated = self._conn.execute("SELECT * FROM clusters WHERE id = ?", (cluster_id,)).fetchone()
            return self._row_to_cluster(updated)

    def delete_cluster(self, cluster_id: str) -> tuple[bool, str]:
        with self._lock:
            row = self._conn.execute("SELECT builtin FROM clusters WHERE id = ?", (cluster_id,)).fetchone()
            if not row:
                return False, "Cluster not found."
            if row["builtin"]:
                return False, "Built-in clusters cannot be deleted."
            self._conn.execute("DELETE FROM clusters WHERE id = ?", (cluster_id,))
            self._conn.commit()
            return True, "Deleted."

    # ------------------------------------------------------------------
    # Offline LAN Comms & Live Location Sharing
    # ------------------------------------------------------------------
    def list_comms_messages(self, channel: str | None = None, limit: int = 150) -> list[dict[str, Any]]:
        with self._lock:
            if channel:
                rows = self._conn.execute(
                    """
                    SELECT * FROM comms_messages
                    WHERE channel = ?
                    ORDER BY created_at DESC, rowid DESC
                    LIMIT ?
                    """,
                    (channel, limit),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    """
                    SELECT * FROM comms_messages
                    ORDER BY created_at DESC, rowid DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            out = [
                {
                    "id": r["id"],
                    "sender": r["sender"],
                    "channel": r["channel"],
                    "text": r["text"],
                    "lat": r["lat"],
                    "lon": r["lon"],
                    "created_at": r["created_at"],
                }
                for r in reversed(rows)
            ]
            return out

    def add_comms_message(
        self,
        sender: str,
        text: str,
        channel: str = "general",
        lat: float | None = None,
        lon: float | None = None,
    ) -> dict[str, Any]:
        clean_sender = (str(sender or "Operator").strip()[:48]) or "Operator"
        clean_channel = (str(channel or "general").strip()[:48]) or "general"
        clean_text = str(text or "").strip()[:4000]
        if not clean_text:
            raise ValueError("Message text cannot be empty.")
        mid = new_id("cmsg")
        now = utc_now_iso()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO comms_messages (id, sender, channel, text, lat, lon, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (mid, clean_sender, clean_channel, clean_text, lat, lon, now),
            )
            self._conn.commit()
        return {
            "id": mid,
            "sender": clean_sender,
            "channel": clean_channel,
            "text": clean_text,
            "lat": lat,
            "lon": lon,
            "created_at": now,
        }

    def list_comms_locations(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM comms_locations ORDER BY ts DESC"
            ).fetchall()
            return [
                {
                    "callsign": r["callsign"],
                    "lat": r["lat"],
                    "lon": r["lon"],
                    "accuracy": r["accuracy"],
                    "note": r["note"],
                    "ts": r["ts"],
                }
                for r in rows
            ]

    def upsert_comms_location(
        self,
        callsign: str,
        lat: float,
        lon: float,
        accuracy: float | None = None,
        note: str = "",
        ts: str | None = None,
    ) -> dict[str, Any]:
        cs = (str(callsign or "Operator").strip()[:48]) or "Operator"
        lat_f = float(lat)
        lon_f = float(lon)
        if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0):
            raise ValueError("Latitude/longitude out of range.")
        acc_f = float(accuracy) if accuracy is not None else None
        clean_note = str(note or "").strip()[:200]
        when = str(ts or "").strip() or utc_now_iso()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO comms_locations (callsign, lat, lon, accuracy, note, ts)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(callsign) DO UPDATE SET
                    lat = excluded.lat,
                    lon = excluded.lon,
                    accuracy = excluded.accuracy,
                    note = excluded.note,
                    ts = excluded.ts
                """,
                (cs, lat_f, lon_f, acc_f, clean_note, when),
            )
            self._conn.commit()
        return {
            "callsign": cs,
            "lat": lat_f,
            "lon": lon_f,
            "accuracy": acc_f,
            "note": clean_note,
            "ts": when,
        }
