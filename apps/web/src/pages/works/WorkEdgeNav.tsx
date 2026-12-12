import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { workRoute } from "../../app/routeConfig";
import "../../styles/work-edge-nav.css";

export type WorkEdgeNavTarget = Readonly<{
  id: string;
  title: string;
  hint?: string;
}>;

export type WorkEdgeNavProps = Readonly<{
  prev?: WorkEdgeNavTarget | null;
  next?: WorkEdgeNavTarget | null;
  accent?: string;
  placement?: "edge" | "end";
}>;

function WorkNavigationLink({ work, side }: { work: WorkEdgeNavTarget; side: "left" | "right" }) {
  return (
    <Link to={workRoute(work.id)} className={"work-navigation-link work-navigation-link--" + side}>
      <span className="work-navigation-link__direction">
        <span aria-hidden="true">{side === "left" ? "← " : "→ "}</span>{work.hint}
      </span>
      <span className="work-navigation-link__name">{work.title}</span>
    </Link>
  );
}

/** Readable work links in the outer margins and at the end of the project. */
export function WorkEdgeNav({ prev = null, next = null, accent, placement = "edge" }: WorkEdgeNavProps) {
  if (!prev && !next) return null;
  return (
    <nav
      className={"work-navigation work-navigation--" + placement}
      aria-label={[prev?.hint, next?.hint].filter(Boolean).join(" / ")}
      style={accent ? ({ "--work-edge-nav-accent": accent } as CSSProperties) : undefined}
    >
      {prev ? <WorkNavigationLink side="left" work={prev} /> : null}
      {next ? <WorkNavigationLink side="right" work={next} /> : null}
    </nav>
  );
}

export default WorkEdgeNav;
