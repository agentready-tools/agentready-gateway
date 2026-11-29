# Validating a candidate

## Fit, uncertain, excluded

For each candidate check the exact capability, input and output, runtime, protocol, access, cost and limits, side effects and permissions against every hard requirement.

- **Fits:** evidence supports every hard requirement. Prefer the simplest feasible path, then rank by the user's preferences.
- **Uncertain:** a required fact is unknown. Verify it from official docs or report it as unverified. Do not present it as a clean recommendation.
- **Excluded:** a documented fact conflicts with a hard requirement. Do not recommend it.

Common traps:

- Unknown authentication is not keyless. Unknown price is not free.
- CDP is not native Playwright. A hosted browser is not a local one.
- Remote processing is not local extraction. PDF text is not table cells.
- Carrier identification is not shipment status.
- Being listed on a task page is not proof the tool completes the task.

The bundled [decision cards](playbooks.json) cover PDF tables, hosted Playwright and delegated research. They are dated documentation leads, not execution tests. Every card candidate carries `authentication` and `deployment` so constraint checks are mechanical.

## Requirements the user negated

Read "no X", "without X" and "X not needed" as constraints. "Extract PDF text, no tables needed" is a text-extraction task, not a table task. "Run Playwright locally, no cloud" rules out every hosted browser. Do not silently weaken a constraint to get a result; say that nothing fits instead.

## When a request fails

- 401 or 403: access denied. Respect it and report. Do not switch to another AgentReady surface to get around it.
- 429: rate limited. Stop. Do not retry through another surface.
- Markdown fetch fails without a denial: try the same canonical HTML page once (`/task/<id>` without `.md`).
- Site unreachable: use the bundled decision card if one matches, or consult official vendor sources through tools you are allowed to use.
- Avoid repeated failed lookups. Stop when a feasible route is found or a real blocker remains.

## After you act

Use the chosen route only within existing authorization. Check the result against the original outcome and constraints, and say which of these it is: documented route, attempted, verified, partial, or failed. If it failed, try the next eligible candidate instead of looping on the same one.
