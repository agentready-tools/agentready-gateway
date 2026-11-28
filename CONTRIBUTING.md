# Contributing

Open an issue with a generic task intent, expected route, observed route, source link and date. Never include customer data, secrets, private logs or raw user prompts.

Keep the task index as the source of truth. Prefer a conservative fallback over an incorrect deep link. Add an offline regression test for changes, preserve existing install paths, and run `python3 -m unittest discover -s tests -v`. Do not make live requests in CI. Avoid invented capabilities, automated external actions or hidden tracking. Review and obtain approval before merging or publishing changes. No paid ranking or artificial stars/install activity.
