from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from statistics import median
from typing import Iterable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .dates import month_key, month_label
from .models import Category, ImportBatch, Merchant, Transaction
from .money import format_inr


def _load_transactions(
    session: Session, date_from: date | None = None, date_to: date | None = None
) -> list[Transaction]:
    stmt = select(Transaction).order_by(Transaction.txn_date, Transaction.id)
    if date_from is not None:
        stmt = stmt.where(Transaction.txn_date >= date_from)
    if date_to is not None:
        stmt = stmt.where(Transaction.txn_date <= date_to)
    return list(session.scalars(stmt))


def _summary(transactions: Iterable[Transaction]) -> dict:
    transactions = list(transactions)
    spend = sum(
        txn.amount_paise
        for txn in transactions
        if txn.direction == "debit" and not txn.is_transfer
    )
    income = sum(
        txn.amount_paise
        for txn in transactions
        if txn.direction == "credit" and not txn.is_transfer
    )
    transfer = sum(txn.amount_paise for txn in transactions if txn.is_transfer)
    uncategorized = [
        txn
        for txn in transactions
        if txn.direction == "debit" and not txn.is_transfer and txn.category_key == "uncategorized"
    ]
    net = income - spend
    savings_rate = (net / income) if income else 0.0
    return {
        "spend_paise": spend,
        "income_paise": income,
        "net_paise": net,
        "savings_rate": round(savings_rate, 4),
        "transfer_paise": transfer,
        "transaction_count": len(transactions),
        "uncategorized_count": len(uncategorized),
        "uncategorized_paise": sum(txn.amount_paise for txn in uncategorized),
    }


def _category_map(session: Session) -> dict[str, Category]:
    return {category.key: category for category in session.scalars(select(Category))}


def _category_points(
    transactions: list[Transaction], categories: dict[str, Category], *, limit: int | None = None
) -> list[dict]:
    grouped: dict[str, list[Transaction]] = defaultdict(list)
    for txn in transactions:
        if txn.direction == "debit" and not txn.is_transfer:
            grouped[txn.category_key].append(txn)

    total = sum(txn.amount_paise for group in grouped.values() for txn in group)
    points = []
    for key, group in grouped.items():
        category = categories.get(key)
        spend = sum(txn.amount_paise for txn in group)
        points.append(
            {
                "key": key,
                "label": category.label if category else key.replace("_", " ").title(),
                "color": category.color if category else "#aeb9b2",
                "spend_paise": spend,
                "count": len(group),
                "share": round(spend / total, 4) if total else 0.0,
            }
        )
    points.sort(key=lambda item: item["spend_paise"], reverse=True)
    return points[:limit] if limit else points


def _merchant_points(transactions: list[Transaction], *, limit: int | None = None) -> list[dict]:
    grouped: dict[str, list[Transaction]] = defaultdict(list)
    for txn in transactions:
        if txn.direction == "debit" and not txn.is_transfer:
            grouped[txn.merchant_key].append(txn)

    points = []
    for key, group in grouped.items():
        group.sort(key=lambda txn: (txn.txn_date, txn.id))
        points.append(
            {
                "key": key,
                "name": group[-1].merchant_name,
                "spend_paise": sum(txn.amount_paise for txn in group),
                "count": len(group),
                "last_date": group[-1].txn_date,
            }
        )
    points.sort(key=lambda item: item["spend_paise"], reverse=True)
    return points[:limit] if limit else points


def _monthly_points(transactions: list[Transaction]) -> list[dict]:
    grouped: dict[str, list[Transaction]] = defaultdict(list)
    for txn in transactions:
        grouped[month_key(txn.txn_date)].append(txn)

    points = []
    for key in sorted(grouped):
        group = grouped[key]
        spend = sum(
            txn.amount_paise
            for txn in group
            if txn.direction == "debit" and not txn.is_transfer
        )
        income = sum(
            txn.amount_paise
            for txn in group
            if txn.direction == "credit" and not txn.is_transfer
        )
        points.append(
            {
                "month": key,
                "label": month_label(group[0].txn_date),
                "spend_paise": spend,
                "income_paise": income,
                "net_paise": income - spend,
            }
        )
    return points


