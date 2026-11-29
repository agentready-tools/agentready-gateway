# Changelog

## Unreleased

- Renamed the public product and canonical Skill from AgentReady Gateway to AgentReady Navigator (`skills/agentready-navigator`, Skill id `agentready-navigator`).
- Kept the optional Python module name `agentready_gateway`, and added `python3 -m agentready_navigator` as a thin alias.
- Left HTTP User-Agent strings unchanged (`AgentReadyGateway/0.2` in the Node helper; `AgentReadyGateway/0.1` in the Python live route command).
- Added Node mock-fetch tests for the optional retrieval helper, and brought the first-use offline probe forward from the stale draft in PR #3.
- This is a rename in the existing 0.2.0 tree, not a verified install or efficacy release.
