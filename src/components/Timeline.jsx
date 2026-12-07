import React, { useMemo } from "react";
import "../styles/Timeline.css";
import { usePortfolio } from "../context/PortfolioContext";
import { FiTag, FiGitBranch } from "react-icons/fi";

// Milestone "type" (set in the admin panel) names the branch for open "… – Present" milestones.
const BRANCH_NAMES = {
  idea: "tinkering",
  career: "side-quests",
  education: "university",
  research: "research",
  startup: "leadership",
  statistics: "data",
};
// Well-known branches keep a fixed colour; others take the next free one.
const NAMED_COLORS = { campus: "var(--cat-data)", research: "var(--cat-research)", leadership: "var(--cat-hardware)" };
const LANE_COLORS = ["var(--cat-data)", "var(--cat-research)", "var(--cat-hardware)", "var(--cat-software)"];
const MAX_LANES = 4;
const MAIN_X = 13;
const LANE_GAP = 26;

const yearOf = (item) => item.year || item.timeframe || "";
const startYear = (text) => (String(text).match(/\d{4}/) || [""])[0];
const isOngoing = (text) => /present|now|ongoing/i.test(String(text));
const typeBranch = (item) => BRANCH_NAMES[item.type] || (item.type ? String(item.type).toLowerCase() : "feature");
const detailsOf = (item) => (Array.isArray(item.details) ? item.details.filter((g) => g && (g.label || g.items?.length)) : []);

/**
 * Lanes, in newest-first row indexes (row 0 = HEAD):
 *  - checkout/merge pairs: a branch that left main at `origin` and rejoined at `end`
 *  - checkout without merge, or "… – Present" milestones: still running, drawn up to HEAD
 */
