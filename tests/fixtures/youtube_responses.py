"""Sample YouTube Data API responses for testing."""

SEARCH_RESPONSE = {
    "kind": "youtube#searchListResponse",
    "nextPageToken": "CAUQAA",
    "pageInfo": {"totalResults": 100, "resultsPerPage": 50},
    "items": [
        {
            "kind": "youtube#searchResult",
            "id": {"kind": "youtube#video", "videoId": f"vid{i:03d}"},
            "snippet": {"title": f"Video {i}", "channelId": f"chan{i % 10}"},
        }
        for i in range(50)
    ],
}

VIDEOS_RESPONSE = {
    "kind": "youtube#videoListResponse",
    "items": [
        {
            "kind": "youtube#video",
            "id": "vid001",
            "snippet": {
                "publishedAt": "2026-04-20T12:00:00Z",
                "channelId": "chan1",
                "title": "Test Video",
                "description": "Test description",
                "thumbnails": {"high": {"url": "https://example.com/thumb.jpg"}},
                "channelTitle": "Test Channel",
            },
            "contentDetails": {"duration": "PT8M7S"},
            "statistics": {
                "viewCount": "1200000",
                "likeCount": "45000",
                "commentCount": "2300",
            },
        }
    ],
}

CHANNELS_RESPONSE = {
    "kind": "youtube#channelListResponse",
    "items": [
        {
            "kind": "youtube#channel",
            "id": "chan1",
            "snippet": {"title": "Test Channel"},
            "statistics": {
                "subscriberCount": "150000",
                "viewCount": "50000000",
                "videoCount": "200",
            },
            "contentDetails": {
                "relatedPlaylists": {"uploads": "UU_chan1_uploads"}
            },
        }
    ],
}

PLAYLIST_ITEMS_RESPONSE = {
    "kind": "youtube#playlistItemListResponse",
    "items": [
        {
            "snippet": {
                "resourceId": {"videoId": f"recent{i:03d}"},
                "publishedAt": "2026-03-01T00:00:00Z",
            }
        }
        for i in range(15)
    ],
}
