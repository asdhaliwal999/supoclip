"""
Crowd and Audience Signals Analysis Engine.

Extracts candidate highlight clips deterministically from:
1. Video Comments (mining viewer timestamps and top upvoted moments).
2. Live Chat Replay (sliding window emoji clustering and velocity spike detection).
"""

from __future__ import annotations

import json
import logging
import math
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

# Timestamp patterns in comments:
# 1. H:MM:SS or HH:MM:SS (e.g. 1:13:46, 02:42:58)
# 2. M:SS, MM:SS, or MMM:SS (e.g. 9:20, 42:10, 75:20)
# 3. Verbal format: 1h 30m, 2hr 15min
TIMESTAMP_REGEX = re.compile(
    r"(?<![\d/])(?:(?:(\d{1,2}):([0-5]\d):([0-5]\d))|(?:(\d{1,3}):([0-5]\d))|(\d{1,2})\s*(?:hours?|hrs?|h)\s*(\d{1,2})\s*(?:minutes?|mins?|m)?)(?![\d/])",
    re.IGNORECASE,
)

# Category Emojis and Keywords for Live Chat
FUNNY_INDICATORS = frozenset({
    "😂", "🤣", "💀", "😭", "☠️",
    "lmao", "lmfao", "lol", "rofl", "kekw", "omegalul", "dead", "hahaha", "haha",
})

HYPE_INDICATORS = frozenset({
    "🔥", "💥", "😱", "⚡", "🤯", "🚀", "👑",
    "pog", "poggers", "pogchamp", "w", "huge", "insane", "letsgo", "let's go", "wtf", "holy", "goat", "clutch",
})

EMOTIONAL_INDICATORS = frozenset({
    "🥺", "💔", "❤️", "😭", "😢", "sad", "rip", "f", "wholesome", "nooo", "widepeepohappy", "feelsbadman",
})


def format_timestamp(seconds: float) -> str:
    """Format seconds into MM:SS or HH:MM:SS."""
    sec = max(0, int(seconds))
    hrs = sec // 3600
    rem = sec % 3600
    mins = rem // 60
    secs = rem % 60
    if hrs > 0:
        return f"{hrs:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def parse_timestamp_seconds(text: str) -> Optional[int]:
    """Parse a timestamp string like '12:34', '1:02:34', or '1h 30m' into seconds."""
    match = TIMESTAMP_REGEX.search(text)
    if not match:
        return None
    h1, m1, s1, m2, s2, h3, m3 = match.groups()
    if h1 is not None:
        return int(h1) * 3600 + int(m1) * 60 + int(s1)
    if m2 is not None:
        return int(m2) * 60 + int(s2)
    if h3 is not None:
        return int(h3) * 3600 + int(m3 or 0) * 60
    return None


def _target_clip_seconds(clip_length: str) -> int:
    if clip_length == "short":
        return 20
    if clip_length == "long":
        return 60
    return 35  # auto or medium


def clean_comment_title(comment_text: str, max_chars: int = 60) -> str:
    """Clean a viewer comment into a readable hook title."""
    # Remove the timestamp itself
    cleaned = TIMESTAMP_REGEX.sub("", comment_text)
    # Remove leading/trailing non-alphanumeric punctuation
    cleaned = re.sub(r"^[\s\-:–—]+|[\s\-:–—]+$", "", cleaned)
    # Collapse multiple whitespaces
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        return "Audience Highlight"
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rsplit(" ", 1)[0] + "..."
    return cleaned


