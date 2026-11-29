# Contributing

Open an issue with a generic task intent, expected route, observed route, source link and date. Never include customer data, secrets, private logs or raw user prompts.

Keep the task index as the source of truth. Prefer a conservative fallback over an incorrect deep link. Add an offline regression test for changes. The canonical Skill id and folder are `agentready-navigator`. The optional Python module name `agentready_gateway` is a compatibility path; do not add a second implementation. Run:

```sh
python3 -m unittest discover -s tests -v
node --test tests/test_get_route.mjs
python3 scripts/check_first_use.py --repo .
```

The first-use probe documents known keyword-CLI limitations; do not weaken those cases just to make the probe green, and do not treat the CLI as a semantic classifier. Do not make live requests in CI. Avoid invented capabilities, automated external actions or hidden tracking. Review and obtain approval before merging or publishing changes. No paid ranking or artificial stars/install activity.
