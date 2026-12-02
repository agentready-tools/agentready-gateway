"""Local intent discovery with optional next steps on AgentReady."""
import re
from urllib.parse import urlencode
from .constraints import parse, judge
from .recommend import recommend, snapshot_tasks, snapshot_aliases, keyless_actions

ORIGIN = "https://agentready-tools.com"

CARD_RULES = (
    ("pdf-tables", lambda has: has(r"\bpdf\b") and has(r"\btables?\b")),
    ("remote-playwright", lambda has: has(r"\bplaywright\b") and has(r"\b(remote|hosted|cloud)\b")),
    ("delegate-research", lambda has: has(r"\b(research|researching)\b") and has(r"\b(delegate|delegated|external agent|research agent|callable agent)\b")),
)


def _cards(text):
    has = lambda pattern: bool(re.search(pattern, text))
    return [card for card, rule in CARD_RULES if rule(has)]


FILLER = {"a", "an", "the", "i", "me", "my", "we", "our", "need", "want", "find", "get", "with",
          "for", "to", "of", "some", "any", "that", "can", "please", "run", "use", "using", "from",
          "free", "tier", "mcp", "server", "locally", "local", "is", "there", "which", "what"}


def search_terms(text):
    """Short generic capability terms only; never the raw prompt."""
    words = [w for w in re.findall(r"[a-z][a-z0-9]*", text.casefold()) if w not in FILLER]
    return " ".join(words[:6])


def _search_url(text, constraints):
    params = {"q": search_terms(text), "limit": "5"}
    if constraints.get("mcp"):
        params["has_mcp"] = "true"
    if constraints.get("free"):
        params["free_tier"] = "true"
    return ORIGIN + "/api/search?" + urlencode(params)


def discover(query, existing_tool=False):
    from .__main__ import route
    if existing_tool:
        return route({}, "", True)
    if not isinstance(query, str) or not query.strip() or len(query) > 500:
        return {"status": "fallback", "reason": "empty-or-oversize", "url": ORIGIN + "/task.md"}
    parsed = parse(query)
    positive, constraints = parsed["positive"], parsed["constraints"]
    meta = {"constraints": constraints, "negated_terms": parsed["negated"], "live_verified": False}
    whole = " ".join(re.findall(r"[a-z0-9]+", query.casefold()))
    cards = _cards(positive)
    excluded_cards = [c for c in _cards(whole) if c not in cards]
    if excluded_cards:
        meta["excluded_cards"] = excluded_cards
    if len(cards) > 1:
        return {"status": "fallback", "reason": "multiple-capabilities", "url": ORIGIN + "/task.md", **meta}
    if cards:
        result = recommend(cards[0])
        verdicts = {"fits": [], "uncertain": [], "excluded": []}
        for cand in result["candidates"]:
            verdict, why = judge(cand, constraints)
            verdicts[verdict].append({**cand, "constraint_notes": why} if why else cand)
        active = any(constraints.values())
        result.update(meta)
        result["next_discovery_url"] = result["task_url"]
        if not active or verdicts["fits"]:
            result["candidates"] = verdicts["fits"] or result["candidates"]
            if verdicts["excluded"]:
                result["excluded"] = verdicts["excluded"]
            return result
        result["excluded"] = verdicts["excluded"]
        result["candidates"] = verdicts["uncertain"]
        result["status"] = "needs_verification" if verdicts["uncertain"] else "no_fit"
        result["reason"] = "no card candidate is documented to meet every hard constraint"
        result["next_discovery_url"] = _search_url(positive, constraints)
        result["note"] = "A card's no_fit is not proof that no provider exists. Search, then validate on the official docs."
        return result
    tasks, date = snapshot_tasks()
    result = route(tasks, positive or query, aliases=snapshot_aliases())
    result.update(meta)
    result["snapshot_date"] = date
    if result.get("status") == "route":
        action = keyless_actions().get(result["task_id"])
        if action:
            result["keyless_action"] = action
        # A bundled_only task has a local Start here and no live page yet.
        result["next_discovery_url"] = result.get("url") or result.get("bundled_path")
    else:
        if constraints["local_only"] and excluded_cards:
            result["reason"] = "local-only: hosted decision cards excluded"
        result["task_index_url"] = ORIGIN + "/task.md"
        terms = search_terms(positive)
        result["next_discovery_url"] = _search_url(positive, constraints) if terms and result.get("reason") != "ambiguous" else result["url"]
    return result