def is_spam_comment(text: str, parsed_timestamps: List[int]) -> bool:
    """Detect automated timestamp dumps, periodic synthetic intervals, or spam comments."""
    if not text or not parsed_timestamps:
        return False

    unique_ts = sorted(set(parsed_timestamps))
    num_ts = len(unique_ts)

    # Check 1: Periodic synthetic intervals (e.g. 0:00, 0:05, 0:10, 0:15 or 10m intervals)
    if num_ts >= 3:
        diffs = [unique_ts[i + 1] - unique_ts[i] for i in range(num_ts - 1)]
        # If 3 or more consecutive intervals are identical and >= 30 seconds
        consecutive_equal = 1
        max_consecutive_equal = 1
        for i in range(1, len(diffs)):
            if diffs[i] == diffs[i - 1] and diffs[i] >= 30:
                consecutive_equal += 1
                max_consecutive_equal = max(max_consecutive_equal, consecutive_equal)
            else:
                consecutive_equal = 1
        if max_consecutive_equal >= 3:
            return True

        # If >= 60% of all intervals in a list of >= 4 timestamps are identical
        from collections import Counter
        counts = Counter(diffs)
        most_common_diff, count = counts.most_common(1)[0]
        if most_common_diff >= 30 and count >= 3 and (count / len(diffs)) >= 0.6:
            return True

    # Check 2: Dense timestamp dumping with no meaningful descriptive words
    stripped = TIMESTAMP_REGEX.sub(" ", text)
    # Extract alphabetic words (ignore pure numbers, symbols, single letters)
    words = [w for w in re.findall(r"\b[a-zA-Z]{2,}\b", stripped)]

    # If a comment dumps 3+ timestamps but has virtually zero real words
    if num_ts >= 3 and len(words) < max(2, int(num_ts * 0.5)):
        return True

    # If a comment has 6+ timestamps and less than 1 word per timestamp
    if num_ts >= 6 and len(words) < num_ts:
        return True

    # Check 3: Known spam indicators (crypto/telegram/whatsapp/bot links)
    lower = text.lower()
    spam_keywords = ["t.me/", "telegram", "whatsapp", "wa.me/", "crypto", "invest", "subscribe to my", "check out my channel"]
    if any(kw in lower for kw in spam_keywords):
        return True

    return False


def extract_comment_highlights(
    comments: List[Dict[str, Any]],
    duration_seconds: float = 0.0,
    clip_length: str = "auto",
    max_clips: Optional[int] = None,
    **kwargs: Any,
) -> List[Dict[str, Any]]:
    """Mine candidate highlight clips from video comments containing timestamps.

    Ranks by like count, repetition frequency, and surrounding enthusiasm.
    """
    if not comments:
        return []

    if duration_seconds <= 0:
        duration_seconds = float(kwargs.get("duration") or kwargs.get("total_duration") or 86400.0)

    target_duration = _target_clip_seconds(clip_length)
    if "clip_duration_seconds" in kwargs and kwargs["clip_duration_seconds"]:
        target_duration = int(kwargs["clip_duration_seconds"])
    candidates: List[Dict[str, Any]] = []

    for comment in comments:
        text = str(comment.get("text") or comment.get("content") or "").strip()
        if not text:
            continue
        likes = int(comment.get("like_count") or comment.get("likes") or 0)

        comment_matches: List[Tuple[int, int, int]] = []
        seen_ts = set()
        # Find all timestamp mentions in this comment
        for match in TIMESTAMP_REGEX.finditer(text):
            h1, m1, s1, m2, s2, h3, m3 = match.groups()
            if h1 is not None:
                hours = int(h1)
                if hours > 12:
                    continue
                ts = hours * 3600 + int(m1) * 60 + int(s1)
            elif m2 is not None:
                ts = int(m2) * 60 + int(s2)
            elif h3 is not None:
                hours = int(h3)
                if hours > 12:
                    continue
                ts = hours * 3600 + int(m3 or 0) * 60
            else:
                continue

            # Timestamp must fall within video duration
            if ts < 0 or (duration_seconds > 0 and ts >= duration_seconds):
                continue

            if ts not in seen_ts:
                seen_ts.add(ts)
                comment_matches.append((ts, match.start(), match.end()))

        if not comment_matches:
            continue

        # Reject spam comments (e.g. robotic 5-minute interval dumps or wordless timestamp lists)
        if is_spam_comment(text, [m[0] for m in comment_matches]):
            logger.info("Ignoring spam comment with %d timestamps: %.50s...", len(comment_matches), text)
            continue

        # For legitimate comments with multiple timestamps (e.g. chapters), associate each
        # timestamp with its specific line/sentence instead of duplicating the entire comment.
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        for ts, start_idx, end_idx in comment_matches:
            snippet = ""
            if len(lines) > 1:
                for line in lines:
                    if TIMESTAMP_REGEX.search(line):
                        try:
                            line_ts = parse_timestamp_seconds(line)
                            if line_ts == ts:
                                snippet = line
                                break
                        except Exception:
                            pass
            if not snippet:
                snippet = text

            candidates.append({
                "timestamp": ts,
                "text": snippet,
                "likes": likes,
                "author": comment.get("author") or comment.get("author_name") or comment.get("authorDisplayName", ""),
            })

    if not candidates:
        return []

    # Cluster timestamps within a 20-second gap of the cluster start
    candidates.sort(key=lambda c: c["timestamp"])
    clusters: List[List[Dict[str, Any]]] = []
    current_cluster: List[Dict[str, Any]] = []

    for cand in candidates:
        if not current_cluster:
            current_cluster.append(cand)
        elif abs(cand["timestamp"] - current_cluster[0]["timestamp"]) <= 20:
            current_cluster.append(cand)
        else:
            clusters.append(current_cluster)
            current_cluster = [cand]
    if current_cluster:
        clusters.append(current_cluster)

    scored_clusters = []
    for cluster in clusters:
        # Score = base (10) + duplicate bonus (15 per comment) + like weighted score
        duplicate_count = len(cluster)
        max_likes = max(c["likes"] for c in cluster)
        total_likes = sum(c["likes"] for c in cluster)

        best_cand = max(cluster, key=lambda c: c["likes"])
        # Anchor timestamp: always choose the least (earliest) timestamp in the cluster
        # so the setup and context leading up to the action is never cut off
        anchor_ts = min(c["timestamp"] for c in cluster)

        # Score emphasizes like counts heavily while rewarding duplicate community mentions
        score = 20 + min(max_likes * 0.5, 60) + min(duplicate_count * 10, 20)

        # Build clip start around timestamp with 3-second lead-in for in-game visuals/reactions
        lead_in = 3
        start = max(0, anchor_ts - lead_in)
        target_clip_sec = max(30, min(60, target_duration if target_duration else 35))
        end = min(int(duration_seconds), start + target_clip_sec)
        if end - start < 15:
            continue

        hook_title = clean_comment_title(best_cand["text"])

        # 1-minute window around comment timestamp for download
        window_lead = 3
        win_start = max(0, anchor_ts - window_lead)
        win_end = min(int(duration_seconds), win_start + 60)

        scored_clusters.append({
            "start_time": format_timestamp(start),
            "end_time": format_timestamp(end),
            "start_seconds": start,
            "end_seconds": end,
            "anchor_timestamp": anchor_ts,
            "anchor_time_str": format_timestamp(anchor_ts),
            "window_start": win_start,
            "window_end": win_end,
            "window_start_str": format_timestamp(win_start),
            "window_end_str": format_timestamp(win_end),
            "text": best_cand["text"],
            "author": best_cand.get("author", ""),
            "likes": total_likes,
            "hook_title": hook_title,
            "relevance_score": min(1.0, 0.70 + (score / 300.0)),
            "reasoning": f"Highlighted by viewer comments ({total_likes} likes, {duplicate_count} mentions)",
            "virality_score": int(min(98, score)),
            "hook_type": "Viewer Favorite",
            "detection_source": "comment",
        })

    # Sort descending by highest likes first (primary), then virality score (secondary)
    scored_clusters.sort(key=lambda x: (x.get("likes", 0), x.get("virality_score", 0)), reverse=True)
    if max_clips and max_clips > 0:
        return scored_clusters[:max_clips]
    return scored_clusters


