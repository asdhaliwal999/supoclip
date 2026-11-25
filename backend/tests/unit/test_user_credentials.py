import pytest
from pathlib import Path
from src.youtube_proxy import save_task_cookies, cleanup_task_cookies, get_cookie_file_path
from src.ai import is_promotional_query, filter_windows_for_promotional
from src.workflows.contracts import WorkflowOptions


def test_task_cookies_lifecycle(tmp_path, monkeypatch):
    from src import config
    cfg = config.get_config()
    monkeypatch.setattr(cfg, "temp_dir", str(tmp_path))

    task_id = "test-task-12345"
    cookie_content = "# Netscape HTTP Cookie File\n.youtube.com TRUE / FALSE 1234567890 SID secret"

    # Save
    saved_path = save_task_cookies(task_id, cookie_content)
    assert saved_path is not None
    assert Path(saved_path).is_file()
    assert Path(saved_path).read_text(encoding="utf-8") == cookie_content

    # Retrieve by task_id
    retrieved = get_cookie_file_path(task_id)
    assert retrieved == saved_path

    # Clean up
    cleanup_task_cookies(task_id)
    assert not Path(saved_path).is_file()
    # After cleanup, the task-specific cookie is gone and falls back
    assert get_cookie_file_path(task_id) != saved_path


def test_normalize_cookies_content():
    from src.youtube_proxy import normalize_cookies_content

    # 1. JSON array from Cookie-Editor
    json_text = """[
        {"domain": ".youtube.com", "name": "SID", "value": "secret123", "httpOnly": true, "secure": true, "expirationDate": 1800000000},
        {"domain": ".youtube.com", "name": "SAPISID", "value": "val456", "httpOnly": false, "secure": false}
    ]"""
    normalized = normalize_cookies_content(json_text)
    assert normalized.startswith("# Netscape HTTP Cookie File")
    assert "#HttpOnly_.youtube.com" in normalized
    assert "SID\tsecret123" in normalized
    assert "SAPISID\tval456" in normalized

    # 2. Raw Netscape format (preserved)
    netscape_text = "# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t1800000000\tSID\tsecret123"
    assert normalize_cookies_content(netscape_text) == netscape_text


def test_is_promotional_query():
    assert is_promotional_query("find clips where they talk about sponsor")
    assert is_promotional_query("extract the promo code and discount")
    assert is_promotional_query("find the commercial or ad segment")
    assert not is_promotional_query("funniest moments in the stream")
    assert not is_promotional_query("")
    assert not is_promotional_query(None)


def test_filter_windows_for_promotional():
    windows = [
        {"start": 0, "end": 100, "transcript": "[00:00 - 00:30] Hey guys welcome back to the channel today we are gaming."},
        {"start": 100, "end": 200, "transcript": "[01:40 - 02:10] Before we get started, this video is brought to you by our sponsor NordVPN. Use promo code SUPOCLIP for 70% off."},
        {"start": 200, "end": 300, "transcript": "[03:20 - 03:50] That boss fight was super intense, let's try again tomorrow."},
    ]

    filtered = filter_windows_for_promotional(windows, instructions="find the NordVPN sponsor segment")
    assert len(filtered) == 1
    assert filtered[0]["start"] == 100


def test_workflow_options_gemini_api_key():
    options = WorkflowOptions(instructions="test", gemini_api_key="AIzaSyCustomKey")
    serialized = options.to_json()
    assert serialized["gemini_api_key"] == "AIzaSyCustomKey"

    deserialized = WorkflowOptions.from_json(serialized)
    assert deserialized.gemini_api_key == "AIzaSyCustomKey"


@pytest.mark.asyncio
async def test_preflight_age_restricted_without_cookies(monkeypatch):
    from fastapi import HTTPException
    from src.api.routes.tasks import _preflight_youtube_source
    from src.youtube_proxy import YouTubeAgeRestrictedError

    async def mock_info(url, task_id=None, deadline=None):
        raise YouTubeAgeRestrictedError("Sign in to confirm your age.")

    monkeypatch.setattr("src.api.routes.tasks.async_get_youtube_video_info", mock_info)

    with pytest.raises(HTTPException) as exc_info:
        await _preflight_youtube_source("https://www.youtube.com/watch?v=ipZCIW7DNJo", None, task_id=None)

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail["code"] == "YOUTUBE_AGE_RESTRICTED"
    assert "Add your YouTube cookies" in exc_info.value.detail["message"]


@pytest.mark.asyncio
async def test_preflight_age_restricted_with_cookies(monkeypatch):
    from fastapi import HTTPException
    from src.api.routes.tasks import _preflight_youtube_source
    from src.youtube_proxy import YouTubeAgeRestrictedError

    async def mock_info(url, task_id=None, deadline=None):
        raise YouTubeAgeRestrictedError("Sign in to confirm your age.")

    monkeypatch.setattr("src.api.routes.tasks.async_get_youtube_video_info", mock_info)

    with pytest.raises(HTTPException) as exc_info:
        await _preflight_youtube_source("https://www.youtube.com/watch?v=ipZCIW7DNJo", None, task_id="preflight_123")

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail["code"] == "YOUTUBE_COOKIES_INVALID"
    assert "rejected or expired" in exc_info.value.detail["message"]
