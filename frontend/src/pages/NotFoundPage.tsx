import { Link } from "react-router-dom";
import { Compass } from "lucide-react";

import { EmptyState, PageHeader } from "../components/ui";

export function NotFoundPage() {
  return (
    <div className="page">
      <PageHeader
        eyebrow="404"
        title="Page not found"
        description="That route does not exist in this ledger."
      />
      <section className="card">
        <EmptyState
          icon={<Compass size={22} />}
          title="Lost in the ledger"
          description="The page you were looking for has moved or never existed."
          action={
            <Link className="btn btn--primary" to="/">
              Back to dashboard
            </Link>
          }
        />
      </section>
    </div>
  );
}
