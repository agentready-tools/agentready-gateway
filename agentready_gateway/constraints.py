"""Deterministic requirement parsing for generic intents.

This is not a semantic classifier. It only recognises explicit negation
("no X", "without X", "X not needed") and a few hard constraints that the
bundled decision cards can be checked against. Anything it cannot read is
left to the agent's own judgement.
"""
import re

NEGATORS = r"(?:no|not|without|never|avoid|excluding|exclude|non)"
STOP = {"and", "but", "then", "while", "so", "with", "for", "to", "use", "using", "via", "in", "on", "please"}
POST_NEG = re.compile(r"((?:[a-z0-9]+ ){0,1}[a-z0-9]+) (?:is |are )?(?:not|isn t|aren t|un)(?: )?(?:needed|required|necessary|wanted)\b")

LOCAL_POS = re.compile(r"\b(local|locally|offline|on prem|on premise|self hosted|selfhosted|on my machine|on device|air gapped)\b")
HOSTED_WORDS = {"cloud", "hosted", "remote", "saas", "managed", "third", "external", "online", "services", "service"}
KEY_WORDS = {"key", "keys", "token", "tokens", "account", "signup", "sign", "login", "auth", "authentication", "registration", "credentials"}
KEYLESS_POS = re.compile(r"\b(keyless|no auth|unauthenticated|anonymous access)\b")
FREE_POS = re.compile(r"\b(free|free tier|no cost|zero cost|0 cost)\b")
MCP_POS = re.compile(r"\bmcp\b")


def _clauses(text):
    return [c for c in re.split(r"[;,.!?()\n]| but | however ", text.casefold()) if c.strip()]


def _words(text):
    return re.findall(r"[a-z0-9]+", text)


def parse(query):
    """Return positive text, negated terms and hard constraints."""
    negated, positive_parts = [], []
    for clause in _clauses(query):
        words = _words(clause.replace("'", " "))
        keep, i = [], 0
        joined = " ".join(words)
        post = POST_NEG.search(joined)
        if post:
            negated.extend(post.group(1).split())
            joined = (joined[:post.start()] + joined[post.end():]).strip()
            words = joined.split()
        while i < len(words):
            w = words[i]
            nxt = words[i + 1] if i + 1 < len(words) else ""
            is_neg = re.fullmatch(NEGATORS, w) or (w == "don" and nxt == "t") or (w == "do" and nxt == "not")
            if is_neg:
                i += 2 if w in ("don", "do") else 1
                if i < len(words) and words[i] in ("need", "want", "require", "use", "have"):
                    i += 1
                    if i < len(words) and words[i] == "to":
                        i += 1
                taken = 0
                while i < len(words) and taken < 4 and words[i] not in STOP:
                    if words[i] not in ("or", "any", "a", "an", "the"):
                        negated.append(words[i])
                        taken += 1
                    i += 1
                continue
            keep.append(w)
            i += 1
        positive_parts.append(" ".join(keep))
    positive = " ".join(p for p in positive_parts if p).strip()
    neg = set(negated)
    constraints = {
        "local_only": bool(LOCAL_POS.search(positive)) or bool(neg & HOSTED_WORDS),
        "keyless": bool(KEYLESS_POS.search(query.casefold())) or bool(neg & KEY_WORDS),
        "free": bool(FREE_POS.search(positive)) or bool(neg & {"cost", "paid", "payment", "card", "billing"}),
        "mcp": bool(MCP_POS.search(positive)),
    }
    return {"positive": positive, "negated": sorted(neg), "constraints": constraints}


AUTH_KEYLESS = {"none", "keyless", "no key", "not required"}


def judge(candidate, constraints):
    """Classify one card candidate as fits, uncertain or excluded.

    Unknown authentication is not keyless; a hosted service is not local.
    """
    reasons, uncertain = [], []
    if constraints.get("keyless"):
        auth = str(candidate.get("authentication", "not_verified")).casefold()
        if auth == "not_verified":
            uncertain.append("authentication not verified")
        elif auth not in AUTH_KEYLESS:
            reasons.append("needs " + candidate.get("authentication"))
    if constraints.get("local_only"):
        deployment = str(candidate.get("deployment", "not_verified")).casefold()
        if deployment == "hosted":
            reasons.append("hosted service, local-only requested")
        elif deployment != "local":
            uncertain.append("deployment not verified")
    if constraints.get("free"):
        if str(candidate.get("pricing", "not_verified")).casefold() == "not_verified":
            uncertain.append("pricing not verified")
    if reasons:
        return "excluded", reasons
    if uncertain:
        return "uncertain", uncertain
    return "fits", []
