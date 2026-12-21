"""Recomputes every number in tests/fixture.json with no help from core.js.

Python standard library only. Run from the repo root with
    python -m unittest discover -s tests -p "*_test.py"
or  python tests/recompute_test.py

The fixture is made by tests/make-fixture.test.js from real groups run through core.js. Here the
chat is read with a pattern of its own, X25519 is written out from RFC 7748, and every key, hash,
mask, commit, vector, total and fingerprint is rebuilt. recompute() raises Refused naming the
check and the member when anything differs; the flip tests change one byte of the fixture and
assert that it is refused.
"""
import base64
import copy
import hashlib
import hmac
import json
import re
import unicodedata
import unittest
from pathlib import Path

FIXTURE = Path(__file__).with_name("fixture.json")
MOD64 = 1 << 64

# ---- X25519, written out from RFC 7748 section 5 (https://www.rfc-editor.org/rfc/rfc7748) ----
P = 2**255 - 19
A24 = 121665  # (486662 - 2) / 4, RFC 7748 section 5


def decode_scalar(k):
    """Clamp: clear the low 3 bits, clear bit 255, set bit 254 (RFC 7748 section 5)."""
    b = bytearray(k)
    b[0] &= 248
    b[31] &= 127
    b[31] |= 64
    return int.from_bytes(b, "little")


def cswap(swap, a, b):
    """Swap a and b when swap is 1, with the same arithmetic either way (RFC 7748 section 5)."""
    mask = -swap
    dummy = mask & (a ^ b)
    return a ^ dummy, b ^ dummy


def ladder_step(x1, state, bit):
    """One step of the Montgomery ladder; returns the new state and the new swap flag."""
    x2, z2, x3, z3, swap = state
    swap ^= bit
    x2, x3 = cswap(swap, x2, x3)
    z2, z3 = cswap(swap, z2, z3)
    a, b = (x2 + z2) % P, (x2 - z2) % P
    aa, bb = a * a % P, b * b % P
    e = (aa - bb) % P
    c, d = (x3 + z3) % P, (x3 - z3) % P
    da, cb = d * a % P, c * b % P
    x3 = (da + cb) ** 2 % P
    z3 = x1 * (da - cb) ** 2 % P
    x2 = aa * bb % P
    z2 = e * (aa + A24 * e) % P
    return (x2, z2, x3, z3, bit)


def x25519(k_bytes, u_bytes):
    k = decode_scalar(k_bytes)
    x1 = (int.from_bytes(u_bytes, "little") & ((1 << 255) - 1)) % P  # top bit ignored
    state = (1, 0, x1, 1, 0)
    for t in range(254, -1, -1):
        state = ladder_step(x1, state, (k >> t) & 1)
    x2, z2, x3, z3, swap = state
    x2, x3 = cswap(swap, x2, x3)
    z2, z3 = cswap(swap, z2, z3)
    return (x2 * pow(z2, P - 2, P) % P).to_bytes(32, "little")


# ---- helpers: base64 without padding, JSON of strings, hashes ----
def b64(data):
    return base64.b64encode(data).decode().rstrip("=")


def unb64(text):
    return base64.b64decode(text + "=" * (-len(text) % 4), validate=True)


def unb64url(text):
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def hash_of(fields):
    """SHA-256 of the JSON of an array of strings, UTF-8; the same bytes JSON.stringify gives."""
    text = json.dumps(fields, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).digest()


def utf8_sorted(items, key=lambda x: x):
    return sorted(items, key=lambda x: key(x).encode("utf-8"))


def member_fields(members):
    ordered = utf8_sorted(members, key=lambda m: m["name"])
    return [x for m in ordered for x in (m["name"], m["pub"], m["rand"])]


def list_hash(members):
    return b64(hash_of(member_fields(members))[:16])


def with_check(body):
    return f"{body}.{b64(hashlib.sha256(body.encode('utf-8')).digest())[:6]}"


class Refused(Exception):
    """A check failed; the message names the check and the member."""

    def __init__(self, check, who, detail=""):
        super().__init__(f"{check} failed for {who}: {detail}".rstrip(": "))
        self.check = check
        self.who = who


def require(ok, check, who, detail=""):
    if not ok:
        raise Refused(check, who, detail)


