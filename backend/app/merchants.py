from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class MerchantInfo:
    key: str
    name: str
    category_key: str
    is_transfer: bool = False


# Canonical merchants are intentionally deterministic. There is no LLM and no
# fuzzy matching in the money path. Unknown counterparties stay explicit.
_ALIASES: tuple[tuple[tuple[str, ...], str, str], ...] = (
    (("CAFE DURGA",), "Cafe Durga", "food_dining"),
    (("CAFE DOC",), "Cafe Doc", "food_dining"),
    (("DOMINOS", "DOMINO S"), "Domino's", "food_dining"),
    (("KOHINOOR",), "Kohinoor", "food_dining"),
    (("P FRESH",), "P Fresh", "food_dining"),
    (("THE EGG",), "The Egg", "food_dining"),
    (("SWIGGY",), "Swiggy", "food_dining"),
    (("ZOMATO",), "Zomato", "food_dining"),
    (("ZEPTO",), "Zepto", "groceries"),
    (("BLINKIT",), "Blinkit", "groceries"),
    (("BIGBASKET",), "BigBasket", "groceries"),
    (("AMZN", "AMAZON"), "Amazon", "shopping"),
    (("FLIPKART",), "Flipkart", "shopping"),
    (("MYNTRA",), "Myntra", "shopping"),
    (("AJIO",), "AJIO", "shopping"),
    (("JIO",), "Jio", "bills_utilities"),
    (("AIRTEL",), "Airtel", "bills_utilities"),
    (("VODAFONE",), "Vi", "bills_utilities"),
    (("APPLE",), "Apple", "subscriptions"),
    (("NETFLIX",), "Netflix", "subscriptions"),
    (("SPOTIFY",), "Spotify", "subscriptions"),
    (("HOTSTAR",), "Hotstar", "subscriptions"),
    (("UBER",), "Uber", "transport"),
    (("OLA",), "Ola", "transport"),
    (("RAPIDO",), "Rapido", "transport"),
    (("ROPPEN",), "Rapido", "transport"),
    (("IRCTC",), "IRCTC", "travel"),
    (("MAKEMYTRIP",), "MakeMyTrip", "travel"),
    (("PHARMEASY",), "PharmEasy", "health"),
    (("MEDPLUS",), "MedPlus", "health"),
    (("APOLLO",), "Apollo", "health"),
)

# Generic defaults keep self-transfer detection useful for any statement. Add
# your own name fragments through SELF_TRANSFER_PATTERNS in the local .env.
DEFAULT_SELF_PATTERNS: tuple[str, ...] = (
    "SELF TRANSFER",
    "SELF ACCOUNT",
    "OWN ACCOUNT",
)
_CREDIT_INCOME = ("INTEREST", "DBT", "DIVIDEND", "REFUND")


