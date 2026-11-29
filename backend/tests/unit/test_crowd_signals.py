import pytest
from src.media.crowd_signals import (
    format_timestamp,
    parse_timestamp_seconds,
    clean_comment_title,
    is_spam_comment,
    extract_comment_highlights,
    extract_comment_candidate_windows,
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


def test_is_spam_comment():
    # User's exact robotic 5-minute interval spam comment
    spam_text = (
        "0 0:00:00 0:05:00 0:10:00 0:15:00 0:20:00 0:25:00 0:30:00 0:35:00 0:40:00 0:45:00 "
        "0:50:00 0:55:00 1 1:00:00 1:05:00 1:10:00 1:15:00 1:20:00 1:25:00 1:30:00 1:35:00 "
        "1:40:00 1:45:00 1:50:00 1:55:00"
    )
    from src.media.crowd_signals import TIMESTAMP_REGEX
    matches = [m.group(0) for m in TIMESTAMP_REGEX.finditer(spam_text)]
    timestamps = [parse_timestamp_seconds(m) for m in matches if parse_timestamp_seconds(m) is not None]
    assert len(timestamps) == 24
    assert is_spam_comment(spam_text, timestamps) is True

    # Multi-timestamp dump without any words
    dump_text = "01:00 02:00 03:00 04:00"
    dump_ts = [60, 120, 180, 240]
    assert is_spam_comment(dump_text, dump_ts) is True

    # Telegram / WhatsApp spam
    promo_text = "12:30 join crypto group t.me/freecrypto"
    assert is_spam_comment(promo_text, [750]) is True

    # Legitimate chapter comment with real descriptions
    legit_chapters = "0:15 Intro\n3:40 The unexpected fail\n8:20 Epic game finale"
    legit_ts = [15, 220, 500]
    assert is_spam_comment(legit_chapters, legit_ts) is False

    # Legitimate single highlight comment
    single_highlight = "14:20 bro this clutch was insane 😂"
    assert is_spam_comment(single_highlight, [860]) is False

    # Single timestamp alone (valid bookmark)
    assert is_spam_comment("14:20", [860]) is False

    # Verify extract_comment_highlights completely ignores the spam comment
    comments = [
        {"text": spam_text, "like_count": 100},
        {"text": "14:20 bro this clutch was insane 😂", "like_count": 50},
    ]
    results = extract_comment_highlights(comments, duration_seconds=7200, clip_length="auto")
    assert len(results) == 1
    assert "clutch was insane" in results[0]["text"]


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

    # Chat clips must not burn their title into the video as a hook title
    from src.media.render_ranges import burned_hook_title
    for s in spikes:
        assert s.get("burn_hook_title") is False
        assert burned_hook_title(s) is None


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


def test_extract_comment_candidate_windows():
    comments = [
        {"text": "05:00 the funniest part 😂", "like_count": 80},
        {"text": "20:30 insane ending 🔥", "like_count": 120},
    ]

    windows = extract_comment_candidate_windows(
        comments,
        duration_seconds=1800,
        window_seconds=60,
        lead_in_seconds=3,
    )
    assert len(windows) == 2

    # First is 20:30 (1230s) -> window should be 1230 - 3 = 1227s (20:27) to 1227 + 60 = 1287s (21:27)
    top = windows[0]
    assert top["start_seconds"] == 1227
    assert top["end_seconds"] == 1287
    assert top["window_start"] == 1227
    assert top["window_end"] == 1287
    assert top["start_time"] == "20:27"
    assert top["end_time"] == "21:27"
    assert top["anchor_timestamp"] == 1230
    assert top["source_ranges"] == [(1227, 1287)]

    # Second is 05:00 (300s) -> window should be 300 - 3 = 297s (04:57) to 297 + 60 = 357s (05:57)
    second = windows[1]
    assert second["start_seconds"] == 297
    assert second["end_seconds"] == 357
    assert second["window_start"] == 297
    assert second["window_end"] == 357
    assert second["start_time"] == "04:57"
    assert second["end_time"] == "05:57"
    assert second["anchor_timestamp"] == 300
    assert second["source_ranges"] == [(297, 357)]


@pytest.mark.asyncio
async def test_refine_comment_highlight_with_llm(monkeypatch):
    from src.ai import RefinedCommentHighlight, refine_comment_highlight_with_llm

    # Empty transcript returns None
    assert await refine_comment_highlight_with_llm("", "great clip", "01:23") is None

    # Mock agent run
    mock_refined = RefinedCommentHighlight(
        start_time="01:20",
        end_time="01:55",
        hook_title="Unbelievable Play That Shocked Everyone",
        reasoning="Captures clean sentence start and ending",
        virality_score=94,
    )

    class MockResult:
        output = mock_refined

    class MockAgent:
        async def run(self, prompt):
            return MockResult()

    class MockAgentClass:
        def __getitem__(self, item):
            return self

        def __call__(self, *args, **kwargs):
            return MockAgent()

    monkeypatch.setattr("src.ai.Agent", MockAgentClass())

    result = await refine_comment_highlight_with_llm(
        "[01:00 - 02:30] some speech",
        "bro was not ready for this 😂",
        "01:23",
        fixed_start_time="01:20",
    )
    assert result is not None
    assert result.start_time == "01:20"
    assert result.end_time == "01:55"
    assert result.hook_title == "Unbelievable Play That Shocked Everyone"
    assert result.virality_score == 94


@pytest.mark.asyncio
async def test_select_highlight_segments_comment_refinement(monkeypatch, tmp_path):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    from src.services.video_service import VideoService
    from src.ai import RefinedCommentHighlight

    video_path = tmp_path / "test.mp4"
    video_path.write_bytes(b"dummy")

    mock_comments = [
        {"text": "01:23 amazing scene", "like_count": 50},
    ]
    monkeypatch.setattr("src.services.video_service.fetch_youtube_comments", lambda *args, **kwargs: mock_comments)

    async def fake_thread(fn, *args, **kwargs):
        return fn(*args, **kwargs)

    monkeypatch.setattr("src.services.video_service.run_in_thread", fake_thread)

    mock_refined = RefinedCommentHighlight(
        start_time="01:20",
        end_time="01:55",
        hook_title="Amazing Scene Caught Live",
        reasoning="Good boundary",
        virality_score=90,
    )
    monkeypatch.setattr(
        "src.services.video_service.refine_comment_highlight_with_llm",
        AsyncMock(return_value=mock_refined),
    )

    async def save_cp(data):
        pass

    config = SimpleNamespace(max_clips=10, clip_duration=30, fast_mode_max_clips=4)

    relevant_parts, segments, clip_limit, final_plan, detection_summary = await VideoService._select_highlight_segments(
        video_path=video_path,
        transcript="[01:00 - 02:00] Some transcript text here.",
        cached_analysis_json=None,
        performance_context=None,
        clip_length="auto",
        processing_mode="fast",
        file_duration=300.0,
        progress_callback=None,
        should_cancel=None,
        runtime_config=config,
        checkpoint={},
        save_checkpoint=save_cp,
        url="https://youtube.com/watch?v=12345",
        analyze_transcript=False,
        analyze_comments=True,
        analyze_chat=False,
    )

    assert len(segments) == 1
    assert segments[0]["start_time"] == "01:20"
    assert segments[0]["end_time"] == "01:55"
    assert segments[0]["hook_title"] == "Amazing Scene Caught Live"
    assert detection_summary["methods"]["comment"]["clips_count"] == 1
    assert detection_summary["methods"]["comment"]["status"] == "success"
    assert detection_summary["methods"]["transcript"]["status"] == "disabled"
    assert detection_summary["methods"]["chat"]["status"] == "disabled"


def test_comment_timestamps_multi_hour():
    comments = [
        {"text": "02:42:58 this boss fight was legendary", "like_count": 80},
        {"text": "1h 30m unexpected twist happened", "like_count": 45},
        {"text": "75:20 intense car chase scene", "like_count": 60},
        {"text": "03:28:52 emotional ending speech", "like_count": 95},
    ]

    # Full video duration is 4 hours (14400s)
    highlights = extract_comment_highlights(comments, duration_seconds=14400.0, clip_length="auto")
    assert len(highlights) == 4

    anchors = [h["anchor_timestamp"] for h in highlights]
    # 03:28:52 = 3*3600 + 28*60 + 52 = 12532
    assert 12532 in anchors
    # 02:42:58 = 2*3600 + 42*60 + 58 = 9778
    assert 9778 in anchors
    # 75:20 = 75*60 + 20 = 4520
    assert 4520 in anchors
    # 1h 30m = 3600 + 1800 = 5400
    assert 5400 in anchors

    # Also test extract_comment_candidate_windows
    windows = extract_comment_candidate_windows(
        comments,
        duration_seconds=14400.0,
        window_seconds=60,
        lead_in_seconds=3,
        max_clips=10,
    )
    assert len(windows) == 4
    for w in windows:
        assert w["end_seconds"] - w["start_seconds"] <= 60
        assert w["window_end"] > w["window_start"]


def test_comment_clustering_uses_least_timestamp():
    comments = [
        {"text": "09:20 The punchline killed me 😂", "like_count": 50},
        {"text": "09:00 watch how he sets up the joke", "like_count": 5},
    ]

    highlights = extract_comment_highlights(comments, duration_seconds=1200, clip_length="auto")
    assert len(highlights) == 1

    hl = highlights[0]
    # Anchor must be the least (earliest) timestamp: 9:00 = 540s (not averaged to 552s, not 560s)
    assert hl["anchor_timestamp"] == 540
    assert hl["anchor_time_str"] == "09:00"
    # Hook title must still come from the most-liked comment
    assert "punchline killed me" in hl["hook_title"].lower()
    # Start time has 3s lead-in: 540 - 3 = 537s -> 08:57
    assert hl["start_seconds"] == 537
    assert hl["start_time"] == "08:57"