# ---- reading the chat with a pattern of its own ----
SID = r"[a-z0-9-]{1,20}-[A-Za-z0-9]{4}"
CODE = re.compile(
    rf"BU1\.({SID})\.([^.\s:]{{1,20}})\.([SKCR])"
    r"((?:\.[A-Za-z0-9+/-]+){0,4})\.([A-Za-z0-9+/]{6})"
)


def read_chat(chat):
    """The checked codes of the chat: dicts with text, sid, name, kind, fields."""
    chat = unicodedata.normalize("NFC", chat).replace("\r\n", "\n")
    codes = {}
    for match in CODE.finditer(chat):
        sid, name, kind, rest, check = match.groups()
        parts = [p for p in rest.split(".")[1:]] + [check]
        who = f"{name} ({kind})"
        # the check covers everything before it, so the code is the longest start of the match
        # whose check is right
        for n in range(len(parts) - 1, -1, -1):
            text = with_check(".".join(["BU1", sid, name, kind, *parts[:n]]))
            if match.group(0).startswith(text):
                codes[text] = dict(text=text, sid=sid, name=name, kind=kind, fields=parts[:n])
                break
        else:
            raise Refused("code check", who, match.group(0))
    return list(codes.values())


def one_each(codes, kind):
    found = [c for c in codes if c["kind"] == kind]
    return {c["name"]: c for c in found} if len(found) == len({c["name"] for c in found}) else None


# ---- the recompute ----
def check_job(session, start):
    job, fields = session["job"], start["fields"]
    if job["kind"] == "T":
        want = ["T", str(job["min"]), str(job["max"])]
    else:
        labels = base64.b64encode(json.dumps(job["labels"], separators=(",", ":"),
                                             ensure_ascii=False).encode("utf-8")).decode()
        want = [job["kind"], labels.rstrip("=")]
    require(fields == want, "start code", start["name"], f"{fields} != {want}")


def check_keys(session, keys):
    """Each member's private key must give the public key in their K."""
    members = []
    for m in session["members"]:
        key = keys.get(m["name"])
        require(key is not None, "key code", m["name"], "no K in the chat")
        d = unb64url(m["d"])
        require(len(d) == 32, "private key", m["name"], "not 32 bytes")
        pub = b64(x25519(d, bytes([9]) + bytes(31)))
        require(pub == key["fields"][0], "public key", m["name"], "private key gives another one")
        require(len(unb64(key["fields"][1])) == 16, "random value", m["name"], "not 16 bytes")
        members.append(dict(name=m["name"], pub=key["fields"][0], rand=key["fields"][1]))
    require(len(keys) == len(members), "member list", "chat", "a K without a member")
    return members


def pair_key(d, me, peer):
    secret = x25519(d, unb64(peer["pub"]))
    return hash_of([b64(secret), *member_fields([me, peer])])  # HMAC key bytes


def masks_of(key, context, size):
    out = []
    for i in range(size):
        data = json.dumps([*context, str(i)], ensure_ascii=False, separators=(",", ":"))
        mac = hmac.new(key, data.encode("utf-8"), "sha256").digest()
        out.append(int.from_bytes(mac[:8], "big"))
    return out


def vector_of(job, answer):
    if job["kind"] == "T":
        return [int(answer)]
    return [1 if i == int(answer) else 0 for i in range(len(job["labels"]))]


def masked_vector(session, members, me, list_h):
    """The member's answer plus or minus a mask for each other member."""
    job, sid = session["job"], session["sid"]
    d = unb64url(me["d"])
    mine = next(m for m in members if m["name"] == me["name"])
    vector = vector_of(job, me["answer"])
    for peer in (m for m in members if m["name"] != me["name"]):
        key = pair_key(d, mine, peer)
        masks = masks_of(key, [sid, list_h, job["kind"]], len(vector))
        sign = 1 if mine["name"].encode("utf-8") < peer["name"].encode("utf-8") else -1
        vector = [(v + sign * k) % MOD64 for v, k in zip(vector, masks)]
    return vector


def commit_of(sid, name, salt, masked):
    return b64(hash_of([sid, name, "C", salt, masked])[:16])


