from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Category

CATEGORIES = [
    ("food_dining", "Food & Dining", "expense", "#d97757", 10),
    ("groceries", "Groceries", "expense", "#5b9a78", 20),
    ("transport", "Transport", "expense", "#3d6f9e", 30),
    ("shopping", "Shopping", "expense", "#8b5cf6", 40),
    ("bills_utilities", "Bills & Utilities", "expense", "#d9a441", 50),
    ("rent", "Rent", "expense", "#8a6f5c", 60),
    ("entertainment", "Entertainment", "expense", "#d64d6b", 70),
    ("health", "Health", "expense", "#2f8fa6", 80),
    ("travel", "Travel", "expense", "#2aa58b", 90),
    ("education", "Education", "expense", "#7a5c3e", 100),
    ("subscriptions", "Subscriptions", "expense", "#a15c74", 110),
    ("cash", "Cash Withdrawal", "expense", "#8c8c82", 120),
    ("fees_charges", "Fees & Charges", "expense", "#6b6b63", 130),
    ("other", "Other", "expense", "#64748b", 140),
    ("uncategorized", "Uncategorized", "expense", "#aeb9b2", 150),
    ("income", "Income", "income", "#178a67", 200),
    ("refunds", "Refunds", "income", "#4f9d8b", 210),
    ("transfers", "Transfers", "transfer", "#8c9aa6", 220),
    ("investments", "Investments", "transfer", "#4c7899", 230),
]


def seed_categories(session: Session) -> None:
    existing = set(session.scalars(select(Category.key)))
    changed = False
    for key, label, kind, color, sort_order in CATEGORIES:
        if key in existing:
            continue
        session.add(
            Category(
                key=key,
                label=label,
                kind=kind,
                color=color,
                sort_order=sort_order,
                is_system=True,
            )
        )
        changed = True
    if changed:
        session.commit()
