"""Deterministic, traceable feature extraction shared by training and inference."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

import pandas as pd

_TIMESTAMP_PATTERNS = (
    re.compile(r"\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)"),
    re.compile(r"\b(\d{4}/\d{2}/\d{2}[ T]\d{2}:\d{2}:\d{2})"),
    re.compile(r"\b([A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})"),
)
_LEVEL = re.compile(r"\b(TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERROR|ERR|FATAL|CRITICAL|CRIT|ALERT|EMERGENCY)\b", re.I)
_BRACKET_COMPONENT = re.compile(r"\[([A-Za-z0-9_.:/-]{2,64})\]")
_SYSLOG_COMPONENT = re.compile(r"\b\w{3}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\S+\s+([\w.-]+)(?:\[\d+\])?:")
_NORMALIZE = re.compile(r"\b[0-9a-f]{8}-[0-9a-f-]{27,}\b|\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b|\b0x[0-9a-f]+\b|\b\d+\b", re.I)
_TIME_PREFIX = re.compile(r"^\s*(?:\[[^]]+\]|\d{4}[-/]\d{2}[-/]\d{2}[T ]\S+|[A-Z][a-z]{2}\s+\d{1,2}\s+\S+)\s*")


def _normalized_message(message: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"\b([a-zA-Z_]+)=[\"']?[^\"'\s]+[\"']?", r"\1=<VAL>", _NORMALIZE.sub("<NUM>", message.lower()))).strip()


def _parse_timestamp(text: str) -> datetime | None:
    for pattern in _TIMESTAMP_PATTERNS:
        match = pattern.search(text)
        if not match:
            continue
        candidate = match.group(1).replace(",", ".")
        if candidate.endswith("Z"):
            candidate = candidate[:-1] + "+00:00"
        try:
            return datetime.fromisoformat(candidate)
        except ValueError:
            for fmt in ("%b %d %H:%M:%S",):
                try:
                    return datetime.strptime(candidate, fmt)
                except ValueError:
                    pass
    return None


def _row(record: dict[str, Any], previous_time: datetime | None) -> tuple[dict[str, Any], datetime | None]:
    raw = str(record.get("rawLine") or record.get("message") or "")[:20_000]
    timestamp = _parse_timestamp(raw)
    level_match = _LEVEL.search(raw)
    level = (level_match.group(1) if level_match else "unknown").upper()
    syslog_match = _SYSLOG_COMPONENT.search(raw)
    bracket_matches = _BRACKET_COMPONENT.findall(raw)
    component = syslog_match.group(1) if syslog_match else (bracket_matches[-1] if bracket_matches else "unknown")
    message = _TIME_PREFIX.sub("", raw)
    normalized = _normalized_message(message)
    words = re.findall(r"\b\w+\b", message)
    lower = message.lower()
    hour = timestamp.hour if timestamp else -1
    minute = timestamp.minute if timestamp else -1
    delta = 0.0
    if timestamp and previous_time:
        try:
            delta = abs((timestamp - previous_time).total_seconds())
        except TypeError:
            delta = 0.0
    next_previous = timestamp or previous_time
    return ({
        "text": normalized[:20_000],
        "component": component[:128],
        "severity": level,
        "hour": hour,
        "minute": minute,
        "message_length": len(message),
        "token_count": len(words),
        "digit_count": sum(ch.isdigit() for ch in message),
        "has_timestamp": int(timestamp is not None),
        "is_issue": int(any(term in lower for term in ("error", "failed", "failure", "exception", "critical", "fatal", "warning", "timeout"))),
        "time_delta_seconds": min(delta, 86_400.0),
        "normalized_signature": normalized,
    }, next_previous)


def feature_frame(records: list[dict[str, Any]]) -> pd.DataFrame:
    rows: list[dict[str, Any]] = []
    previous_time: datetime | None = None
    for record in records:
        row, previous_time = _row(record, previous_time)
        rows.append(row)
    if not rows:
        raise ValueError("At least one parsed log record is required for ML inference.")
    counts = pd.Series([row["normalized_signature"] for row in rows]).value_counts()
    for row in rows:
        row["repeated_signature_count"] = int(counts[row["normalized_signature"]])
        del row["normalized_signature"]
    return pd.DataFrame(rows)


def read_log_records(path: str) -> list[dict[str, Any]]:
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        return [{"rawLine": line.rstrip("\r\n")} for line in handle if line.strip()]