def _daily_points(transactions: list[Transaction]) -> list[dict]:
    grouped: dict[date, int] = defaultdict(int)
    for txn in transactions:
        if txn.direction == "debit" and not txn.is_transfer:
            grouped[txn.txn_date] += txn.amount_paise
    return [
        {"date": day, "spend_paise": amount}
        for day, amount in sorted(grouped.items())
    ]


def _recurring_points(transactions: list[Transaction]) -> list[dict]:
    grouped: dict[str, list[Transaction]] = defaultdict(list)
    for txn in transactions:
        if txn.direction == "debit" and not txn.is_transfer:
            grouped[txn.merchant_key].append(txn)

    points = []
    for key, group in grouped.items():
        if len(group) < 3:
            continue
        group.sort(key=lambda txn: txn.txn_date)
        gaps = [
            (group[index].txn_date - group[index - 1].txn_date).days
            for index in range(1, len(group))
        ]
        if not gaps:
            continue
        median_gap = median(gaps)
        cadence = None
        if 25 <= median_gap <= 35 and sum(1 for gap in gaps if 25 <= gap <= 35) >= 2:
            cadence = "monthly"
        elif 6 <= median_gap <= 8 and sum(1 for gap in gaps if 6 <= gap <= 8) >= 2:
            cadence = "weekly"
        elif 350 <= median_gap <= 380 and sum(1 for gap in gaps if 350 <= gap <= 380) >= 2:
            cadence = "yearly"
        if cadence is None:
            continue

        amounts = [txn.amount_paise for txn in group if txn.amount_paise > 0]
        if not amounts:
            continue
        if max(amounts) / min(amounts) > 1.25:
            continue

        points.append(
            {
                "merchant_key": key,
                "name": group[-1].merchant_name,
                "cadence": cadence,
                "average_paise": sum(amounts) // len(amounts),
                "count": len(group),
                "next_expected": group[-1].txn_date + timedelta(days=int(median_gap)),
            }
        )

    points.sort(key=lambda item: item["average_paise"], reverse=True)
    return points[:8]


def _movers(
    transactions: list[Transaction], categories: dict[str, Category]
) -> list[dict]:
    months = sorted({month_key(txn.txn_date) for txn in transactions})
    if len(months) < 2:
        return []
    current_month, previous_month = months[-1], months[-2]

    current: dict[str, int] = defaultdict(int)
    previous: dict[str, int] = defaultdict(int)
    for txn in transactions:
        if txn.direction != "debit" or txn.is_transfer:
            continue
        key = month_key(txn.txn_date)
        if key == current_month:
            current[txn.category_key] += txn.amount_paise
        elif key == previous_month:
            previous[txn.category_key] += txn.amount_paise

    movers = []
    for category_key in set(current) | set(previous):
        current_value = current.get(category_key, 0)
        previous_value = previous.get(category_key, 0)
        if current_value <= previous_value:
            continue
        if current_value - previous_value < 10_000:
            continue
        change = (current_value - previous_value) / previous_value if previous_value else 1.0
        if change < 0.2 and previous_value:
            continue
        category = categories.get(category_key)
        movers.append(
            {
                "category_key": category_key,
                "label": category.label if category else category_key.replace("_", " ").title(),
                "current_paise": current_value,
                "previous_paise": previous_value,
                "change_pct": round(change, 4),
            }
        )
    movers.sort(key=lambda item: item["current_paise"] - item["previous_paise"], reverse=True)
    return movers[:5]