def extract_comment_candidate_windows(
    comments: List[Dict[str, Any]],
    duration_seconds: float = 0.0,
    window_seconds: int = 60,
    lead_in_seconds: int = 3,
    max_clips: int = 10,
    **kwargs: Any,
) -> List[Dict[str, Any]]:
    """Extract candidate video windows (default 1 minute) around top comment timestamp clusters.

    Returns candidate ranges with 3s lead-in and 60s total window, formatted
    for direct video section download and downstream LLM refinement.
    """
    highlights = extract_comment_highlights(
        comments,
        duration_seconds=duration_seconds,
        clip_length=kwargs.get("clip_length", "auto"),
        max_clips=max_clips,
        **kwargs,
    )
    if not highlights:
        return []

    windows = []
    for h in highlights:
        w_start = int(h.get("window_start", max(0, h["anchor_timestamp"] - lead_in_seconds)))
        w_end = int(h.get("window_end", min(int(duration_seconds) if duration_seconds > 0 else 86400, w_start + window_seconds)))
        windows.append({
            "start_time": format_timestamp(w_start),
            "end_time": format_timestamp(w_end),
            "start_seconds": w_start,
            "end_seconds": w_end,
            "window_start": w_start,
            "window_end": w_end,
            "window_start_str": format_timestamp(w_start),
            "window_end_str": format_timestamp(w_end),
            "source_ranges": [(w_start, w_end)],
            "anchor_timestamp": h.get("anchor_timestamp", h["start_seconds"]),
            "anchor_time_str": h.get("anchor_time_str", h["start_time"]),
            "text": h["text"],
            "hook_title": h["hook_title"],
            "virality_score": h["virality_score"],
            "relevance_score": h["relevance_score"],
            "reasoning": h["reasoning"],
            "detection_source": "comment",
        })
    return windows


