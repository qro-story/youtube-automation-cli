import subprocess
from unittest.mock import patch, MagicMock

import pytest

from yt_benchmarker.claude_runner import (
    ClaudeCliError,
    ClaudeOutputParseError,
    call_claude,
    call_claude_json,
    extract_json,
)


def test_extract_json_valid():
    response = "thinking...\n<output>\n{\"key\": \"value\"}\n</output>\nmore text"
    assert extract_json(response) == {"key": "value"}


def test_extract_json_multiline():
    response = "<output>\n{\n  \"a\": 1,\n  \"b\": [1, 2]\n}\n</output>"
    assert extract_json(response) == {"a": 1, "b": [1, 2]}


def test_extract_json_no_markers_raises():
    with pytest.raises(ClaudeOutputParseError):
        extract_json("just plain text response")


def test_extract_json_invalid_json_raises():
    with pytest.raises(ClaudeOutputParseError):
        extract_json("<output>not valid json</output>")


def test_call_claude_returns_stdout():
    fake_result = MagicMock(returncode=0, stdout="hello", stderr="")
    with patch("subprocess.run", return_value=fake_result) as mock_run:
        result = call_claude("test prompt")
    assert result == "hello"
    args = mock_run.call_args
    assert args.args[0] == ["claude", "-p", "test prompt"]


def test_call_claude_raises_on_nonzero_exit():
    fake_result = MagicMock(returncode=1, stdout="", stderr="err")
    with patch("subprocess.run", return_value=fake_result):
        with pytest.raises(ClaudeCliError) as exc_info:
            call_claude("test")
    assert "1" in str(exc_info.value)


def test_call_claude_raises_on_filenotfound():
    with patch("subprocess.run", side_effect=FileNotFoundError("no claude")):
        with pytest.raises(ClaudeCliError) as exc_info:
            call_claude("test")
    assert "claude" in str(exc_info.value).lower()


def test_call_claude_json_parses_response():
    fake_result = MagicMock(returncode=0, stdout="<output>{\"x\": 1}</output>", stderr="")
    with patch("subprocess.run", return_value=fake_result):
        result = call_claude_json("prompt")
    assert result == {"x": 1}


def test_call_claude_json_retries_on_parse_error():
    bad = MagicMock(returncode=0, stdout="no markers here", stderr="")
    good = MagicMock(returncode=0, stdout="<output>{\"ok\": true}</output>", stderr="")
    with patch("subprocess.run", side_effect=[bad, good]) as mock_run:
        result = call_claude_json("prompt", retries=1)
    assert result == {"ok": True}
    assert mock_run.call_count == 2


def test_call_claude_json_raises_after_retries():
    bad = MagicMock(returncode=0, stdout="no markers", stderr="")
    with patch("subprocess.run", return_value=bad):
        with pytest.raises(ClaudeOutputParseError):
            call_claude_json("prompt", retries=1)