def _insights(
    *,
    summary: dict,
    monthly: list[dict],
    categories: list[dict],
    merchants: list[dict],
    recurring: list[dict],
    movers: list[dict],
    transactions: list[Transaction],
) -> list[dict]:
    insights: list[dict] = []

    if categories:
        top = categories[0]
        insights.append(
            {
                "id": "top-category",
                "title": f"{top['label']} leads your spending",
                "body": f"{top['share']:.0%} of spend — {format_inr(top['spend_paise'])} across {top['count']} transactions.",
                "tone": "neutral",
                "value": format_inr(top["spend_paise"]),
            }
        )

    if len(monthly) >= 2:
        current, previous = monthly[-1], monthly[-2]
        difference = current["spend_paise"] - previous["spend_paise"]
        if previous["spend_paise"]:
            change = difference / previous["spend_paise"]
            direction = "lower" if difference < 0 else "higher"
            tone = "positive" if difference < 0 else "warning" if change > 0.1 else "neutral"
            insights.append(
                {
                    "id": "month-change",
                    "title": f"Spending is {abs(change):.0%} {direction} month over month",
                    "body": f"{current['label']}: {format_inr(current['spend_paise'])} vs {previous['label']}: {format_inr(previous['spend_paise'])}.",
                    "tone": tone,
                    "value": f"{'+' if difference >= 0 else '−'}{format_inr(abs(difference))}",
                }
            )

    if summary["uncategorized_count"]:
        insights.append(
            {
                "id": "uncategorized",
                "title": f"{summary['uncategorized_count']} transactions need a category",
                "body": f"{format_inr(summary['uncategorized_paise'])} is sitting in Uncategorized. Classify merchants to sharpen every insight.",
                "tone": "warning",
                "value": format_inr(summary["uncategorized_paise"]),
            }
        )

    if merchants:
        top = merchants[0]
        insights.append(
            {
                "id": "top-merchant",
                "title": f"{top['name']} is your top merchant",
                "body": f"{format_inr(top['spend_paise'])} across {top['count']} payments.",
                "tone": "neutral",
                "value": format_inr(top["spend_paise"]),
            }
        )

    if recurring:
        monthly_value = sum(
            item["average_paise"] for item in recurring if item["cadence"] == "monthly"
        )
        insights.append(
            {
                "id": "recurring",
                "title": f"{len(recurring)} recurring payments detected",
                "body": f"About {format_inr(monthly_value)} per month in repeating commitments.",
                "tone": "neutral",
                "value": format_inr(monthly_value),
            }
        )

    if summary["transfer_paise"]:
        insights.append(
            {
                "id": "transfers",
                "title": "Transfers kept out of spend",
                "body": f"{format_inr(summary['transfer_paise'])} moved as transfers or self-transfers. It is excluded from income and spending.",
                "tone": "neutral",
                "value": None,
            }
        )

    largest = max(
        (txn for txn in transactions if txn.direction == "debit" and not txn.is_transfer),
        key=lambda txn: txn.amount_paise,
        default=None,
    )
    if largest is not None:
        insights.append(
            {
                "id": "largest",
                "title": "Largest single payment",
                "body": f"{format_inr(largest.amount_paise)} to {largest.merchant_name} on {largest.txn_date:%d %b %Y}.",
                "tone": "neutral",
                "value": format_inr(largest.amount_paise),
            }
        )

    if movers:
        mover = movers[0]
        insights.append(
            {
                "id": "category-mover",
                "title": f"{mover['label']} is rising",
                "body": f"Up {mover['change_pct']:.0%} versus the previous month.",
                "tone": "warning",
                "value": format_inr(mover["current_paise"]),
            }
        )

    return insights[:6]


def overview(
    session: Session, date_from: date | None = None, date_to: date | None = None
) -> dict:
    all_transactions = _load_transactions(session)
    categories = _category_map(session)

    if not all_transactions:
        return {
            "period": {
                "date_from": None,
                "date_to": None,
                "label": "No data yet",
                "days": 0,
            },
            "summary": _summary([]),
            "previous": None,
            "monthly": [],
            "categories": [],
            "merchants": [],
            "daily": [],
            "recent": [],
            "recurring": [],
            "movers": [],
            "insights": [],
        }

    minimum = min(txn.txn_date for txn in all_transactions)
    maximum = max(txn.txn_date for txn in all_transactions)
    effective_from = date_from or minimum
    effective_to = date_to or maximum

    transactions = [
        txn for txn in all_transactions if effective_from <= txn.txn_date <= effective_to
    ]
    summary = _summary(transactions)

    days = (effective_to - effective_from).days + 1
    previous = None
    if days > 0:
        previous_to = effective_from - timedelta(days=1)
        previous_from = previous_to - timedelta(days=days - 1)
        previous_transactions = [
            txn
            for txn in all_transactions
            if previous_from <= txn.txn_date <= previous_to
        ]
        if previous_transactions:
            previous = _summary(previous_transactions)

    monthly = _monthly_points(transactions)
    category_points = _category_points(transactions, categories)
    merchant_points = _merchant_points(transactions)
    recurring = _recurring_points(transactions)
    movers = _movers(transactions, categories)

    recent = sorted(
        transactions, key=lambda txn: (txn.txn_date, txn.id), reverse=True
    )[:8]

    if effective_from == effective_to:
        label = effective_from.strftime("%d %b %Y")
    else:
        label = f"{effective_from.strftime('%b %Y')} – {effective_to.strftime('%b %Y')}"

    return {
        "period": {
            "date_from": effective_from,
            "date_to": effective_to,
            "label": label,
            "days": days,
        },
        "summary": summary,
        "previous": previous,
        "monthly": monthly,
        "categories": category_points,
        "merchants": merchant_points[:8],
        "daily": _daily_points(transactions),
        "recent": recent,
        "recurring": recurring,
        "movers": movers,
        "insights": _insights(
            summary=summary,
            monthly=monthly,
            categories=category_points,
            merchants=merchant_points,
            recurring=recurring,
            movers=movers,
            transactions=transactions,
        ),
    }


