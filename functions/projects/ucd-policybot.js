/* UCD PolicyBot left the portfolio on 10 Dec 2026 and projects/ucd-policybot/
 * is gone from the repository. The URL was public long enough to be linked and
 * cached, so it answers a permanent redirect to the projects section rather
 * than a 404 - and a Function answers before the edge can hand back the old
 * asset, which is what a stale cached copy of this path kept doing after the
 * page was deleted (measured: CF-Cache-Status HIT, Age 312760, three days after
 * the deletion deployed).
 *
 * The route is /projects/ucd-policybot; the trailing-slash form Pages 308s to
 * it before this runs, so both forms end on the projects section.
 */

const REPLACEMENT = "https://parth-portfolio-wb.pages.dev/#projects";

export function onRequest({ request }) {
  if (request.method === "GET" || request.method === "HEAD") {
    return Response.redirect(REPLACEMENT, 301);
  }
  return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
}
