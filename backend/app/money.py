from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP


def parse_money_to_paise(raw: object | None) -> int | None:
    """Parse a statement money value into integer paise.

    Handles Indian grouping, currency symbols, parentheses, and CR/DR suffixes.
    Returns None for blank values and unparseable text.
    """
    if raw is None:
        return None
    if isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        return raw * 100
    if isinstance(raw, Decimal):
        value = raw
        sign = -1 if value < 0 else 1
        paise = (abs(value) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        return int(paise) * sign

    text = str(raw).strip()
    if text in {"", "-", "--", "—", "NIL", "nil"}:
        return None

    text = (
        text.replace(",", "")
        .replace("₹", "")
        .replace("INR", "")
        .replace("Rs.", "")
        .replace("Rs", "")
        .strip()
    )

    sign = 1
    upper = text.upper()
    if upper.endswith("DR"):
        sign = -1
        text = text[:-2].strip()
    elif upper.endswith("CR"):
        text = text[:-2].strip()

    if text.startswith("(") and text.endswith(")"):
        sign = -1
        text = text[1:-1].strip()
    if text.startswith("-"):
        sign = -1
        text = text[1:].strip()
    elif text.startswith("+"):
        text = text[1:].strip()

    if not text:
        return None

    try:
        value = Decimal(text)
    except InvalidOperation:
        return None

    if not value.is_finite():
        return None

    paise = (value * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return int(paise) * sign


def paise_to_decimal(paise: int | None) -> Decimal | None:
    if paise is None:
        return None
    return Decimal(paise) / Decimal(100)


def format_inr(paise: int | None, *, symbol: bool = True) -> str:
    if paise is None:
        return "—"
    amount = paise_to_decimal(paise)
    assert amount is not None
    sign = "-" if amount < 0 else ""
    absolute = abs(amount)
    whole, fraction = f"{absolute:.2f}".split(".")
    if len(whole) > 3:
        last3 = whole[-3:]
        rest = whole[:-3]
        groups = []
        while len(rest) > 2:
            groups.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.insert(0, rest)
        whole = ",".join(groups + [last3])
    prefix = "₹" if symbol else ""
    return f"{sign}{prefix}{whole}.{fraction}"


def signed_paise(direction: str, amount_paise: int) -> int:
    return -amount_paise if direction == "debit" else amount_paise