// A merge milestone may merge several branches: branch = "campus,research,leadership".
// The first name is the branch its grouped sub-commits belong to.
const branchList = (item) =>
  String(item.branch || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

function buildLanes(rows) {
  const lanes = [];
  const add = (lane) => lanes.length < MAX_LANES && lanes.push(lane);

  rows.forEach((item, idx) => {
    if (item.branch_event !== "checkout" || !item.branch) return;
    const name = branchList(item)[0];
    const mergeIdx = rows.findIndex((r, j) => j < idx && r.branch_event === "merge" && branchList(r).includes(name));
    add({ name, origin: idx, end: mergeIdx === -1 ? 0 : mergeIdx, merged: mergeIdx !== -1, since: startYear(yearOf(item)) });
  });
  rows.forEach((item, idx) => {
    if (idx === 0 || item.branch_event || !isOngoing(yearOf(item))) return;
    add({ name: typeBranch(item), origin: idx, end: 0, merged: false, since: startYear(yearOf(item)) });
  });

  // Shorter branches sit closest to main so longer ones wrap around them without crossing.
  lanes.sort((a, b) => a.origin - a.end - (b.origin - b.end));
  const used = new Set();
  return lanes.map((lane, k) => {
    let color = NAMED_COLORS[lane.name];
    if (!color || used.has(color)) color = LANE_COLORS.find((c) => !used.has(c)) || LANE_COLORS[k % LANE_COLORS.length];
    used.add(color);
    return { ...lane, color };
  });
}

export default function Timeline() {
  const { portfolio } = usePortfolio();

  const { rows, lanes } = useMemo(() => {
    const ordered = (Array.isArray(portfolio.timeline) ? portfolio.timeline : [])
      .map((item, i) => ({ ...item, _order: item.sort_order ?? i }))
      .sort((a, b) => a._order - b._order)
      .map((item, i) => ({ ...item, version: `v${i}.0.0`, initial: i === 0 }));
    const newestFirst = ordered.reverse();
    return { rows: newestFirst, lanes: buildLanes(newestFirst) };
  }, [portfolio.timeline]);

  if (rows.length === 0) return null;

  const laneX = (k) => MAIN_X + (k + 1) * LANE_GAP;
  const graphWidth = MAIN_X * 2 + lanes.length * LANE_GAP;
  const openLanes = lanes.filter((l) => !l.merged);

  return (
    <section id="timeline" className="portfolio-section changelog-section" aria-labelledby="timeline-heading">
      <div className="changelog-layout">
        <header className="changelog-intro">
          <div className="section-tagline">git log --graph</div>
          <h2 className="changelog-heading" id="timeline-heading">
            Changelog
          </h2>
          <p className="changelog-sub">Release notes for one human. Newest first; known issues include sleep.</p>
          {lanes.length > 0 && (
            <ul className="changelog-legend" aria-label="Legend">
              <li>
                <span className="legend-line legend-main" aria-hidden="true" /> main: the milestones
              </li>
              {lanes.some((l) => l.merged) && (
                <li>
                  <span className="legend-line legend-merged" aria-hidden="true" /> merged branch
                </li>
              )}
              {lanes.some((l) => !l.merged) && (
                <li>
                  <span className="legend-line legend-branch" aria-hidden="true" /> still running
                </li>
              )}
            </ul>
          )}
        </header>

        <ol className="changelog-list" style={{ "--g-w": `${graphWidth}px` }}>
          {rows.map((item, i) => {
            const head = i === 0;
            const last = i === rows.length - 1;
            const year = yearOf(item);
            const details = detailsOf(item);
            const checkoutLane = lanes.find((l) => l.origin === i);
            const mergeLanes = lanes.filter((l) => l.merged && l.end === i);
            // Sub-commits belong to the first branch the milestone names (e.g. "campus")
            const mergeLane = mergeLanes.find((l) => l.name === branchList(item)[0]) || mergeLanes[0];
            // Sub-commits sit on the lane of the branch this milestone merges (or a running branch passing through)
            const detailLaneIdx = mergeLane
              ? lanes.indexOf(mergeLane)
              : lanes.findIndex((l) => l.end <= i && i < l.origin);

            return (
              <li key={item.id || item.title} className={`changelog-entry ${head ? "is-head" : ""}`}>
                <div className="changelog-graph" aria-hidden="true">
                  {!head && <span className="g-line g-main g-up" style={{ left: MAIN_X }} />}
                  {!last && <span className="g-line g-main g-down" style={{ left: MAIN_X }} />}

                  {lanes.map((lane, k) => {
                    const x = laneX(k);
                    const style = { left: x, "--lane": lane.color, "--lane-style": lane.merged ? "solid" : "dashed" };
                    const fork = (
                      <span
                        className="g-fork"
                        style={{ left: MAIN_X, width: x - MAIN_X, "--lane": lane.color, "--lane-style": lane.merged ? "solid" : "dashed" }}
                      />
                    );

                    if (i < lane.end || i > lane.origin) return null;
                    if (i === lane.end && i === lane.origin) return null;
                    if (i === lane.end) {
                      return lane.merged ? (
                        <React.Fragment key={lane.name}>
                          {fork}
                          <span className="g-line g-lane g-down" style={style} />
                        </React.Fragment>
                      ) : (
                        <React.Fragment key={lane.name}>
                          <span className="g-lane-head" style={style} />
                          <span className="g-line g-lane g-down" style={style} />
                        </React.Fragment>
                      );
                    }
                    if (i === lane.origin) {
                      return (
                        <React.Fragment key={lane.name}>
                          <span className="g-line g-lane g-up" style={style} />
                          {fork}
                        </React.Fragment>
                      );
                    }
                    return <span key={lane.name} className="g-line g-lane g-full" style={style} />;
                  })}

                  <span className={`g-node ${head ? "g-node-head" : ""}`} style={{ left: MAIN_X }} />
                </div>

                <div className="changelog-body">
                  <div className="changelog-meta">
                    <span className="cl-pill cl-tag">
                      <FiTag aria-hidden="true" /> {item.version}
                    </span>
                    {head && <span className="cl-pill cl-head">HEAD → main</span>}
                    {head &&
                      openLanes.map((lane) => (
                        <span key={lane.name} className="cl-pill cl-branch" style={{ "--lane": lane.color }}>
                          <FiGitBranch aria-hidden="true" /> {lane.name} · running since {lane.since}
                        </span>
                      ))}
                    {mergeLanes.map((lane) => (
                      <span key={lane.name} className="cl-pill cl-branch" style={{ "--lane": lane.color }}>
                        <FiGitBranch aria-hidden="true" /> merge {lane.name}
                      </span>
                    ))}
                    {checkoutLane && (
                      <span className="cl-pill cl-branch" style={{ "--lane": checkoutLane.color }}>
                        <FiGitBranch aria-hidden="true" /> checkout {checkoutLane.name}
                      </span>
                    )}
                    {item.initial && <span className="cl-pill cl-initial">initial commit</span>}
                    <span className="cl-date">
                      {head && isOngoing(year) ? `${year.replace(/\s*[-–]\s*(present|now)/i, "")} → now` : year}
                    </span>
                  </div>
                  <h3 className="changelog-title">{item.title}</h3>
                  {item.description && <p className="changelog-desc">{item.description}</p>}

                  {details.length > 0 && (
                    <div
                      className={`cl-details ${detailLaneIdx === -1 ? "is-inline" : ""}`}
                      style={
                        detailLaneIdx === -1
                          ? undefined
                          : { "--lane": lanes[detailLaneIdx].color, "--lane-x": `${laneX(detailLaneIdx)}px` }
                      }
                    >
                      {details.map((group, g) => (
                        <div key={`${group.label}-${g}`} className="cl-group">
                          {group.label && (
                            <h4 className="cl-group-label">
                              <span className="cl-marker cl-marker-branch" aria-hidden="true">
                                <FiGitBranch />
                              </span>
                              {group.label}
                            </h4>
                          )}
                          <ul className="cl-group-items">
                            {(group.items || []).map((it, j) => (
                              <li key={j} className="cl-item">
                                <span className="cl-marker cl-marker-dot" aria-hidden="true" />
                                {it.lead && <strong>{it.lead}</strong>}
                                {it.lead && it.text ? ": " : ""}
                                {it.text}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