def analyze_chat_replay_spikes(
    chat_events: List[Dict[str, Any]],
    duration_seconds: float = 0.0,
    clip_length: str = "auto",
    bucket_seconds: int = 10,
    max_clips: int = 10,
    **kwargs: Any,
) -> List[Dict[str, Any]]:
    """Detect excitement and emotion spikes from live chat replay events.

    Categorizes spikes into Funny, Hype, or Emotional based on emoji clustering.
    """
    if not chat_events:
        return []

    if duration_seconds <= 0:
        duration_seconds = float(kwargs.get("duration") or kwargs.get("total_duration") or 86400.0)

    target_duration = _target_clip_seconds(clip_length)
    if "clip_duration_seconds" in kwargs and kwargs["clip_duration_seconds"]:
        target_duration = int(kwargs["clip_duration_seconds"])
    num_buckets = int(math.ceil(duration_seconds / bucket_seconds)) + 1

    bucket_counts = [0] * num_buckets
    bucket_funny = [0] * num_buckets
    bucket_hype = [0] * num_buckets
    bucket_emotional = [0] * num_buckets

    for event in chat_events:
        # Resolve timestamp from event
        offset_msec = (
            event.get("videoOffsetTimeMsec")
            or event.get("offset_time_msec")
            or event.get("offset_time")
        )
        if offset_msec is None:
            continue
        try:
            offset_sec = float(offset_msec) / 1000.0 if float(offset_msec) > 1000 else float(offset_msec)
        except (ValueError, TypeError):
            continue

        if offset_sec < 0 or offset_sec >= duration_seconds:
            continue

        bucket_idx = int(offset_sec // bucket_seconds)
        if 0 <= bucket_idx < num_buckets:
            bucket_counts[bucket_idx] += 1
            msg = str(event.get("message") or event.get("text") or "").lower()

            for indicator in FUNNY_INDICATORS:
                if indicator in msg:
                    bucket_funny[bucket_idx] += 1
            for indicator in HYPE_INDICATORS:
                if indicator in msg:
                    bucket_hype[bucket_idx] += 1
            for indicator in EMOTIONAL_INDICATORS:
                if indicator in msg:
                    bucket_emotional[bucket_idx] += 1

    active_counts = [c for c in bucket_counts if c > 0]
    if not active_counts:
        return []

    mean = sum(active_counts) / len(active_counts)
    variance = sum((c - mean) ** 2 for c in active_counts) / max(1, len(active_counts))
    std = math.sqrt(variance)

    spikes: List[Dict[str, Any]] = []
    # Identify buckets where count is above average or has strong emotion indicators
    threshold = max(mean + std * 0.8, 3.0)

    for i, count in enumerate(bucket_counts):
        funny = bucket_funny[i]
        hype = bucket_hype[i]
        emotional = bucket_emotional[i]
        has_emotion = (funny >= 2 or hype >= 2 or emotional >= 2)

        if count >= threshold or (count >= mean and has_emotion):
            center_sec = int(i * bucket_seconds)

            # Determine dominant emotion
            if funny >= hype and funny >= emotional and funny > 0:
                mood = "Funny"
                mood_emoji = "😂"
            elif hype >= funny and hype >= emotional and hype > 0:
                mood = "Hype"
                mood_emoji = "🔥"
            elif emotional > 0:
                mood = "Emotional"
                mood_emoji = "❤️"
            else:
                mood = "Reaction"
                mood_emoji = "⚡"

            z_score = (count - mean) / (std + 1e-5)
            score = int(min(98, 60 + z_score * 8))

            # Build window: Chat reacts during or shortly after the moment,
            # so lead-in before chat spike is 60%, follow-through 40%
            lead_in = int(target_duration * 0.60)
            start = max(0, center_sec - lead_in)
            end = min(int(duration_seconds), start + target_duration)
            if end - start < 15:
                continue

            spikes.append({
                "start_time": format_timestamp(start),
                "end_time": format_timestamp(end),
                "start_seconds": start,
                "end_seconds": end,
                "text": f"Live Chat Reaction ({mood}) with {count} messages/window",
                "hook_title": f"{mood_emoji} {mood} Chat Reaction",
                "relevance_score": min(1.0, 0.75 + (score / 350.0)),
                "reasoning": f"Live chat spike: {count} messages ({z_score:.1f}σ above avg) with {mood.lower()} emojis",
                "virality_score": score,
                "hook_type": f"Chat {mood}",
                "detection_source": "chat",
                "burn_hook_title": False,
                "workflow_meta": {
                    "detection_source": "chat",
                    "burn_hook_title": False,
                },
            })

    if not spikes:
        return []

    # Deduplicate overlapping spikes (keep highest virality score)
    spikes.sort(key=lambda s: s["virality_score"], reverse=True)
    deduped: List[Dict[str, Any]] = []
    for s in spikes:
        overlap = any(
            not (s["end_seconds"] < existing["start_seconds"] or s["start_seconds"] > existing["end_seconds"])
            for existing in deduped
        )
        if not overlap:
            deduped.append(s)

    return deduped[:max_clips]


def fetch_youtube_comments(
    url: str,
    task_id: Optional[str] = None,
    max_comments: int = 300,
) -> List[Dict[str, Any]]:
    """Fetch video comments using yt-dlp with task-specific cookies if available."""
    import yt_dlp
    from ..youtube_proxy import get_cookie_file_path, get_js_runtimes_opts

    ydl_opts: Dict[str, Any] = {
        "skip_download": True,
        "extract_flat": False,
        "getcomments": True,
        "max_comments": max_comments,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 20,
    }

    cookie_file = get_cookie_file_path(task_id)
    if cookie_file:
        ydl_opts["cookiefile"] = cookie_file

    js_runtimes = get_js_runtimes_opts()
    if js_runtimes:
        ydl_opts["js_runtimes"] = js_runtimes

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            if not info:
                return []
            comments = info.get("comments") or []
            return list(comments)
    except Exception as exc:
        logger.warning("Could not fetch YouTube comments for %s: %s", url, exc)
        return []


def fetch_youtube_live_chat(
    url: str,
    task_id: Optional[str] = None,
    temp_dir: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    """Download and parse live chat replay if the stream or video has one."""
    import yt_dlp
    from ..config import get_config
    from ..youtube_proxy import get_cookie_file_path, get_js_runtimes_opts

    work_dir = temp_dir or Path(get_config().temp_dir)
    work_dir.mkdir(parents=True, exist_ok=True)
    out_stem = f"chat_{task_id or 'anon'}"
    outtmpl = str(work_dir / f"{out_stem}.%(ext)s")

    ydl_opts: Dict[str, Any] = {
        "skip_download": True,
        "writesubtitles": True,
        "subtitleslangs": ["live_chat"],
        "outtmpl": outtmpl,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 25,
    }

    cookie_file = get_cookie_file_path(task_id)
    if cookie_file:
        ydl_opts["cookiefile"] = cookie_file

    js_runtimes = get_js_runtimes_opts()
    if js_runtimes:
        ydl_opts["js_runtimes"] = js_runtimes

    chat_file = work_dir / f"{out_stem}.live_chat.json"

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.download([url])

        if not chat_file.is_file():
            return []

        events: List[Dict[str, Any]] = []
        with open(chat_file, "r", encoding="utf-8", errors="replace") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    raw_event = json.loads(line)
                    # Resolve message and offset time
                    replay_action = raw_event.get("replayChatItemAction", {})
                    actions = replay_action.get("actions", [])
                    offset_msec = replay_action.get("videoOffsetTimeMsec")

                    msg_text = ""
                    for act in actions:
                        item = act.get("addChatItemAction", {}).get("item", {})
                        renderer = item.get("liveChatTextMessageRenderer", {})
                        runs = renderer.get("message", {}).get("runs", [])
                        msg_text = " ".join(r.get("text", "") for r in runs if "text" in r)
                        if not offset_msec:
                            offset_msec = renderer.get("timestampUsec")

                    if msg_text and offset_msec:
                        events.append({
                            "message": msg_text,
                            "videoOffsetTimeMsec": offset_msec,
                        })
                except Exception:
                    continue

        return events

    except Exception as exc:
        logger.warning("Could not download live chat replay for %s: %s", url, exc)
        return []
    finally:
        if chat_file.is_file():
            try:
                chat_file.unlink(missing_ok=True)
            except Exception:
                pass