def normalize_key(text: str) -> str:
    value = text.upper().replace("&", " AND ")
    value = re.sub(r"[^A-Z0-9]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def smart_title(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return "Unknown"
    # Preserve common Indian initials/acronyms when they are already short.
    words = []
    for word in cleaned.split(" "):
        if len(word) <= 1:
            words.append(word.upper())
        elif word.isupper() and len(word) <= 3 and word.isalpha():
            words.append(word)
        else:
            words.append(word.capitalize())
    return " ".join(words)


def _matches(pattern: str, haystack: str) -> bool:
    # Word-boundary matching prevents short aliases such as OLA from matching
    # SOLAPUR, or VI from matching an arbitrary name.
    pattern = pattern.strip()
    if not pattern:
        return False
    return re.search(rf"(?:^| ){re.escape(pattern)}(?: |$)", haystack) is not None


def _find_alias(name_key: str, description_key: str) -> tuple[str, str] | None:
    # The payee name is more trustworthy than tokens in the narration. Match it
    # against every alias first, then fall back to narration/VPA tokens.
    for patterns, canonical, category in _ALIASES:
        for pattern in patterns:
            if _matches(pattern, name_key):
                return canonical, category
    for patterns, canonical, category in _ALIASES:
        for pattern in patterns:
            if _matches(pattern, description_key):
                return canonical, category
    return None


def _is_self_transfer(name_key: str, patterns: Sequence[str]) -> bool:
    for pattern in (*DEFAULT_SELF_PATTERNS, *patterns):
        key = normalize_key(pattern)
        if key and key in name_key:
            return True
    return False


def resolve_merchant(
    counterparty: str | None,
    description: str,
    direction: str,
    vpa_fragment: str | None = None,
    *,
    self_patterns: Sequence[str] | None = None,
) -> MerchantInfo:
    raw_name = (counterparty or "").strip()
    name_key = normalize_key(raw_name)
    description_key = normalize_key(description)
    vpa_key = normalize_key(vpa_fragment or "")

    if _is_self_transfer(name_key, self_patterns or ()):
        return MerchantInfo("SELF TRANSFER", "Self Transfer", "transfers", True)
    if name_key in {"BANK ACC", "BANK ACCOUNT"}:
        return MerchantInfo("BANK TRANSFER", "Bank Transfer", "transfers", True)

    alias = _find_alias(name_key, description_key + " " + vpa_key)
    if alias:
        canonical, category = alias
        return MerchantInfo(normalize_key(canonical), canonical, category, category == "transfers")

    if direction == "credit" and not raw_name:
        for pattern in _CREDIT_INCOME:
            if pattern in description_key:
                if pattern == "DBT":
                    return MerchantInfo("GOVERNMENT DBT", "Government DBT", "income")
                if pattern == "INTEREST":
                    return MerchantInfo("SBI INTEREST", "SBI Interest", "income")
                if pattern == "DIVIDEND":
                    return MerchantInfo("DIVIDEND", "Dividend", "income")
                if pattern == "REFUND" or "REVERSAL" in description_key:
                    return MerchantInfo("REFUND", "Refund", "refunds")
        if "CEMTEX" in description_key:
            return MerchantInfo("CASH DEPOSIT", "Cash Deposit", "income")
        if "UPI REF" in description_key or "UPI/REF" in description.upper():
            return MerchantInfo("UPI CREDIT", "UPI Credit", "income")
        if "REVERSAL" in description_key:
            return MerchantInfo("REFUND", "Refund", "refunds")
        return MerchantInfo("UNKNOWN CREDIT", "Unknown Credit", "income")

    if direction == "debit" and not raw_name:
        if "ATM" in description_key:
            return MerchantInfo("ATM WITHDRAWAL", "ATM Withdrawal", "cash")
        if any(token in description_key for token in ("CHARGES", "CHARGE", "GST", "AMC", "PENALTY")):
            return MerchantInfo("BANK CHARGES", "Bank Charges", "fees_charges")
        if "EMI" in description_key:
            return MerchantInfo("LOAN EMI", "Loan EMI", "bills_utilities")
        return MerchantInfo("UNKNOWN MERCHANT", "Unknown Merchant", "uncategorized")

    if raw_name:
        display = smart_title(raw_name)
        key = normalize_key(raw_name) or "UNKNOWN MERCHANT"
        category = "uncategorized"
        if direction == "credit":
            category = "income"
        return MerchantInfo(key, display, category, False)

    return MerchantInfo("UNKNOWN MERCHANT", "Unknown Merchant", "uncategorized")


def categorize(
    merchant: MerchantInfo, direction: str, description: str
) -> tuple[str, bool]:
    if merchant.is_transfer or merchant.category_key == "transfers":
        return "transfers", True
    if direction == "credit":
        if "REVERSAL" in description.upper():
            return "refunds", False
        if merchant.category_key in {"income", "refunds", "other"}:
            return merchant.category_key, False
        return "income", False
    return merchant.category_key, False
