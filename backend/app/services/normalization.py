import hashlib
import re
import unicodedata
from decimal import Decimal, InvalidOperation
from datetime import datetime, date


_NON_ALNUM = re.compile(r"[^a-z0-9]+")
_SPACE = re.compile(r"\s+")


def normalize_name(value: str | None) -> str:
    if not value:
        return ""
    text = unicodedata.normalize("NFKC", str(value)).casefold().replace("&", " and ")
    text = text.replace("_x0020_", " ")
    return _NON_ALNUM.sub(" ", text).strip()


def clean_text(value: object, max_len: int = 240) -> str:
    text = _SPACE.sub(" ", str(value or "").replace("\u00a0", " ")).strip()
    return text[:max_len]


def canonical_state(value: str | None) -> str:
    norm = normalize_name(value)
    aliases = {
        "kerala": "kerala",
        "keralam": "kerala",
        "chhattisgarh": "chhattisgarh",
        "chattisgarh": "chhattisgarh",
        "odisha": "odisha",
        "orissa": "odisha",
        "puducherry": "puducherry",
        "pondicherry": "puducherry",
        "uttarakhand": "uttarakhand",
        "uttaranchal": "uttarakhand",
        "delhi": "delhi",
        "nct of delhi": "delhi",
        "jammu and kashmir": "jammu and kashmir",
        "andaman and nicobar": "andaman and nicobar islands",
        "andaman and nicobar islands": "andaman and nicobar islands",
        "dadra and nagar haveli": "dadra and nagar haveli and daman and diu",
        "daman and diu": "dadra and nagar haveli and daman and diu",
        "dadra and nagar haveli and daman and diu": "dadra and nagar haveli and daman and diu",
    }
    return aliases.get(norm, norm)


def state_display_name(norm: str, original: str | None = None) -> str:
    names = {
        "chhattisgarh": "Chhattisgarh",
        "odisha": "Odisha",
        "puducherry": "Puducherry",
        "delhi": "Delhi (NCT)",
        "kerala": "Kerala",
        "andaman and nicobar islands": "Andaman and Nicobar Islands",
        "dadra and nagar haveli and daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
    }
    return names.get(norm, clean_text(original, 120))


UNION_TERRITORIES = {
    "andaman and nicobar islands",
    "chandigarh",
    "dadra and nagar haveli and daman and diu",
    "delhi",
    "jammu and kashmir",
    "ladakh",
    "lakshadweep",
    "puducherry",
}


def parse_price(value: object) -> Decimal | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ValueError("boolean is not a price")
    try:
        amount = Decimal(str(value).replace(",", "").strip())
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"invalid price {value!r}") from exc
    if not amount.is_finite():
        raise ValueError("price must be finite")
    return amount.quantize(Decimal("0.01"))


def parse_date_flexible(value: object) -> date:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, datetime):
        return value.date()
    text = str(value or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d-%b-%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"unrecognised date {value!r}")


def stable_key(*parts: object) -> str:
    joined = "|".join("" if p is None else str(p) for p in parts)
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()[:48]


def name_similarity(a: str, b: str) -> float:
    from difflib import SequenceMatcher

    na, nb = normalize_name(a), normalize_name(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    return SequenceMatcher(None, na, nb).ratio()

