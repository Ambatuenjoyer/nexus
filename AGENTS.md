# Nexus conventions

Keep the offline frontend in ui/ usable from both file URLs and the WebView2 host. Edit source and regenerate the standalone preview with tools/build-preview.py. Keep sample metrics labeled. Render future imported text safely and keep account data separate from fixtures.

Preserve keyboard navigation, adaptive themes and narrow layouts. Run node tests/check.cjs with Playwright and Chromium after UI changes. Verify WinUI (src/winui) separately on Windows with the .NET 8 SDK. Record untested paths in docs/tasks.md.