def category_overview(session: Session) -> dict:
    transactions = _load_transactions(session)
    categories = _category_map(session)
    points = _category_points(transactions, categories)
    total = sum(
        txn.amount_paise
        for txn in transactions
        if txn.direction == "debit" and not txn.is_transfer
    )
    known = {point["key"] for point in points}
    for key, category in categories.items():
        if key in known:
            continue
        if category.kind == "expense":
            points.append(
                {
                    "key": key,
                    "label": category.label,
                    "color": category.color,
                    "kind": category.kind,
                    "spend_paise": 0,
                    "count": 0,
                    "share": 0.0,
                }
            )
    for point in points:
        category = categories.get(point["key"])
        point["kind"] = category.kind if category else "expense"
    points.sort(key=lambda item: (item["kind"] != "expense", -item["spend_paise"]))
    return {"items": points, "total_spend_paise": total}


def merchant_overview(
    session: Session,
    *,
    search: str | None = None,
    category: str | None = None,
    is_transfer: bool | None = None,
    limit: int = 100,
    offset: int = 0,
) -> dict:
    transactions = _load_transactions(session)
    merchant_settings = {merchant.key: merchant for merchant in session.scalars(select(Merchant))}

    grouped: dict[str, list[Transaction]] = defaultdict(list)
    for txn in transactions:
        grouped[txn.merchant_key].append(txn)

    items = []
    search_value = (search or "").strip().lower()
    for key, group in grouped.items():
        group.sort(key=lambda txn: (txn.txn_date, txn.id))
        settings = merchant_settings.get(key)
        display_name = settings.display_name if settings else group[-1].merchant_name
        if search_value and search_value not in display_name.lower() and search_value not in key.lower():
            continue
        item_category = settings.category_key if settings else group[-1].category_key
        item_transfer = settings.is_transfer if settings else group[-1].is_transfer
        if category and item_category != category:
            continue
        if is_transfer is not None and item_transfer != is_transfer:
            continue
        spend = sum(
            txn.amount_paise
            for txn in group
            if txn.direction == "debit" and not txn.is_transfer
        )
        received = sum(txn.amount_paise for txn in group if txn.direction == "credit")
        items.append(
            {
                "key": key,
                "display_name": display_name,
                "category_key": item_category,
                "is_transfer": item_transfer,
                "count": len(group),
                "spend_paise": spend,
                "received_paise": received,
                "last_date": group[-1].txn_date,
            }
        )

    items.sort(key=lambda item: (item["spend_paise"], item["count"]), reverse=True)
    total = len(items)
    return {
        "items": items[offset : offset + limit],
        "total": total,
    }


def meta_stats(session: Session) -> dict:
    transaction_count = session.scalar(select(func.count()).select_from(Transaction)) or 0
    import_count = session.scalar(select(func.count()).select_from(ImportBatch)) or 0
    last_import = session.scalar(
        select(ImportBatch.created_at)
        .where(ImportBatch.status == "committed")
        .order_by(ImportBatch.committed_at.desc())
        .limit(1)
    )
    return {
        "transactions": int(transaction_count),
        "imports": int(import_count),
        "last_import_at": last_import,
    }
