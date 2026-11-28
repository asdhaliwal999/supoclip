import pytest
from src.media.crowd_signals import (
    format_timestamp,
    parse_timestamp_seconds,
    clean_comment_title,
    extract_comment_highlights,
    analyze_chat_replay_spikes,
)


def test_format_and_parse_timestamp():
    assert format_timestamp(45) == "00:45"
    assert format_timestamp(75) == "01:15"
    assert format_timestamp(3665) == "01:01:05"

    assert parse_timestamp_seconds("check this 12:34 haha") == 754
    assert parse_timestamp_seconds("start at 1:05:20") == 3920
    assert parse_timestamp_seconds("no timestamp here") is None


def test_clean_comment_title():
    raw = "14:20 bro when he dropped the cup 😂"
    assert clean_comment_title(raw) == "bro when he dropped the cup 😂"

    raw2 = "12:34 - the best part of the stream!!"
    assert clean_comment_title(raw2) == "the best part of the stream!!"


def test_extract_comment_highlights():
    comments = [
        {"text": "10:15 best joke ever", "like_count": 50},
        {"text": "10:20 lmao that joke was wild", "like_count": 30},
        {"text": "25:40 clutch victory right here 🔥", "like_count": 120},
        {"text": "55:00 outside video duration", "like_count": 10},
    ]

    highlights = extract_comment_highlights(comments, duration_seconds=1800, clip_length="auto")
    assert len(highlights) == 2

    # First should be the 25:40 moment (highest like count)
    top = highlights[0]
    assert top["start_seconds"] <= 1540 <= top["end_seconds"]
    assert top["detection_source"] == "comment"
    assert "clutch victory" in top["text"].lower()

    # Second should cluster 10:15 and 10:20 together
    second = highlights[1]
    assert second["start_seconds"] <= 618 <= second["end_seconds"]
    assert "best joke ever" in second["text"].lower()


def test_analyze_chat_replay_spikes():
    # Generate baseline chat events
    chat_events = []
    # 0s to 50s: steady 1 message per second
    for sec in range(0, 50):
        chat_events.append({"offset_time": sec * 1000, "message": "hello stream"})

    # 50s to 60s: big funny spike (30 messages with 😂 and KEKW)
    for _ in range(30):
        chat_events.append({"offset_time": 55 * 1000, "message": "BRO 😂😂😂 KEKW LMAO"})

    # 100s to 110s: big hype spike (35 messages with 🔥 POG)
    for _ in range(35):
        chat_events.append({"offset_time": 105 * 1000, "message": "POG 🔥🔥 WHAT A PLAY LETSGO"})

    spikes = analyze_chat_replay_spikes(chat_events, duration_seconds=300, clip_length="auto")
    assert len(spikes) >= 2

    # Should detect Hype and Funny
    sources = [s["detection_source"] for s in spikes]
    assert all(src == "chat" for src in sources)

    titles = " ".join(s["hook_title"] for s in spikes)
    assert "Hype" in titles or "Funny" in titles


def test_workflow_options_crowd_signals():
    from src.workflows.options import parse_workflow_request

    # Defaults are all True
    default_spec = parse_workflow_request({}, clip_length="auto")
    assert default_spec.options.analyze_transcript is True
    assert default_spec.options.analyze_comments is True
    assert default_spec.options.analyze_chat is True
    assert default_spec.options.to_json() == {}

    req_data = {
        "workflow": "highlights",
        "analyze_transcript": False,
        "analyze_comments": False,
        "analyze_chat": False,
    }
    spec = parse_workflow_request(req_data, clip_length="auto")
    assert spec.options.analyze_transcript is False
    assert spec.options.analyze_comments is False
    assert spec.options.analyze_chat is False

    # Test serialization round-trip: non-defaults (False) are serialized
    options_json = spec.options.to_json()
    assert options_json["analyze_transcript"] is False
    assert options_json["analyze_comments"] is False
    assert options_json["analyze_chat"] is False


def test_extract_comment_highlights_kwargs_and_structure():
    comments = [
        {"text": "01:15 funny scene!", "like_count": 10},
        {"text": "05:30 best moment ever 🔥", "likes": 50},
    ]
    # Test tolerance for clip_duration_seconds and zero duration_seconds
    highlights = extract_comment_highlights(
        comments,
        clip_duration_seconds=30,
    )
    assert len(highlights) == 2
    for h in highlights:
        assert isinstance(h["start_time"], str)
        assert isinstance(h["end_time"], str)
        assert isinstance(h["virality_score"], int)
        assert isinstance(h["relevance_score"], float)
        assert h["detection_source"] == "comment"

