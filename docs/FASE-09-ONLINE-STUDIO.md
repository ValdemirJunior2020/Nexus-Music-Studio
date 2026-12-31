# Online studio workspace
The public /criar workspace now uses the local Pearl workstation styles and layout, including generator, lyric editor, master player, and project library. Online drafts are browser-local, separated by the current account ID (or guest); a previous v1 draft can be explicitly recovered. Imported audio stays in memory on the user's device; playback and waveform analysis do not upload it. The local studio remains unchanged. Online generation is disabled until a real worker is connected.
# Proposed separate worker (not yet implemented)
1. Authenticated public endpoint validates job and enqueues bounded requests with user ID.
2. One dedicated Windows worker polls an authenticated queue over outbound HTTPS. No public listener or tunnel to the private studio, ACE Music, Ollama, or trading services.
3. Worker uses a separate output directory and sends each request to locally running ACE, reports status/timing, and uploads only that job's final audio to bounded private storage.
4. Public API checks job ownership before returning metadata or short-lived download links. Use one job at a time, user quotas, maximum duration and timeout, output size limits, and a pause switch. No public library enumeration.
5. Offline worker leaves jobs queued or rejects admissions; no simulated success. Set conservative quotas to protect the free hosting plan and machine. Audio file storage and bandwidth limits must be verified before public launch.
