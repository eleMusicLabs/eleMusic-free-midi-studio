# Public service checks

[Availability checks](https://github.com/eleMusicLabs/eleMusic-free-midi-studio/actions/workflows/availability.yml) run at minute 37 each hour UTC, subject to scheduling delays. Run `python3 availability.py` in this directory to check the same public services locally. The default command sends no reports. Run `python3 -m unittest -v` for offline tests.

Checks cover public pages, sign-in screens, health responses an FM station queue, MCP discovery and an anonymous MCP ping that must advertise the current authorization server. Successful public checks do not establish the health of signed-in sessions, music generation, playback or individual devices. Each failed check is tried again after 12 seconds and once more after 30 seconds. Only persistent failures trigger reports, identified by a service, operation and category. A common network failure can affect several hosts at once.

The scheduled workflow runs on the main branch of the upstream repository only. It uses no test accounts, music downloads or private endpoints for probes. Its reporting step requires a protected Sentry DSN. Do not include credentials, response bodies or exception details in output or reports. The optional manual delivery check sends a single labelled verification event when all probes pass.