def check_member(session, members, me, codes, list_h):
    name, sid = me["name"], session["sid"]
    c, r = codes["C"].get(name), codes["R"].get(name)
    require(c and r, "commit and reveal codes", name, "missing in the chat")
    require(c["fields"][:2] == [str(len(members)), list_h], "list hash", name,
            f"{c['fields'][:2]} != {[str(len(members)), list_h]}")
    vector = masked_vector(session, members, me, list_h)
    masked, salt = r["fields"]
    require(masked == "-".join(map(str, vector)), "masked vector", name,
            f"{masked} != {'-'.join(map(str, vector))}")
    require(commit_of(sid, name, salt, masked) == c["fields"][2], "commit", name,
            "the commit does not match the reveal")
    return vector


def expected_sum(job, members):
    if job["kind"] == "T":
        return [sum(int(m["answer"]) for m in members)]
    return [sum(1 for m in members if int(m["answer"]) == i) for i in range(len(job["labels"]))]


def check_result(session, vectors, texts):
    total = [sum(col) % MOD64 for col in zip(*vectors)]
    want = expected_sum(session["job"], session["members"])
    require(total == want, "sum", "group", f"{total} != {want}")
    expected = session["expected"]
    shown = [str(total[0])] if "total" in expected else total
    claimed = [expected["total"]] if "total" in expected else expected["counts"]
    require(shown == claimed, "expected result", "group", f"{shown} != {claimed}")
    joined = "\n".join(utf8_sorted(texts))
    fingerprint = b64(hashlib.sha256(joined.encode("utf-8")).digest())[:10]
    require(fingerprint == expected["fingerprint"], "fingerprint", "group",
            f"{fingerprint} != {expected['fingerprint']}")


def recompute(session):
    codes = read_chat(session["chat"])
    sid = session["sid"]
    require(all(c["sid"] == sid for c in codes), "session id", "chat",
            "a code from another session")
    by = {kind: one_each(codes, kind) for kind in "SKCR"}
    require(all(by.values()) and len(by["S"]) == 1, "codes", "chat", "a kind is missing or doubled")
    check_job(session, next(iter(by["S"].values())))
    members = check_keys(session, by["K"])
    list_h = list_hash(members)
    vectors = [check_member(session, members, me, by, list_h) for me in session["members"]]
    texts = [c["text"] for c in codes]
    check_result(session, vectors, texts)


def load():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


# ---- tests ----
def h(text):
    return bytes.fromhex(text)


class Rfc7748(unittest.TestCase):
    # values copied from tests/keys.test.js, which copies RFC 7748 sections 5.2 and 6.1
    def test_5_2_vector_1(self):
        out = x25519(h("a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4"),
                     h("e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c"))
        self.assertEqual(out.hex(),
                         "c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552")

    def test_5_2_vector_2_with_the_top_bit_of_u_set(self):
        out = x25519(h("4b66e9d4d1b4673c5ad22691957d6af5c11b6421e0ea01d42ca4169e7918ba0d"),
                     h("e5210f12786811d3f4b7959d0538ae2c31dbe7106fc03c3efc4cd549c715a493"))
        self.assertEqual(out.hex(),
                         "95cbde9476e8907d7aade45cb4b873f88b595a68799fa152e6f8f7647aac7957")

    def test_6_1_diffie_hellman(self):
        a = h("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a")
        b = h("5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb")
        base = bytes([9]) + bytes(31)
        pub_a, pub_b = x25519(a, base), x25519(b, base)
        self.assertEqual(pub_a.hex(),
                         "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a")
        self.assertEqual(pub_b.hex(),
                         "de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f")
        shared = "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742"
        self.assertEqual(x25519(a, pub_b).hex(), shared)
        self.assertEqual(x25519(b, pub_a).hex(), shared)


class Fixture(unittest.TestCase):
    def test_every_session_recomputes(self):
        sessions = load()["sessions"]
        self.assertEqual(len(sessions), 3)
        for session in sessions:
            with self.subTest(session["sid"]):
                recompute(session)


def replace_code(session, find, change):
    """Change one code of the chat and sign it again, so only the later checks can refuse it."""
    chat = session["chat"]
    for code in read_chat(chat):
        if find(code):
            fields = change(list(code["fields"]))
            body = ".".join(["BU1", code["sid"], code["name"], code["kind"], *fields])
            session["chat"] = chat.replace(code["text"], with_check(body))
            return
    raise AssertionError("code not found")


def flip(text, index):
    """Change one character, keeping it inside the same alphabet."""
    other = "B" if text[index] == "A" else "A"
    return text[:index] + other + text[index + 1:]


def digit_flip(text):
    i = next(i for i, ch in enumerate(text) if ch.isdigit())
    return text[:i] + str((int(text[i]) + 1) % 10) + text[i + 1:]


def is_code(kind, name):
    return lambda c: c["kind"] == kind and c["name"] == name


class OneByteChanged(unittest.TestCase):
    """Each case changes one thing in a fixture that passes, and recompute must refuse it."""

    def setUp(self):
        self.session = copy.deepcopy(load()["sessions"][0])
        self.names = [m["name"] for m in self.session["members"]]

    def refused(self, check, who):
        with self.assertRaises(Refused) as caught:
            recompute(self.session)
        self.assertEqual((caught.exception.check, caught.exception.who), (check, who),
                         str(caught.exception))

    def test_a_masked_digit_without_signing_again_fails_the_code_check(self):
        text = re.search(r"BU1\.\S+\.R\.\S+", self.session["chat"]).group(0)
        self.session["chat"] = self.session["chat"].replace(text, digit_flip_in_field(text))
        with self.assertRaises(Refused) as caught:
            recompute(self.session)
        self.assertEqual(caught.exception.check, "code check", str(caught.exception))

    def test_a_masked_digit_signed_again_fails_the_masked_vector(self):
        who = self.names[2]
        replace_code(self.session, is_code("R", who), lambda f: [digit_flip(f[0]), f[1]])
        self.refused("masked vector", who)

    def test_a_salt_signed_again_fails_the_commit(self):
        who = self.names[1]
        replace_code(self.session, is_code("R", who), lambda f: [f[0], flip(f[1], 3)])
        self.refused("commit", who)

    def test_a_private_key_character_fails_the_public_key(self):
        who = self.names[3]
        member = next(m for m in self.session["members"] if m["name"] == who)
        member["d"] = flip(member["d"], 10)
        self.refused("public key", who)

    def test_a_public_key_in_a_k_signed_again_fails_the_public_key(self):
        who = self.names[0]
        replace_code(self.session, is_code("K", who), lambda f: [flip(f[0], 5), f[1]])
        self.refused("public key", who)

    def test_a_random_value_in_a_k_signed_again_fails_the_list_hash(self):
        who = self.names[4]
        replace_code(self.session, is_code("K", who), lambda f: [f[0], flip(f[1], 2)])
        self.refused("list hash", self.names[0])

    def test_a_name_in_a_k_signed_again_leaves_a_member_without_a_key(self):
        old = self.names[2]
        chat = self.session["chat"]
        for code in read_chat(chat):
            if code["name"] == old and code["kind"] == "K":
                body = ".".join(["BU1", code["sid"], "Bex", "K", *code["fields"]])
                self.session["chat"] = chat.replace(code["text"], with_check(body))
        self.refused("key code", old)

    def test_a_name_in_the_member_list_fails(self):
        self.session["members"][1]["name"] = "ano"
        self.refused("key code", "ano")

    def test_an_answer_fails_the_masked_vector(self):
        member = self.session["members"][3]
        member["answer"] = str(int(member["answer"]) + 1)
        self.refused("masked vector", member["name"])

    def test_a_claimed_total_fails(self):
        self.session["expected"]["total"] = str(int(self.session["expected"]["total"]) + 1)
        self.refused("expected result", "group")

    def test_a_claimed_fingerprint_fails(self):
        self.session["expected"]["fingerprint"] = flip(self.session["expected"]["fingerprint"], 0)
        self.refused("fingerprint", "group")

    def test_a_poll_count_fails(self):
        poll = copy.deepcopy(load()["sessions"][1])
        poll["expected"]["counts"][0] += 1
        self.session = poll
        self.refused("expected result", "group")


def digit_flip_in_field(code):
    head, _, tail = code.partition(".R.")
    return f"{head}.R.{digit_flip(tail)}"


if __name__ == "__main__":
    unittest.main()
